import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { Ajustes, DatosApp, Id } from '../modelo/tipos';
import type { Coleccion, Repositorio } from './Repositorio';
import { normalizarDatos } from './migraciones';
import { datosIniciales } from './semilla';
import { nuevoId } from '../logica/util';
import { copiaIndexedDB, type CopiaLocal, type Salida } from './copiaLocal';

type NombreColeccion = 'planes' | 'clientes' | 'meses' | 'piezas' | 'eventos';
const COLECCIONES: NombreColeccion[] = ['planes', 'clientes', 'meses', 'piezas', 'eventos'];
/** Los ajustes van en la misma tabla, como colección «config». */
const CONFIG = 'config';
const AJUSTES = 'ajustes';
const CLAVE_AJUSTES = `${CONFIG}/${AJUSTES}`;

const TABLA = 'documentos';
/** Espera antes de enviar una edición, para no escribir en cada tecla. */
const ESPERA_MS = 500;
/** Espera antes de guardar en el dispositivo. */
const ESPERA_LOCAL_MS = 150;
/** Reintentos cuando no hay conexión: cada vez más espaciados. */
const REINTENTOS_MS = [2000, 5000, 15000, 30000, 60000];
/** Filas por petición (la API de Supabase devuelve como mucho 1000). */
const PAGINA = 1000;
const MAX_LOTE = 500;
const MAX_BORRAR = 200; // los ids van en la URL

interface Fila {
  espacio: string;
  coleccion: string;
  id: string;
  datos: unknown;
  origen: string | null;
}

export interface EstadoConexion {
  enLinea: boolean;
  /** Cambios hechos en este dispositivo que aún no han llegado a Supabase. */
  pendientes: number;
}

const clave = (coleccion: string, id: string) => `${coleccion}/${id}`;
const partes = (k: string) => {
  const i = k.indexOf('/');
  return [k.slice(0, i), k.slice(i + 1)] as const;
};

/**
 * Repositorio en Supabase (Postgres), compartido en tiempo real y preparado
 * para la mala cobertura.
 *
 * Todo vive en la tabla `documentos` (espacio, coleccion, id, datos jsonb);
 * ver supabase/esquema.sql. Quién puede leer y escribir lo decide la
 * política de seguridad con la tabla `acceso`.
 *
 * - Guarda una copia en el dispositivo (copiaLocal): la app abre al momento
 *   con lo último que vio y después se pone al día con Supabase.
 * - Cada cambio va a una «salida» que también se guarda en el dispositivo y
 *   se envía en cuanto hay conexión (agrupando lo que se escribe seguido).
 *   Sin cobertura no se pierde nada: se reintenta solo y al volver la red.
 * - Los cambios de los demás llegan en tiempo real. Mientras un registro tiene
 *   un cambio propio sin enviar, se ignoran los ajenos para que el texto no
 *   «salte» al escribir. Cada pestaña firma sus cambios en `origen` para
 *   ignorar su propio eco.
 */
export class RepositorioSupabase implements Repositorio {
  planes: Coleccion<DatosApp['planes'][number]>;
  clientes: Coleccion<DatosApp['clientes'][number]>;
  meses: Coleccion<DatosApp['meses'][number]>;
  piezas: Coleccion<DatosApp['piezas'][number]>;
  eventos: Coleccion<DatosApp['eventos'][number]>;

  private cache = Object.fromEntries(COLECCIONES.map((c) => [c, new Map<Id, unknown>()])) as Record<
    NombreColeccion,
    Map<Id, unknown>
  >;
  private ajustes: unknown = null;
  private salida = new Map<string, Salida>();
  private readonly origen = nuevoId();
  private oyentes = new Set<() => void>();
  private oyentesConexion = new Set<() => void>();
  private cancelaciones: (() => void)[] = [];
  private canal: RealtimeChannel;
  private listo: Promise<void>;
  private sembrado = false;
  /** Ya se ha descargado todo de Supabase al menos una vez en esta sesión. */
  private servidorVisto = false;
  private enLinea = typeof navigator === 'undefined' ? true : navigator.onLine !== false;

  private sucios = new Set<string>();
  private relojLocal: ReturnType<typeof setTimeout> | undefined;
  private relojEnvio: ReturnType<typeof setTimeout> | undefined;
  private relojReintento: ReturnType<typeof setTimeout> | undefined;
  private reintento = 0;
  private enviando: Promise<void> | null = null;
  private sincronizando: Promise<void> | null = null;
  /** Registros que han cambiado por tiempo real durante una descarga. */
  private tocadosAlDescargar: Set<string> | null = null;
  private cerrado = false;

