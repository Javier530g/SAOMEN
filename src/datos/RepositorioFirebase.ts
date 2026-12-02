import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  writeBatch,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';
import type { Ajustes, DatosApp, Id } from '../modelo/tipos';
import type { Coleccion, Repositorio } from './Repositorio';
import { normalizarDatos } from './migraciones';
import { datosIniciales } from './semilla';

type NombreColeccion = 'planes' | 'clientes' | 'meses' | 'piezas' | 'eventos';
const COLECCIONES: NombreColeccion[] = ['planes', 'clientes', 'meses', 'piezas', 'eventos'];

/** Espera antes de enviar una edición, para no escribir en cada tecla. */
const ESPERA_MS = 500;
const MAX_LOTE = 450; // Firestore admite 500 operaciones por lote

/**
 * Repositorio en Cloud Firestore, compartido en tiempo real.
 *
 * Estructura: espacios/{espacio}/{coleccion}/{id} y
 * espacios/{espacio}/config/ajustes.
 *
 * Mantiene una copia en memoria alimentada por `onSnapshot`: la app lee de
 * ella y solo se descargan los cambios. Las ediciones de una pieza se
 * agrupan (ESPERA_MS) y, mientras hay una edición propia pendiente, se
 * ignoran los cambios remotos de ese documento para que el texto no
 * "salte" mientras se escribe.
 */
export class RepositorioFirebase implements Repositorio {
  planes: Coleccion<DatosApp['planes'][number]>;
  clientes: Coleccion<DatosApp['clientes'][number]>;
  meses: Coleccion<DatosApp['meses'][number]>;
  piezas: Coleccion<DatosApp['piezas'][number]>;
  eventos: Coleccion<DatosApp['eventos'][number]>;

  private cache = Object.fromEntries(COLECCIONES.map((c) => [c, new Map<Id, DocumentData>()])) as Record<
    NombreColeccion,
    Map<Id, DocumentData>
  >;
  private ajustes: unknown = null;
  private ajustesExisten = false;
  private pendientes = new Map<string, ReturnType<typeof setTimeout>>();
  private escrituras = new Map<string, () => Promise<void>>();
  private oyentes = new Set<() => void>();
  private cancelaciones: (() => void)[] = [];
  private listo: Promise<void>;
  private sembrado = false;

  constructor(
    private db: Firestore,
    private espacio: string,
  ) {
    this.planes = this.coleccion('planes');
    this.clientes = this.coleccion('clientes');
    this.meses = this.coleccion('meses');
    this.piezas = this.coleccion('piezas');
    this.eventos = this.coleccion('eventos');

    this.listo = new Promise((resolver, rechazar) => {
      let faltan = COLECCIONES.length + 1;
      const cargado = new Set<string>();
      const primeraVez = (clave: string) => {
        if (cargado.has(clave)) return false;
        cargado.add(clave);
        if (--faltan === 0) resolver();
        return true;
      };

      for (const nombre of COLECCIONES) {
        this.cancelaciones.push(
          onSnapshot(
            collection(db, 'espacios', espacio, nombre),
            (snap) => {
              let cambio = false;
              for (const ch of snap.docChanges()) {
                if (this.pendientes.has(`${nombre}/${ch.doc.id}`)) continue;
                if (ch.type === 'removed') this.cache[nombre].delete(ch.doc.id);
                else this.cache[nombre].set(ch.doc.id, ch.doc.data());
                cambio = true;
              }
              if (!primeraVez(nombre) && cambio) this.avisar();
            },
            (e) => (cargado.size < COLECCIONES.length + 1 ? rechazar(e) : console.error(e)),
          ),
        );
      }
      this.cancelaciones.push(
        onSnapshot(
          this.refAjustes(),
          (snap) => {
            this.ajustesExisten = snap.exists();
            if (this.pendientes.has('config/ajustes')) return;
            this.ajustes = snap.data() ?? null;
            if (!primeraVez('ajustes')) this.avisar();
          },
          (e) => (cargado.size < COLECCIONES.length + 1 ? rechazar(e) : console.error(e)),
        ),
      );
    });

    // Si se cierra o se oculta la pestaña, se envía lo pendiente al momento.
    const vaciar = () => document.visibilityState === 'hidden' && this.enviarPendientes();
    document.addEventListener('visibilitychange', vaciar);
    window.addEventListener('pagehide', () => this.enviarPendientes());
    this.cancelaciones.push(() => document.removeEventListener('visibilitychange', vaciar));
  }

