import type { Mes } from '../modelo/tipos';
import { enVentana, mesDeDoc } from './ventana';

/**
 * Copia de los datos de Supabase guardada en el propio dispositivo
 * (IndexedDB), para que la app abra al instante y funcione sin cobertura.
 *
 * - `docs`: la última versión conocida de cada registro, de todos los meses.
 *   Cada uno va con su mes (ver ventana.ts) para leer solo lo reciente al
 *   abrir y los meses antiguos cuando se piden.
 * - `salida`: cambios hechos aquí que aún no han llegado a Supabase. Se
 *   guardan para que no se pierdan aunque se cierre la app sin conexión.
 * - `meta`: hasta cuándo se está al día con Supabase, para descargar solo
 *   lo que ha cambiado desde entonces.
 *
 * Las claves son «coleccion/id» (p. ej. «piezas/abc», «config/ajustes»).
 */

/**
 * Un cambio pendiente de enviar. En `campos`, los campos que ha cambiado esta
 * app: solo esos se juntan con lo que haya en Supabase, para no pisar lo que
 * otra persona haya cambiado en los demás. Sin `campos` se envía entero (es
 * nuevo, se importa una copia…).
 */
export type Salida = { op: 'guardar'; datos: unknown; campos?: string[] } | { op: 'borrar' };

export interface MetaSync {
  /** Hora (del servidor) del último cambio descargado. */
  ultimo: string | null;
  /** Cuándo se descargó todo por última vez. */
  completo: string | null;
  /** Cuándo se revisó por última vez la lista de lo que hay (sin descargar los datos). */
  revisado?: string | null;
}

export const META_VACIA: MetaSync = { ultimo: null, completo: null, revisado: null };

export interface ContenidoLocal {
  /** Lo de siempre y los meses desde `desde`. */
  docs: [string, unknown][];
  salida: [string, Salida][];
  meta: MetaSync;
}

export interface CopiaLocal {
  /** Lo que se carga al abrir: lo de siempre, los meses desde `desde` y toda la salida. */
  leer(desde: Mes): Promise<ContenidoLocal>;
  /** Registros de un mes antiguo (sin lo pendiente, que ya está cargado). */
  leerMes(mes: Mes): Promise<[string, unknown][]>;
  /** Todos los registros (copia de seguridad, borrar todo). */
  leerTodo(): Promise<[string, unknown][]>;
  /** Las claves de todos los registros, sin los datos (revisión diaria). */
  leerClaves(): Promise<string[]>;
  /** Aplica cambios sueltos; `undefined` borra la entrada. */
  escribir(docs: [string, unknown][], salida: [string, Salida | undefined][]): Promise<void>;
  /** Sustituye todos los registros (tras descargar todo de Supabase). */
  reemplazarDocs(docs: [string, unknown][]): Promise<void>;
  escribirMeta(meta: MetaSync): Promise<void>;
  /** Borra la copia (al cerrar sesión o si se pierde el acceso). */
  borrar(): Promise<void>;
}

const BD = 'saomen-copia';
const VERSION = 2;
const DOCS = 'docs';
const SALIDA = 'salida';
const META = 'meta';
const POR_MES = 'mes';

/** En `docs` cada registro va envuelto con su mes: { m, d }. */
interface Envuelto {
  m: Mes | '';
  d: unknown;
}

const coleccionDe = (k: string) => k.slice(0, k.indexOf('/'));
const envolver = (k: string, d: unknown): Envuelto => ({ m: mesDeDoc(coleccionDe(k), d), d });