  constructor(
    private db: SupabaseClient,
    private espacio: string,
    private copia: CopiaLocal = copiaIndexedDB(espacio),
  ) {
    this.planes = this.coleccion('planes');
    this.clientes = this.coleccion('clientes');
    this.meses = this.coleccion('meses');
    this.piezas = this.coleccion('piezas');
    this.eventos = this.coleccion('eventos');

    // Primero se escucha y luego se descarga, para no perder cambios que
    // lleguen mientras tanto. Los que llegan durante la descarga mandan.
    let suscritoAntes = false;
    this.canal = db
      .channel(`documentos-${espacio}-${this.origen}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: TABLA }, (cambio) => {
        const borrado = cambio.eventType === 'DELETE';
        const fila = (borrado ? cambio.old : cambio.new) as Partial<Fila>;
        if (!fila.coleccion || !fila.id || fila.espacio !== espacio) return;
        if (!borrado && fila.origen === this.origen) return; // eco propio
        const k = clave(fila.coleccion, fila.id);
        if (this.salida.has(k)) return;
        this.tocadosAlDescargar?.add(k);
        if (this.aplicar(k, borrado ? undefined : fila.datos)) {
          this.marcarSucio(k);
          this.avisar();
        }
      })
      .subscribe((estado, error) => {
        if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT') console.warn('Tiempo real sin conexión', error);
        // Al recuperar la conexión se envía lo pendiente y se vuelve a descargar por si se perdió algo.
        if (estado === 'SUBSCRIBED') {
          if (suscritoAntes) void this.sincronizar();
          suscritoAntes = true;
        }
      });
    this.cancelaciones.push(() => void db.removeChannel(this.canal));

    this.listo = this.arrancar();

    // Al ocultar o cerrar la app se guarda y se envía lo pendiente al momento;
    // al volver la red, también.
    const alOcultar = () => {
      if (document.visibilityState === 'hidden') this.vaciar();
      else if (this.salida.size) void this.enviarSalida();
    };
    const alSalir = () => this.vaciar();
    const conRed = () => {
      this.marcarEnLinea(true);
      void this.sincronizar();
    };
    const sinRed = () => this.marcarEnLinea(false);
    document.addEventListener('visibilitychange', alOcultar);
    window.addEventListener('pagehide', alSalir);
    window.addEventListener('online', conRed);
    window.addEventListener('offline', sinRed);
    this.cancelaciones.push(() => {
      document.removeEventListener('visibilitychange', alOcultar);
      window.removeEventListener('pagehide', alSalir);
      window.removeEventListener('online', conRed);
      window.removeEventListener('offline', sinRed);
    });
  }

  /** Corta las conexiones en tiempo real (al cerrar sesión). */
  cerrar() {
    this.vaciar();
    this.cerrado = true;
    clearTimeout(this.relojReintento);
    this.cancelaciones.forEach((c) => c());
  }

  estadoConexion(): EstadoConexion {
    return { enLinea: this.enLinea, pendientes: this.salida.size };
  }

  suscribirConexion(alCambiar: () => void) {
    this.oyentesConexion.add(alCambiar);
    return () => this.oyentesConexion.delete(alCambiar);
  }

  // ---------- Arranque y sincronización ----------

  private async arrancar() {
    try {
      const local = await this.copia.leer();
      for (const [k, v] of local.docs) this.aplicar(k, v);
      for (const [k, s] of local.salida) this.salida.set(k, s);
      if (local.docs.length) {
        // Con copia en el dispositivo se abre ya; Supabase se consulta por detrás.
        if (this.salida.size) this.avisarConexion();
        void this.sincronizar();
        return;
      }
    } catch (e) {
      console.error('No se ha podido leer la copia del dispositivo', e);
    }
    // Primera vez en este dispositivo: hace falta descargarlo todo.
    await this.sincronizar(true);
  }

  /** Envía lo pendiente y se pone al día con Supabase. */
  private sincronizar(obligatorio = false): Promise<void> {
    if (this.sincronizando && !obligatorio) return this.sincronizando;
    const tarea = (async () => {
      await this.enviarSalida();
      this.tocadosAlDescargar = new Set();
      let filas: Fila[];
      try {
        filas = await this.descargar();
        this.marcarEnLinea(true);
      } catch (e) {
        this.tocadosAlDescargar = null;
        this.marcarEnLinea(false);
        if (obligatorio) throw e;
        this.programarReintento();
        return;
      }
      const tocados = this.tocadosAlDescargar;
      this.tocadosAlDescargar = null;

      // Sin los ajustes la respuesta no es fiable (p. ej. sin permiso): no se toca nada.
      const conAjustes = filas.some((f) => f.coleccion === CONFIG && f.id === AJUSTES);
      if (!conAjustes && this.hayDatos()) return;

      const vistos = new Set<string>();
      for (const f of filas) {
        const k = clave(f.coleccion, f.id);
        vistos.add(k);
        if (!this.salida.has(k) && !tocados.has(k)) this.aplicar(k, f.datos);
      }
      // Lo que ya no está en Supabase lo ha borrado otra persona.
      for (const k of this.claves()) {
        if (!vistos.has(k) && !this.salida.has(k) && !tocados.has(k)) this.aplicar(k, undefined);
      }
      this.servidorVisto = true;
      this.reintento = 0;
      this.copia.reemplazarDocs(this.claves().map((k) => [k, this.leer(k)])).catch((e) => console.error(e));
      this.avisar();
    })();
    const envuelta = tarea.finally(() => {
      if (this.sincronizando === envuelta) this.sincronizando = null;
    });
    this.sincronizando = envuelta;
    return envuelta;
  }

  private async descargar(): Promise<Fila[]> {
    // Sin sesión válida Supabase respondería vacío (como si no hubiera nada).
    const { data: sesion } = await this.db.auth.getSession();
    if (!sesion.session) throw new Error('Sin sesión: no se puede descargar');
    const filas: Fila[] = [];
    for (let desde = 0; ; desde += PAGINA) {
      const { data, error } = await this.db
        .from(TABLA)
        .select('espacio, coleccion, id, datos, origen')
        .eq('espacio', this.espacio)
        .order('coleccion')
        .order('id')
        .range(desde, desde + PAGINA - 1);
      if (error) throw error;
      filas.push(...(data as Fila[]));
      if (data.length < PAGINA) return filas;
    }
  }

  // ---------- Envío de la salida ----------

  /** Envía todos los cambios pendientes. Si falla, se reintentará solo. */
  private enviarSalida(): Promise<void> {
    clearTimeout(this.relojEnvio);
    if (this.enviando) return this.enviando.then(() => (this.salida.size ? this.enviarSalida() : undefined));
    const lote = [...this.salida];
    if (!lote.length) return Promise.resolve();

    this.enviando = (async () => {
      try {
        const filas = lote.flatMap(([k, s]) => (s.op === 'guardar' ? [this.fila(k, s.datos)] : []));
        for (let i = 0; i < filas.length; i += MAX_LOTE) {
          const { error } = await this.db.from(TABLA).upsert(filas.slice(i, i + MAX_LOTE));
          if (error) throw error;
        }
        const borrados = new Map<string, string[]>();
        for (const [k, s] of lote) {
          if (s.op !== 'borrar') continue;
          const [c, id] = partes(k);
          borrados.set(c, [...(borrados.get(c) ?? []), id]);
        }
        for (const [c, ids] of borrados) {
          for (let i = 0; i < ids.length; i += MAX_BORRAR) {
            const { error } = await this.db
              .from(TABLA)
              .delete()
              .eq('espacio', this.espacio)
              .eq('coleccion', c)
              .in('id', ids.slice(i, i + MAX_BORRAR));
            if (error) throw error;
          }
        }
        // Confirmados: los que no han vuelto a cambiar mientras se enviaban.
        for (const [k, s] of lote) {
          if (this.salida.get(k) === s) {
            this.salida.delete(k);
            this.marcarSucio(k);
          }
        }
        this.reintento = 0;
        clearTimeout(this.relojReintento);
        this.marcarEnLinea(true);
      } catch (e) {
        console.warn('Sin conexión con Supabase; se reintentará', e);
        this.marcarEnLinea(false);
        this.programarReintento();
      } finally {
        this.avisarConexion();
      }
    })().finally(() => {
      this.enviando = null;
    });
    return this.enviando;
  }

  private programarEnvio(ms: number) {
    clearTimeout(this.relojEnvio);
    this.relojEnvio = setTimeout(() => void this.enviarSalida(), ms);
  }

  private programarReintento() {
    if (this.cerrado) return;
    clearTimeout(this.relojReintento);
    const ms = REINTENTOS_MS[Math.min(this.reintento, REINTENTOS_MS.length - 1)];
    this.reintento += 1;
    this.relojReintento = setTimeout(() => void this.sincronizar(), ms);
  }

  // ---------- Copia en memoria y en el dispositivo ----------

  private claves(): string[] {
    const res = COLECCIONES.flatMap((c) => [...this.cache[c].keys()].map((id) => clave(c, id)));
    if (this.ajustes !== null) res.push(CLAVE_AJUSTES);
    return res;
  }

  private hayDatos() {
    return this.ajustes !== null || COLECCIONES.some((c) => this.cache[c].size > 0);
  }

  private leer(k: string): unknown {
    if (k === CLAVE_AJUSTES) return this.ajustes ?? undefined;
    const [c, id] = partes(k);
    return this.cache[c as NombreColeccion]?.get(id);
  }

  /** Aplica un cambio a la copia en memoria. Devuelve si era de esta app. */
  private aplicar(k: string, datos: unknown): boolean {
    if (k === CLAVE_AJUSTES) {
      this.ajustes = datos ?? null;
      return true;
    }
    const [c, id] = partes(k);
    const mapa = this.cache[c as NombreColeccion];
    if (!mapa) return false;
    if (datos === undefined) mapa.delete(id);
    else mapa.set(id, datos);
    return true;
  }

  /** Cambio hecho en esta app: a memoria, al dispositivo y a la salida. */
  private cambiar(k: string, datos: unknown, esperar: boolean) {
    this.aplicar(k, datos);
    this.salida.set(k, datos === undefined ? { op: 'borrar' } : { op: 'guardar', datos });
    this.marcarSucio(k);
    this.programarEnvio(esperar ? ESPERA_MS : 0);
    if (this.salida.size === 1) this.avisarConexion();
  }

  private marcarSucio(k: string) {
    this.sucios.add(k);
    clearTimeout(this.relojLocal);
    this.relojLocal = setTimeout(() => this.guardarLocal(), ESPERA_LOCAL_MS);
  }

  private guardarLocal() {
    clearTimeout(this.relojLocal);
    const ks = [...this.sucios];
    this.sucios.clear();
    if (!ks.length) return;
    this.copia
      .escribir(
        ks.map((k) => [k, this.leer(k)]),
        ks.map((k) => [k, this.salida.get(k)]),
      )
      .catch((e) => console.error('No se ha podido guardar en el dispositivo', e));
  }

  /** Guarda y envía lo pendiente ya (al ocultar o cerrar la app). */
  private vaciar() {
    this.guardarLocal();
    if (this.salida.size) void this.enviarSalida();
  }

  private fila(k: string, datos: unknown) {
    const [coleccion, id] = partes(k);
    return { espacio: this.espacio, coleccion, id, datos, origen: this.origen, actualizado: new Date().toISOString() };
  }

  private marcarEnLinea(valor: boolean) {
    if (this.enLinea === valor) return;
    this.enLinea = valor;
    this.avisarConexion();
  }

  private avisar() {
    this.oyentes.forEach((f) => f());
  }

  private avisarConexion() {
    this.oyentesConexion.forEach((f) => f());
  }

  // ---------- Interfaz Repositorio ----------

  private coleccion<T extends { id: Id }>(nombre: NombreColeccion): Coleccion<T> {
    return {
      listar: async () => {
        await this.listo;
        return [...this.cache[nombre].values()] as T[];
      },
      guardar: async (item) => {
        this.cambiar(clave(nombre, item.id), item, true);
      },
      guardarVarios: async (items) => {
        for (const it of items) this.cambiar(clave(nombre, it.id), it, false);
        await this.enviarSalida();
      },
      eliminar: async (id) => {
        this.cambiar(clave(nombre, id), undefined, false);
        await this.enviarSalida();
      },
      eliminarVarios: async (ids) => {
        for (const id of ids) this.cambiar(clave(nombre, id), undefined, false);
        await this.enviarSalida();
      },
    };
  }

  async obtenerAjustes(): Promise<Ajustes> {
    await this.listo;
    return normalizarDatos({ ajustes: this.ajustes }).ajustes;
  }

  async guardarAjustes(ajustes: Ajustes) {
    this.cambiar(CLAVE_AJUSTES, ajustes, true);
  }

  async cargarTodo(): Promise<DatosApp> {
    await this.listo;
    // Primera vez que alguien entra: se crean los planes y ajustes de ejemplo.
    if (!this.sembrado && this.servidorVisto && !this.hayDatos()) {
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
      const nuevos = new Set(datos[c].map((x) => x.id));
      for (const id of [...this.cache[c].keys()]) if (!nuevos.has(id)) this.cambiar(clave(c, id), undefined, false);
      for (const it of datos[c]) this.cambiar(clave(c, it.id), it, false);
    }
    this.cambiar(CLAVE_AJUSTES, datos.ajustes, false);
    await this.enviarSalida();
  }

  suscribir(alCambiar: () => void) {
    this.oyentes.add(alCambiar);
    return () => this.oyentes.delete(alCambiar);
  }
}