  /** Corta las conexiones en tiempo real (al cerrar sesión). */
  cerrar() {
    this.enviarPendientes();
    this.cancelaciones.forEach((c) => c());
  }

  private refAjustes() {
    return doc(this.db, 'espacios', this.espacio, 'config', 'ajustes');
  }

  private avisar() {
    this.oyentes.forEach((f) => f());
  }

  /** Programa una escritura agrupando ediciones seguidas del mismo documento. */
  private programar(clave: string, escritura: () => Promise<void>) {
    clearTimeout(this.pendientes.get(clave));
    this.escrituras.set(clave, escritura);
    this.pendientes.set(
      clave,
      setTimeout(() => this.enviar(clave), ESPERA_MS),
    );
  }

  private enviar(clave: string) {
    const escritura = this.escrituras.get(clave);
    clearTimeout(this.pendientes.get(clave));
    this.pendientes.delete(clave);
    this.escrituras.delete(clave);
    escritura?.().catch((e) => console.error('Error al guardar en Firebase', e));
  }

  private enviarPendientes() {
    [...this.pendientes.keys()].forEach((k) => this.enviar(k));
  }

  private cancelarPendiente(clave: string) {
    clearTimeout(this.pendientes.get(clave));
    this.pendientes.delete(clave);
    this.escrituras.delete(clave);
  }

  private coleccion<T extends { id: Id }>(nombre: NombreColeccion): Coleccion<T> {
    const ref = (id: Id) => doc(this.db, 'espacios', this.espacio, nombre, id);
    return {
      listar: async () => {
        await this.listo;
        return [...this.cache[nombre].values()] as T[];
      },
      guardar: async (item) => {
        this.cache[nombre].set(item.id, item);
        this.programar(`${nombre}/${item.id}`, () => setDoc(ref(item.id), item));
      },
      guardarVarios: async (items) => {
        for (let i = 0; i < items.length; i += MAX_LOTE) {
          const lote = writeBatch(this.db);
          for (const it of items.slice(i, i + MAX_LOTE)) {
            this.cancelarPendiente(`${nombre}/${it.id}`);
            this.cache[nombre].set(it.id, it);
            lote.set(ref(it.id), it);
          }
          await lote.commit();
        }
      },
      eliminar: async (id) => {
        this.cancelarPendiente(`${nombre}/${id}`);
        this.cache[nombre].delete(id);
        await deleteDoc(ref(id));
      },
      eliminarVarios: async (ids) => {
        for (let i = 0; i < ids.length; i += MAX_LOTE) {
          const lote = writeBatch(this.db);
          for (const id of ids.slice(i, i + MAX_LOTE)) {
            this.cancelarPendiente(`${nombre}/${id}`);
            this.cache[nombre].delete(id);
            lote.delete(ref(id));
          }
          await lote.commit();
        }
      },
    };
  }

  async obtenerAjustes(): Promise<Ajustes> {
    await this.listo;
    return normalizarDatos({ ajustes: this.ajustes }).ajustes;
  }

  async guardarAjustes(ajustes: Ajustes) {
    this.ajustes = ajustes;
    this.programar('config/ajustes', () => setDoc(this.refAjustes(), ajustes));
  }

  async cargarTodo(): Promise<DatosApp> {
    await this.listo;
    // Primera vez que alguien entra: se crean los planes y ajustes de ejemplo.
    if (!this.sembrado && !this.ajustesExisten && COLECCIONES.every((c) => this.cache[c].size === 0)) {
      this.sembrado = true;
      await this.reemplazarTodo(datosIniciales());
    }
    return normalizarDatos({
      ...(Object.fromEntries(COLECCIONES.map((c) => [c, [...this.cache[c].values()]])) as Record<NombreColeccion, unknown>),
      ajustes: this.ajustes,
    });
  }

  async reemplazarTodo(datos: DatosApp) {
    await this.listo;
    for (const c of COLECCIONES) {
      const actuales = [...this.cache[c].keys()];
      const nuevos = new Set(datos[c].map((x) => x.id));
      await this[c].eliminarVarios(actuales.filter((id) => !nuevos.has(id)));
      await (this[c] as Coleccion<{ id: Id }>).guardarVarios(datos[c]);
    }
    this.cancelarPendiente('config/ajustes');
    this.ajustes = datos.ajustes;
    await setDoc(this.refAjustes(), datos.ajustes);
  }

  suscribir(alCambiar: () => void) {
    this.oyentes.add(alCambiar);
    return () => this.oyentes.delete(alCambiar);
  }
}
