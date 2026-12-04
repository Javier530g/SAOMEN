/**
 * Copia de los datos de Supabase guardada en el propio dispositivo
 * (IndexedDB), para que la app abra al instante y funcione sin cobertura.
 *
 * - `docs`: la última versión conocida de cada registro.
 * - `salida`: cambios hechos aquí que aún no han llegado a Supabase. Se
 *   guardan para que no se pierdan aunque se cierre la app sin conexión.
 *
 * Las claves son «coleccion/id» (p. ej. «piezas/abc», «config/ajustes»).
 */

export type Salida = { op: 'guardar'; datos: unknown } | { op: 'borrar' };

export interface ContenidoLocal {
  docs: [string, unknown][];
  salida: [string, Salida][];
}

export interface CopiaLocal {
  leer(): Promise<ContenidoLocal>;
  /** Aplica cambios sueltos; `undefined` borra la entrada. */
  escribir(docs: [string, unknown][], salida: [string, Salida | undefined][]): Promise<void>;
  /** Sustituye todos los registros (tras descargar todo de Supabase). */
  reemplazarDocs(docs: [string, unknown][]): Promise<void>;
  /** Borra la copia (al cerrar sesión o si se pierde el acceso). */
  borrar(): Promise<void>;
}

const BD = 'saomen-copia';
const DOCS = 'docs';
const SALIDA = 'salida';

/** Copia en IndexedDB, separada por espacio de trabajo. */
export function copiaIndexedDB(espacio: string): CopiaLocal {
  const prefijo = `${espacio}|`;
  const rango = () => IDBKeyRange.bound(prefijo, `${prefijo}￿`);
  let bd: Promise<IDBDatabase> | null = null;
  const abrir = () =>
    (bd ??= new Promise((ok, mal) => {
      const peticion = indexedDB.open(BD, 1);
      peticion.onupgradeneeded = () => {
        peticion.result.createObjectStore(DOCS);
        peticion.result.createObjectStore(SALIDA);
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

  const sinPrefijo = (k: IDBValidKey) => String(k).slice(prefijo.length);

  return {
    async leer() {
      const res: ContenidoLocal = { docs: [], salida: [] };
      await transaccion([DOCS, SALIDA], 'readonly', (t) => {
        for (const [almacen, destino] of [
          [DOCS, res.docs],
          [SALIDA, res.salida],
        ] as const) {
          const s = t.objectStore(almacen);
          const claves = s.getAllKeys(rango());
          const valores = s.getAll(rango());
          valores.onsuccess = () =>
            claves.result.forEach((k, i) => (destino as [string, unknown][]).push([sinPrefijo(k), valores.result[i]]));
        }
      });
      return res;
    },
    async escribir(docs, salida) {
      if (!docs.length && !salida.length) return;
      await transaccion([DOCS, SALIDA], 'readwrite', (t) => {
        for (const [almacen, lista] of [
          [DOCS, docs],
          [SALIDA, salida],
        ] as const) {
          const s = t.objectStore(almacen);
          for (const [k, v] of lista) {
            if (v === undefined) s.delete(prefijo + k);
            else s.put(v, prefijo + k);
          }
        }
      });
    },
    async reemplazarDocs(docs) {
      await transaccion([DOCS], 'readwrite', (t) => {
        const s = t.objectStore(DOCS);
        s.delete(rango());
        for (const [k, v] of docs) s.put(v, prefijo + k);
      });
    },
    async borrar() {
      await transaccion([DOCS, SALIDA], 'readwrite', (t) => {
        t.objectStore(DOCS).delete(rango());
        t.objectStore(SALIDA).delete(rango());
      });
    },
  };
}

/** Copia en memoria: para los tests y si el navegador no deja usar IndexedDB. */
export function copiaEnMemoria(inicial?: ContenidoLocal): CopiaLocal & { docs: Map<string, unknown>; salida: Map<string, Salida> } {
  const docs = new Map(inicial?.docs);
  const salida = new Map(inicial?.salida);
  return {
    docs,
    salida,
    async leer() {
      return { docs: [...docs].map(([k, v]) => [k, structuredClone(v)]), salida: [...salida].map(([k, v]) => [k, structuredClone(v)]) };
    },
    async escribir(d, s) {
      for (const [k, v] of d) v === undefined ? docs.delete(k) : docs.set(k, structuredClone(v));
      for (const [k, v] of s) v === undefined ? salida.delete(k) : salida.set(k, structuredClone(v));
    },
    async reemplazarDocs(d) {
      docs.clear();
      for (const [k, v] of d) docs.set(k, structuredClone(v));
    },
    async borrar() {
      docs.clear();
      salida.clear();
    },
  };
}