/** Copia en IndexedDB, separada por espacio de trabajo. */
export function copiaIndexedDB(espacio: string): CopiaLocal {
  const prefijo = `${espacio}|`;
  const rango = () => IDBKeyRange.bound(prefijo, `${prefijo}￿`);
  const sinPrefijo = (k: IDBValidKey) => String(k).slice(prefijo.length);
  const esMio = (k: IDBValidKey) => String(k).startsWith(prefijo);
  let bd: Promise<IDBDatabase> | null = null;

  const abrir = () =>
    (bd ??= new Promise((ok, mal) => {
      const peticion = indexedDB.open(BD, VERSION);
      peticion.onupgradeneeded = (e) => {
        const db = peticion.result;
        const t = peticion.transaction!;
        if (e.oldVersion < 1) {
          db.createObjectStore(DOCS);
          db.createObjectStore(SALIDA);
        }
        if (e.oldVersion < 2) {
          // Versión 1: los registros iban sin su mes. Se envuelven todos.
          const docs = t.objectStore(DOCS);
          docs.createIndex(POR_MES, 'm');
          db.createObjectStore(META);
          docs.openCursor().onsuccess = function () {
            const cursor = this.result;
            if (!cursor) return;
            const clave = String(cursor.key);
            cursor.update(envolver(clave.slice(clave.indexOf('|') + 1), cursor.value));
            cursor.continue();
          };
        }
      };
      peticion.onsuccess = () => ok(peticion.result);
      peticion.onerror = () => mal(peticion.error);
    }));

  async function transaccion(almacenes: string[], modo: IDBTransactionMode, hacer: (t: IDBTransaction) => void) {
    const t = (await abrir()).transaction(almacenes, modo);
    hacer(t);
    await new Promise<void>((ok, mal) => {
      t.oncomplete = () => ok();
      t.onerror = t.onabort = () => mal(t.error);
    });
  }

  /** Lee pares clave-valor de un almacén o índice. */
  function leerPares(
    origen: IDBObjectStore | IDBIndex,
    consulta: IDBKeyRange,
    destino: [string, unknown][],
    abrirValor: (v: unknown) => unknown = (v) => v,
  ) {
    // En un índice, getAllKeys devuelve las claves del almacén (las nuestras).
    const claves = origen.getAllKeys(consulta);
    const valores = origen.getAll(consulta);
    valores.onsuccess = () =>
      claves.result.forEach((k, i) => {
        if (esMio(k)) destino.push([sinPrefijo(k), abrirValor(valores.result[i])]);
      });
  }
  const abrirDoc = (v: unknown) => (v as Envuelto).d;

  return {
    async leer(desde) {
      const res: ContenidoLocal = { docs: [], salida: [], meta: { ...META_VACIA } };
      await transaccion([DOCS, SALIDA, META], 'readonly', (t) => {
        const porMes = t.objectStore(DOCS).index(POR_MES);
        leerPares(porMes, IDBKeyRange.only(''), res.docs, abrirDoc);
        leerPares(porMes, IDBKeyRange.lowerBound(desde), res.docs, abrirDoc);
        leerPares(t.objectStore(SALIDA), rango(), res.salida as [string, unknown][]);
        const meta = t.objectStore(META).get(espacio);
        meta.onsuccess = () => meta.result && (res.meta = meta.result);
      });
      return res;
    },
    async leerMes(mes) {
      const res: [string, unknown][] = [];
      await transaccion([DOCS], 'readonly', (t) => leerPares(t.objectStore(DOCS).index(POR_MES), IDBKeyRange.only(mes), res, abrirDoc));
      return res;
    },
    async leerTodo() {
      const res: [string, unknown][] = [];
      await transaccion([DOCS], 'readonly', (t) => leerPares(t.objectStore(DOCS), rango(), res, abrirDoc));
      return res;
    },
    async leerClaves() {
      const res: string[] = [];
      await transaccion([DOCS], 'readonly', (t) => {
        const claves = t.objectStore(DOCS).getAllKeys(rango());
        claves.onsuccess = () => claves.result.forEach((k) => esMio(k) && res.push(sinPrefijo(k)));
      });
      return res;
    },
    async escribir(docs, salida) {
      if (!docs.length && !salida.length) return;
      await transaccion([DOCS, SALIDA], 'readwrite', (t) => {
        const d = t.objectStore(DOCS);
        for (const [k, v] of docs) {
          if (v === undefined) d.delete(prefijo + k);
          else d.put(envolver(k, v), prefijo + k);
        }
        const s = t.objectStore(SALIDA);
        for (const [k, v] of salida) {
          if (v === undefined) s.delete(prefijo + k);
          else s.put(v, prefijo + k);
        }
      });
    },
    async reemplazarDocs(docs) {
      await transaccion([DOCS], 'readwrite', (t) => {
        const s = t.objectStore(DOCS);
        s.delete(rango());
        for (const [k, v] of docs) s.put(envolver(k, v), prefijo + k);
      });
    },
    async escribirMeta(meta) {
      await transaccion([META], 'readwrite', (t) => t.objectStore(META).put(meta, espacio));
    },
    async borrar() {
      await transaccion([DOCS, SALIDA, META], 'readwrite', (t) => {
        t.objectStore(DOCS).delete(rango());
        t.objectStore(SALIDA).delete(rango());
        t.objectStore(META).delete(espacio);
      });
    },
  };
}

/** Copia en memoria: para los tests y si el navegador no deja usar IndexedDB. */
export function copiaEnMemoria(
  inicial?: Partial<ContenidoLocal>,
): CopiaLocal & { docs: Map<string, unknown>; salida: Map<string, Salida>; meta: MetaSync } {
  const docs = new Map(inicial?.docs);
  const salida = new Map(inicial?.salida);
  const clonar = ([k, v]: [string, unknown]): [string, unknown] => [k, structuredClone(v)];
  const copia = {
    docs,
    salida,
    meta: { ...META_VACIA, ...inicial?.meta },
    async leer(desde: Mes) {
      return {
        docs: [...docs].filter(([k, v]) => enVentana(mesDeDoc(coleccionDe(k), v), desde)).map(clonar),
        salida: [...salida].map(clonar) as [string, Salida][],
        meta: { ...copia.meta },
      };
    },
    async leerMes(mes: Mes) {
      return [...docs].filter(([k, v]) => mesDeDoc(coleccionDe(k), v) === mes).map(clonar);
    },
    async leerTodo() {
      return [...docs].map(clonar);
    },
    async leerClaves() {
      return [...docs.keys()];
    },
    async escribir(d: [string, unknown][], s: [string, Salida | undefined][]) {
      for (const [k, v] of d) v === undefined ? docs.delete(k) : docs.set(k, structuredClone(v));
      for (const [k, v] of s) v === undefined ? salida.delete(k) : salida.set(k, structuredClone(v));
    },
    async reemplazarDocs(d: [string, unknown][]) {
      docs.clear();
      for (const [k, v] of d) docs.set(k, structuredClone(v));
    },
    async escribirMeta(m: MetaSync) {
      copia.meta = { ...m };
    },
    async borrar() {
      docs.clear();
      salida.clear();
      copia.meta = { ...META_VACIA };
    },
  };
  return copia;
}
