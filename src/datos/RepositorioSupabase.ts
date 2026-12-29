import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { Ajustes, DatosApp, Id, Mes } from '../modelo/tipos';
import { COLECCIONES, type Coleccion, type NombreColeccion, type Repositorio } from './Repositorio';
import { normalizarDatos } from './migraciones';
import { datosIniciales } from './semilla';
import { nuevoId } from '../logica/util';
import { copiaIndexedDB, META_VACIA, type CopiaLocal, type MetaSync, type Salida } from './copiaLocal';
import { inicioVentana, mesDeDoc } from './ventana';

/** Los ajustes van en la misma tabla, como colección «config». */
const CONFIG = 'config';
const AJUSTES = 'ajustes';
const CLAVE_AJUSTES = `${CONFIG}/${AJUSTES}`;

const TABLA = 'documentos';
/** Registro de lo borrado (supabase/esquema.sql), para ponerse al día sin descargarlo todo. */
const BORRADOS = 'borrados';
/** Se vuelve a pedir un poco antes del último cambio visto, por si alguno llegó con retraso. */
const MARGEN_MS = 5 * 60 * 1000;
/** Supabase guarda lo borrado 60 días; pasado este tiempo se descarga todo. */
const MAX_SIN_SINCRONIZAR_MS = 45 * 24 * 3600 * 1000;
/**
 * Por seguridad, una vez al día se revisa la lista de lo que hay en Supabase
 * (solo claves y horas, sin los datos) y se descarga lo que falte o sobre: si
 * algún cambio se escapó (tiempo real cortado mientras otra persona creaba un
 * mes, un reloj mal puesto…), como mucho tarda un día en aparecer. Descargarlo
 * todo cada día crecería con los años; la descarga completa queda una vez al mes.
 */
const REVISION_MS = 24 * 3600 * 1000;
const DESCARGA_COMPLETA_MS = 30 * 24 * 3600 * 1000;
/** Función de Supabase que junta los campos cambiados con lo que ya hay (supabase/actualizacion-2). */
const FUNCION_GUARDAR = 'guardar_cambios';
/** Solo la clave y la hora de cada registro: para saber qué ha cambiado sin descargar los datos. */
const LIGERO = 'coleccion, id, actualizado';
const COMPLETO = 'espacio, coleccion, id, datos, origen, actualizado';
/** Espera antes de enviar una edición, para no escribir en cada tecla. */
const ESPERA_MS = 500;
/** Espera antes de guardar en el dispositivo. */
const ESPERA_LOCAL_MS = 150;
/** Reintentos cuando no hay conexión: cada vez más espaciados. */
const REINTENTOS_MS = [2000, 5000, 15000, 30000, 60000];
/** Mientras la app está a la vista, se pone al día cada minuto aunque el tiempo real falle. */
const CADA_MS = 60 * 1000;
/** Al volver a la app no se repite la consulta si se hizo hace menos de esto. */
const MIN_ENTRE_MS = 10 * 1000;
/**
 * Tiempo máximo por petición. Tras un cambio de wifi o con el móvil en reposo
 * una petición puede quedarse colgada; sin límite, la sincronización se
 * quedaría esperándola para siempre y no se descargaría nada más.
 */
const TIEMPO_MAX_MS = 30 * 1000;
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
  actualizado?: string;
}

interface Borrado {
  coleccion: string;
  id: string;
  cuando: string;
}

interface Ligera {
  coleccion: string;
  id: string;
  actualizado: string;
}

/** ¿El error es que la tabla `borrados` no existe (aún no se ha actualizado la base de datos)? */
const faltaTabla = (e: { code?: string; message?: string }) =>
  e.code === 'PGRST205' || e.code === '42P01' || /could not find the table|does not exist/i.test(e.message ?? '');

/** ¿El error es que la función para juntar cambios no existe (aún no se ha actualizado la base de datos)? */
const faltaFuncion = (e: { code?: string; message?: string }) =>
  e.code === 'PGRST202' || e.code === '42883' || /could not find the function/i.test(e.message ?? '');

/**
 * La misma hora escrita de forma comparable: Supabase la da a veces con
 * espacio o sin los dos puntos de la zona, y con microsegundos.
 */
export function marcaHora(s: string | null | undefined): string {
  if (!s) return '';
  const micro = (s.match(/\.(\d+)/)?.[1] ?? '').padEnd(6, '0').slice(0, 6);
  const iso = s.replace(' ', 'T').replace(/\.\d+/, '').replace(/([+-]\d\d)$/, '$1:00');
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? s : `${ms}.${micro}`;
}

/** JSON con las claves ordenadas: Supabase (jsonb) devuelve los objetos con otro orden. */
function estable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(estable).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${estable(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}
export const mismoContenido = (a: unknown, b: unknown) => estable(a) === estable(b);

/**
 * Qué campos (de primer nivel) son distintos entre dos versiones de un
 * registro. Un campo que falta en la nueva no cuenta como cambio: la app
 * siempre guarda todos los campos que conoce, así que si falta es que esta
 * versión no lo conoce (lo añadió una versión más nueva, como el precio de
 * los planes) y no hay que borrarlo.
 */
export function camposCambiados(antes: unknown, despues: unknown): string[] {
  const a = (antes ?? {}) as Record<string, unknown>;
  const d = (despues ?? {}) as Record<string, unknown>;
  return Object.keys(d).filter((k) => !mismoContenido(a[k], d[k]));
}

const esObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** La promesa, o un error «sin red» si tarda más de la cuenta. */
function conLimite<T>(p: PromiseLike<T>, ms = TIEMPO_MAX_MS): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, mal) => {
    reloj = setTimeout(() => mal(new Error('Tiempo de espera agotado: Supabase no responde')), ms);
  });
  return Promise.race([Promise.resolve(p), limite]).finally(() => clearTimeout(reloj));
}

const masReciente = (a: string | null, b: string | null | undefined) => (!a ? (b ?? null) : !b || a >= b ? a : b);
/**
 * Nunca después de ahora: un registro con la hora mal puesta (de antes de que
 * la pusiera el servidor) haría que no se pidiera nada nuevo hasta esa hora.
 */
const conTope = (ultimo: string | null) => {
  const ahora = Date.now();
  return ultimo && Date.parse(ultimo) > ahora ? new Date(ahora).toISOString() : ultimo;
};

/** Por qué no se puede sincronizar (aparte de no tener red). */
export interface Fallo {
  tipo: 'sesion' | 'permiso' | 'otro';
  mensaje: string;
}

export interface EstadoConexion {
  enLinea: boolean;
  /** Cambios hechos en este dispositivo que aún no han llegado a Supabase. */
  pendientes: number;
  /** Última vez que se puso al día con Supabase (hora de este dispositivo). */
  alDia: string | null;
  /** Si enviar o descargar falla por algo que no es la red. */
  fallo: Fallo | null;
  /** Si llegan al momento los cambios de los demás. */
  tiempoReal: boolean;
}

/** Clasifica un error de Supabase: sin red, sesión caducada, sin permiso u otro. */
export function tipoDeError(e: unknown): 'red' | Fallo['tipo'] {
  const x = (e ?? {}) as { code?: string; message?: string; status?: number; name?: string };
  const texto = `${x.name ?? ''} ${x.message ?? String(e)}`;
  if (/failed to fetch|load failed|networkerror|network request failed|fetch failed|AuthRetryableFetchError|AbortError|tiempo de espera/i.test(texto))
    return 'red';
  if (x.status === 401 || x.code === 'PGRST301' || x.code === 'PGRST303' || /jwt|refresh token|sin sesión|auth session missing/i.test(texto))
    return 'sesion';
  if (x.status === 403 || x.code === '42501' || /row-level security|permission denied/i.test(texto)) return 'permiso';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'red';
  return 'otro';
}

const MENSAJE_FALLO: Record<Fallo['tipo'], string> = {
  sesion: 'La sesión ha caducado.',
  permiso: 'Esta cuenta no tiene permiso para guardar en el equipo.',
  otro: 'Supabase ha rechazado los cambios.',
};
const fallo = (tipo: Fallo['tipo'], e: unknown): Fallo => ({
  tipo,
  mensaje: `${MENSAJE_FALLO[tipo]} ${((e as { message?: string })?.message ?? String(e)).slice(0, 160)}`.trim(),
});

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
 * - Guarda una copia completa en el dispositivo (copiaLocal): la app abre al
 *   momento con lo último que vio y después se pone al día con Supabase,
 *   descargando solo lo que ha cambiado (con la tabla `borrados` se sabe
 *   también lo que otros han borrado).
 * - En memoria solo está lo reciente y lo pendiente (ventana.ts); los meses
 *   antiguos se leen de la copia del dispositivo al abrirlos (cargarMes).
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
  notas: Coleccion<DatosApp['notas'][number]>;
  clientesWeb: Coleccion<DatosApp['clientesWeb'][number]>;
  proyectos: Coleccion<DatosApp['proyectos'][number]>;
  fechasWeb: Coleccion<DatosApp['fechasWeb'][number]>;
  packs: Coleccion<DatosApp['packs'][number]>;
  tiempos: Coleccion<DatosApp['tiempos'][number]>;
  cobros: Coleccion<DatosApp['cobros'][number]>;
  extras: Coleccion<DatosApp['extras'][number]>;
  traspasosIva: Coleccion<DatosApp['traspasosIva'][number]>;
  condicionesCobro: Coleccion<DatosApp['condicionesCobro'][number]>;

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
  /** Primer mes que se carga al abrir; los anteriores, al pedirlos. */
  private readonly desde: Mes = inicioVentana();
  /** Meses antiguos ya cargados en memoria. */
  private historicos = new Set<Mes>();
  private cargas = new Map<Mes, Promise<void>>();
  private meta: MetaSync = { ...META_VACIA };
  /** false si la base de datos aún no tiene la tabla `borrados`: se descarga todo. */
  private incremental = true;
  /** false si la base de datos aún no tiene la función para juntar cambios: se envía todo el registro. */
  private fusion = true;
  /**
   * Versión (hora de Supabase) de lo que hay en esta app, por registro. Con
   * ella se sabe qué hay que descargar sin volver a bajar lo que ya se tiene.
   */
  private versiones = new Map<string, string>();
  /** Ya se ha descargado todo de Supabase al menos una vez en esta sesión. */
  private servidorVisto = false;
  private enLinea = typeof navigator === 'undefined' ? true : navigator.onLine !== false;

  /** Pendiente de guardar en el dispositivo: registros (undefined = borrar) y entradas de la salida. */
  private docsSucios = new Map<string, unknown>();
  private salidaSucia = new Set<string>();
  private relojLocal: ReturnType<typeof setTimeout> | undefined;
  /** Última escritura en el dispositivo (en fila, una tras otra). */
  private escrituraLocal: Promise<boolean> = Promise.resolve(true);
  private relojEnvio: ReturnType<typeof setTimeout> | undefined;
  private relojReintento: ReturnType<typeof setTimeout> | undefined;
  private reintento = 0;
  private enviando: Promise<void> | null = null;
  private sincronizando: Promise<void> | null = null;
  /** Registros que han cambiado por tiempo real durante una descarga, con su valor. */
  private tocadosAlDescargar: Map<string, unknown> | null = null;
  private cerrado = false;
  private alDia: string | null = null;
  private ultimoIntento = 0;
  private falloEnvio: Fallo | null = null;
  private falloDescarga: Fallo | null = null;
  private tiempoReal = false;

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
    this.notas = this.coleccion('notas');
    this.clientesWeb = this.coleccion('clientesWeb');
    this.proyectos = this.coleccion('proyectos');
    this.fechasWeb = this.coleccion('fechasWeb');
    this.packs = this.coleccion('packs');
    this.tiempos = this.coleccion('tiempos');
    this.cobros = this.coleccion('cobros');
    this.extras = this.coleccion('extras');
    this.traspasosIva = this.coleccion('traspasosIva');
    this.condicionesCobro = this.coleccion('condicionesCobro');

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
        const datos = borrado ? undefined : fila.datos;
        this.tocadosAlDescargar?.set(k, datos);
        this.apuntarVersion(k, borrado ? undefined : fila.actualizado);
        if (this.aplicar(k, datos)) {
          this.guardarEnDispositivo(k, datos);
          this.avisar();
        }
      })
      .subscribe((estado, error) => {
        if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT') console.warn('Tiempo real sin conexión', error);
        if (this.tiempoReal !== (estado === 'SUBSCRIBED')) {
          this.tiempoReal = estado === 'SUBSCRIBED';
          this.avisarConexion();
        }
        // Al recuperar la conexión se envía lo pendiente y se vuelve a descargar por si se perdió algo.
        if (estado === 'SUBSCRIBED') {
          if (suscritoAntes) void this.sincronizar();
          suscritoAntes = true;
        }
      });
    this.cancelaciones.push(() => void db.removeChannel(this.canal));

    this.listo = this.arrancar();

    // Al ocultar o cerrar la app se guarda y se envía lo pendiente al momento;
    // al volver a ella (o la red) se pone al día: el tiempo real puede haberse
    // cortado mientras estaba en segundo plano (móvil bloqueado, ordenador en
    // reposo, cambio de wifi) sin que nadie se entere.
    const alOcultar = () => {
      if (document.visibilityState === 'hidden') this.vaciar();
      else this.ponerseAlDia();
    };
    const alEnfocar = () => this.ponerseAlDia();
    const reloj = setInterval(() => {
      if (document.visibilityState !== 'hidden') this.ponerseAlDia();
    }, CADA_MS);
    const alSalir = () => this.vaciar();
    const conRed = () => {
      this.marcarEnLinea(true);
      void this.sincronizar();
    };
    const sinRed = () => this.marcarEnLinea(false);
    document.addEventListener('visibilitychange', alOcultar);
    window.addEventListener('focus', alEnfocar);
    window.addEventListener('pagehide', alSalir);
    window.addEventListener('online', conRed);
    window.addEventListener('offline', sinRed);
    this.cancelaciones.push(() => {
      document.removeEventListener('visibilitychange', alOcultar);
      window.removeEventListener('pagehide', alSalir);
      window.removeEventListener('online', conRed);
      window.removeEventListener('offline', sinRed);
      window.removeEventListener('focus', alEnfocar);
      clearInterval(reloj);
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
    return {
      enLinea: this.enLinea,
      pendientes: this.salida.size,
      alDia: this.alDia,
      fallo: this.falloEnvio ?? this.falloDescarga,
      tiempoReal: this.tiempoReal,
    };
  }

  /** Envía lo pendiente y descarga lo nuevo, salvo si se acaba de hacer. */
  private ponerseAlDia() {
    if (this.cerrado || Date.now() - this.ultimoIntento < MIN_ENTRE_MS) return;
    void this.sincronizar();
  }

  /**
   * «Sincronizar ahora» (Ajustes): envía lo pendiente y vuelve a descargarlo
   * todo de Supabase. Lanza el error si no se puede.
   */
  async sincronizarAhora(): Promise<void> {
    await this.listo;
    await this.sincronizando?.catch(() => undefined);
    this.meta = { ...this.meta, completo: null };
    await this.sincronizar(true);
    if (this.falloEnvio) throw new Error(this.falloEnvio.mensaje);
    if (this.salida.size) throw new Error('No se han podido enviar todos los cambios. Revisa la conexión.');
  }

  suscribirConexion(alCambiar: () => void) {
    this.oyentesConexion.add(alCambiar);
    return () => this.oyentesConexion.delete(alCambiar);
  }

  // ---------- Arranque y sincronización ----------

  private async arrancar() {
    try {
      const local = await this.copia.leer(this.desde);
      this.meta = local.meta;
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
    this.ultimoIntento = Date.now();
    const tarea = (async () => {
      await this.enviarSalida();
      this.tocadosAlDescargar = new Map();
      try {
        const cambios = this.puedeSoloCambios() ? await this.descargarCambios() : null;
        if (cambios) {
          this.aplicarCambios(cambios.filas, cambios.borrados, cambios.ultimo);
          if (this.tocaRevisar()) await this.revisar();
        } else this.aplicarTodo(await this.descargarTodo());
        this.marcarEnLinea(true);
        this.servidorVisto = true;
        this.alDia = new Date().toISOString();
        this.falloDescarga = null;
        // Si los envíos fallan por algo que no es la red, se sigue reintentando.
        if (!this.falloEnvio) this.reintento = 0;
        this.avisarConexion();
        // La marca de «descargado hasta aquí» va después de los datos: si la
        // app se cierra entre medias, la próxima vez se vuelve a pedir lo mismo.
        const meta = { ...this.meta };
        void this.guardarLocal()
          .then((ok) => (ok ? this.copia.escribirMeta(meta) : undefined))
          .catch((e) => console.error(e));
        this.avisar();
      } catch (e) {
        const tipo = tipoDeError(e);
        if (tipo === 'red') this.marcarEnLinea(false);
        else {
          this.falloDescarga = fallo(tipo, e);
          this.avisarConexion();
          if (tipo === 'sesion') await this.renovarSesion();
        }
        if (obligatorio) throw e;
        this.programarReintento();
      } finally {
        this.tocadosAlDescargar = null;
      }
    })();
    const envuelta = tarea.finally(() => {
      if (this.sincronizando === envuelta) this.sincronizando = null;
    });
    this.sincronizando = envuelta;
    return envuelta;
  }

  /** ¿Basta con descargar lo que ha cambiado desde la última vez? */
  private puedeSoloCambios() {
    const { ultimo, completo } = this.meta;
    const ahora = Date.now();
    return (
      this.incremental &&
      this.hayDatos() &&
      !!ultimo &&
      !!completo &&
      ahora - Date.parse(ultimo) < MAX_SIN_SINCRONIZAR_MS &&
      ahora - Date.parse(completo) < DESCARGA_COMPLETA_MS
    );
  }

  /** ¿Hace más de un día que no se revisa la lista de lo que hay en Supabase? */
  private tocaRevisar() {
    const { revisado } = this.meta;
    return !revisado || Date.now() - Date.parse(revisado) >= REVISION_MS;
  }

  private apuntarVersion(k: string, actualizado: string | undefined) {
    if (actualizado) this.versiones.set(k, marcaHora(actualizado));
    else this.versiones.delete(k);
  }

  /** ¿Lo ha cambiado esta app (sin enviar) o ha llegado por tiempo real durante la descarga? */
  private esLocal(k: string) {
    return this.salida.has(k) || !!this.tocadosAlDescargar?.has(k);
  }

  /** Descarga completa: la copia del dispositivo pasa a ser igual que Supabase. */
  private aplicarTodo(filas: Fila[]) {
    // Sin los ajustes la respuesta no es fiable (p. ej. sin permiso): no se toca nada.
    const conAjustes = filas.some((f) => f.coleccion === CONFIG && f.id === AJUSTES);
    if (!conAjustes && this.hayDatos()) return;

    const servidor = new Map<string, unknown>();
    let ultimo: string | null = null;
    for (const f of filas) {
      const k = clave(f.coleccion, f.id);
      servidor.set(k, f.datos);
      ultimo = masReciente(ultimo, f.actualizado);
      if (!this.esLocal(k)) {
        this.aplicar(k, f.datos);
        this.apuntarVersion(k, f.actualizado);
      }
    }
    // Lo que ya no está en Supabase lo ha borrado otra persona.
    for (const k of this.claves()) {
      if (!servidor.has(k) && !this.esLocal(k)) {
        this.aplicar(k, undefined);
        this.versiones.delete(k);
      }
    }
    // En el dispositivo, lo de Supabase salvo lo que aún manda aquí.
    for (const [k, v] of this.tocadosAlDescargar ?? []) servidor.set(k, v);
    for (const [k, s] of this.salida) servidor.set(k, s.op === 'guardar' ? s.datos : undefined);
    for (const k of this.docsSucios.keys()) this.docsSucios.delete(k);
    const docs = [...servidor].filter(([, v]) => v !== undefined);
    void this.enFila(() => this.copia.reemplazarDocs(docs));
    const ahora = new Date().toISOString();
    this.meta = { ultimo: conTope(masReciente(this.meta.ultimo, ultimo)), completo: ahora, revisado: ahora };
  }

  /** Solo lo que ha cambiado: se aplica en memoria y en el dispositivo. */
  private aplicarCambios(filas: Fila[], borrados: Borrado[], ultimoVisto: string | null = null) {
    let ultimo = masReciente(this.meta.ultimo, ultimoVisto);
    for (const b of borrados) {
      const k = clave(b.coleccion, b.id);
      ultimo = masReciente(ultimo, b.cuando);
      if (this.esLocal(k) || k === CLAVE_AJUSTES) continue;
      this.aplicar(k, undefined);
      this.guardarEnDispositivo(k, undefined);
      this.versiones.delete(k);
    }
    for (const f of filas) {
      const k = clave(f.coleccion, f.id);
      ultimo = masReciente(ultimo, f.actualizado);
      if (this.esLocal(k)) continue;
      this.aplicar(k, f.datos);
      this.guardarEnDispositivo(k, f.datos);
      this.apuntarVersion(k, f.actualizado);
    }
    this.meta = { ...this.meta, ultimo: conTope(ultimo) };
  }

  /**
   * Revisión diaria, sin descargar los datos: se compara la lista de lo que
   * hay en Supabase (clave y hora) con lo que hay en el dispositivo, y solo se
   * descarga lo que falta o ha cambiado; lo que ya no está, se quita.
   */
  private async revisar() {
    const lista = await this.paginas<Ligera>((a, b) =>
      this.db.from(TABLA).select(LIGERO).eq('espacio', this.espacio).order('coleccion').order('id').range(a, b),
    );
    // Sin los ajustes la respuesta no es fiable (p. ej. sin permiso): no se toca nada.
    if (!lista.some((l) => l.coleccion === CONFIG && l.id === AJUSTES) && this.hayDatos()) return;
    await this.guardarLocal();
    let locales: Set<string>;
    try {
      locales = new Set([...(await this.copia.leerClaves()), ...this.claves()]);
    } catch (e) {
      console.error('No se ha podido leer la copia del dispositivo', e);
      return;
    }
    const servidor = new Map(lista.map((l) => [clave(l.coleccion, l.id), marcaHora(l.actualizado)]));
    const faltan = [...servidor].filter(([k, v]) => !this.esLocal(k) && (!locales.has(k) || (this.versiones.has(k) && this.versiones.get(k) !== v)));
    const filas = await this.descargarClaves(faltan.map(([k]) => k));
    this.aplicarCambios(filas, []);
    for (const k of locales) {
      if (servidor.has(k) || this.esLocal(k) || k === CLAVE_AJUSTES) continue;
      this.aplicar(k, undefined);
      this.guardarEnDispositivo(k, undefined);
      this.versiones.delete(k);
    }
    // Lo que coincide se da por visto: la próxima comprobación no lo vuelve a bajar.
    for (const [k, v] of servidor) if (!this.versiones.has(k) && !this.esLocal(k)) this.versiones.set(k, v);
    this.meta = { ...this.meta, revisado: new Date().toISOString() };
  }

  private async comprobarSesion() {
    // Sin sesión válida Supabase respondería vacío (como si no hubiera nada).
    const { data: sesion, error } = await conLimite(this.db.auth.getSession());
    if (error) throw error;
    if (!sesion.session) throw new Error('Sin sesión: no se puede descargar');
  }

  /** Con la sesión caducada, intenta renovarla (el siguiente reintento ya irá con ella). */
  private async renovarSesion() {
    try {
      await conLimite(this.db.auth.refreshSession());
    } catch (e) {
      console.warn('No se ha podido renovar la sesión', e);
    }
  }

  /** Todas las filas de una consulta, en páginas. */
  private async paginas<T>(consulta: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
    const res: T[] = [];
    for (let desde = 0; ; desde += PAGINA) {
      const { data, error } = await conLimite(consulta(desde, desde + PAGINA - 1));
      if (error) throw error;
      res.push(...(data as T[]));
      if ((data as T[]).length < PAGINA) return res;
    }
  }

  private async descargarTodo(): Promise<Fila[]> {
    await this.comprobarSesion();
    return this.paginas<Fila>((a, b) =>
      this.db
        .from(TABLA)
        .select(COMPLETO)
        .eq('espacio', this.espacio)
        .order('coleccion')
        .order('id')
        .range(a, b),
    );
  }

  /** Descarga entero solo lo de estas claves. */
  private async descargarClaves(claves: string[]): Promise<Fila[]> {
    const porColeccion = new Map<string, string[]>();
    for (const k of claves) {
      const [c, id] = partes(k);
      porColeccion.set(c, [...(porColeccion.get(c) ?? []), id]);
    }
    const res: Fila[] = [];
    for (const [c, ids] of porColeccion) {
      for (let i = 0; i < ids.length; i += MAX_BORRAR) {
        const trozo = ids.slice(i, i + MAX_BORRAR);
        res.push(
          ...(await this.paginas<Fila>((a, b) =>
            this.db.from(TABLA).select(COMPLETO).eq('espacio', this.espacio).eq('coleccion', c).in('id', trozo).order('id').range(a, b),
          )),
        );
      }
    }
    return res;
  }

  /**
   * Lo cambiado y borrado desde la última vez, o null si la base de datos aún
   * no lo permite. Primero solo la clave y la hora de lo cambiado; después,
   * entero solo lo que esta app no tiene ya (al comprobar cada minuto no se
   * vuelve a bajar lo mismo).
   */
  private async descargarCambios(): Promise<{ filas: Fila[]; borrados: Borrado[]; ultimo: string | null } | null> {
    await this.comprobarSesion();
    const desde = new Date(Date.parse(this.meta.ultimo!) - MARGEN_MS).toISOString();
    let borrados: Borrado[];
    try {
      borrados = await this.paginas<Borrado>((a, b) =>
        this.db
          .from(BORRADOS)
          .select('coleccion, id, cuando')
          .eq('espacio', this.espacio)
          .gte('cuando', desde)
          .order('coleccion')
          .order('id')
          .range(a, b),
      );
    } catch (e) {
      if (!faltaTabla(e as { code?: string })) throw e;
      this.incremental = false;
      return null;
    }
    const cambiadas = await this.paginas<Ligera>((a, b) =>
      this.db
        .from(TABLA)
        .select(LIGERO)
        .eq('espacio', this.espacio)
        .gte('actualizado', desde)
        .order('coleccion')
        .order('id')
        .range(a, b),
    );
    let ultimo: string | null = null;
    for (const l of cambiadas) ultimo = masReciente(ultimo, l.actualizado);
    const nuevas = cambiadas.filter((l) => {
      const k = clave(l.coleccion, l.id);
      return !this.esLocal(k) && this.versiones.get(k) !== marcaHora(l.actualizado);
    });
    const filas = await this.descargarClaves(nuevas.map((l) => clave(l.coleccion, l.id)));
    return { filas, borrados, ultimo };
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
        const guardados = await this.enviarGuardados(lote);
        const borrados = new Map<string, string[]>();
        for (const [k, s] of lote) {
          if (s.op !== 'borrar') continue;
          const [c, id] = partes(k);
          borrados.set(c, [...(borrados.get(c) ?? []), id]);
        }
        for (const [c, ids] of borrados) {
          for (let i = 0; i < ids.length; i += MAX_BORRAR) {
            const { error } = await conLimite(
              this.db
                .from(TABLA)
                .delete()
                .eq('espacio', this.espacio)
                .eq('coleccion', c)
                .in('id', ids.slice(i, i + MAX_BORRAR)),
            );
            if (error) throw error;
          }
        }
        // Confirmados: los que no han vuelto a cambiar mientras se enviaban.
        let otrosCambios = false;
        for (const [k, s] of lote) {
          if (this.salida.get(k) !== s) continue;
          this.salida.delete(k);
          this.salidaSucia.add(k);
          this.programarGuardado();
          if (s.op === 'borrar') this.versiones.delete(k);
          const g = guardados.get(k);
          if (!g) continue;
          this.apuntarVersion(k, g.actualizado);
          // Lo que queda en Supabase tras juntarlo: con lo que otra persona cambió en otros campos.
          if (!mismoContenido(g.datos, this.leer(k))) {
            this.aplicar(k, g.datos);
            this.guardarEnDispositivo(k, g.datos);
            otrosCambios = true;
          }
        }
        if (otrosCambios) this.avisar();
        this.reintento = 0;
        clearTimeout(this.relojReintento);
        this.falloEnvio = null;
        this.marcarEnLinea(true);
      } catch (e) {
        const tipo = tipoDeError(e);
        console.warn(tipo === 'red' ? 'Sin conexión con Supabase; se reintentará' : 'Supabase no acepta los cambios; se reintentará', e);
        if (tipo === 'red') this.marcarEnLinea(false);
        else {
          // Hay red, pero no se guarda: que se vea (no basta con que las descargas funcionen).
          this.falloEnvio = fallo(tipo, e);
          if (tipo === 'sesion') await this.renovarSesion();
        }
        this.programarReintento();
      } finally {
        this.avisarConexion();
      }
    })().finally(() => {
      this.enviando = null;
    });
    return this.enviando;
  }

  /**
   * Envía lo que hay que guardar. Con la función de Supabase para juntar
   * cambios, de lo que ya existe solo van los campos cambiados aquí y se
   * devuelve cómo queda cada registro; sin ella, el registro entero.
   */
  private async enviarGuardados(lote: [string, Salida][]): Promise<Map<string, { datos: unknown; actualizado: string }>> {
    const res = new Map<string, { datos: unknown; actualizado: string }>();
    const guardar = lote.filter((e): e is [string, Extract<Salida, { op: 'guardar' }>] => e[1].op === 'guardar');
    for (let i = 0; i < guardar.length; i += MAX_LOTE) {
      const trozo = guardar.slice(i, i + MAX_LOTE);
      if (this.fusion) {
        const filas = trozo.map(([k, s]) => {
          const f: Record<string, unknown> = this.fila(k, s.datos);
          if (s.campos && esObjeto(s.datos)) {
            const datos = s.datos;
            f.cambios = Object.fromEntries(s.campos.map((c) => [c, datos[c] ?? null]));
          }
          return f;
        });
        const { data, error } = await conLimite(this.db.rpc(FUNCION_GUARDAR, { filas }));
        if (!error) {
          for (const r of (data ?? []) as { coleccion: string; id: string; datos: unknown; actualizado: string }[])
            res.set(clave(r.coleccion, r.id), { datos: r.datos, actualizado: r.actualizado });
          continue;
        }
        if (!faltaFuncion(error as { code?: string })) throw error;
        this.fusion = false; // base de datos sin actualizar: como antes
      }
      const { error } = await conLimite(this.db.from(TABLA).upsert(trozo.map(([k, s]) => this.fila(k, s.datos))));
      if (error) throw error;
    }
    return res;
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
    // Lo de meses antiguos sin abrir no se queda en memoria (sí en el dispositivo).
    if (datos === undefined || !this.enMemoria(c, datos)) mapa.delete(id);
    else mapa.set(id, datos);
    return true;
  }

  private enMemoria(coleccion: string, datos: unknown) {
    const m = mesDeDoc(coleccion, datos);
    return m === '' || m >= this.desde || this.historicos.has(m);
  }

  /**
   * Cambio hecho en esta app: a memoria, al dispositivo y a la salida. Se
   * apunta qué campos han cambiado para enviar solo esos (salvo con `entero`:
   * importar una copia, borrar todo).
   */
  private cambiar(k: string, datos: unknown, esperar: boolean, entero = false) {
    const antes = this.leer(k);
    const previa = this.salida.get(k);
    let campos: string[] | undefined;
    const sePuedeJuntar =
      !entero && esObjeto(antes) && esObjeto(datos) && (!previa || (previa.op === 'guardar' && !!previa.campos));
    if (sePuedeJuntar) {
      const ya = previa?.op === 'guardar' ? (previa.campos ?? []) : [];
      campos = [...new Set([...ya, ...camposCambiados(antes, datos)])];
    }
    this.aplicar(k, datos);
    this.salida.set(k, datos === undefined ? { op: 'borrar' } : { op: 'guardar', datos, campos });
    this.salidaSucia.add(k);
    this.guardarEnDispositivo(k, datos);
    this.programarEnvio(esperar ? ESPERA_MS : 0);
    if (this.salida.size === 1) this.avisarConexion();
  }

  private guardarEnDispositivo(k: string, datos: unknown) {
    this.docsSucios.set(k, datos);
    this.programarGuardado();
  }

  private programarGuardado() {
    clearTimeout(this.relojLocal);
    this.relojLocal = setTimeout(() => this.guardarLocal(), ESPERA_LOCAL_MS);
  }

  /**
   * Escribe en el dispositivo lo que falta. Las escrituras van en fila, así
   * que al terminar está guardado todo lo anterior. Devuelve si todo se ha
   * podido guardar.
   */
  private guardarLocal(): Promise<boolean> {
    clearTimeout(this.relojLocal);
    const docs = [...this.docsSucios];
    const salida = [...this.salidaSucia].map((k): [string, Salida | undefined] => [k, this.salida.get(k)]);
    this.docsSucios.clear();
    this.salidaSucia.clear();
    return docs.length || salida.length ? this.enFila(() => this.copia.escribir(docs, salida)) : this.escrituraLocal;
  }

  /** Pone una escritura en el dispositivo a la cola de las anteriores. */
  private enFila(tarea: () => Promise<unknown>): Promise<boolean> {
    this.escrituraLocal = this.escrituraLocal.then((bien) =>
      tarea().then(
        () => bien,
        (e) => {
          console.error('No se ha podido guardar en el dispositivo', e);
          return false;
        },
      ),
    );
    return this.escrituraLocal;
  }

  /** Guarda y envía lo pendiente ya (al ocultar o cerrar la app). */
  private vaciar() {
    void this.guardarLocal();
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

  /** ¿Está en memoria? Lo reciente siempre; los meses antiguos, una vez pedidos. */
  mesCargado(mes: Mes): boolean {
    return mes >= this.desde || this.historicos.has(mes);
  }

  /** Carga un mes antiguo desde la copia del dispositivo y avisa. */
  cargarMes(mes: Mes): Promise<void> {
    if (this.mesCargado(mes)) return Promise.resolve();
    let carga = this.cargas.get(mes);
    if (!carga) {
      carga = (async () => {
        await this.listo;
        await this.guardarLocal();
        let docs: [string, unknown][] = [];
        try {
          docs = await this.copia.leerMes(mes);
        } catch (e) {
          console.error('No se ha podido leer el mes del dispositivo', e);
        }
        this.historicos.add(mes);
        for (const [k, v] of docs) if (!this.salida.has(k)) this.aplicar(k, v);
        for (const [k, s] of this.salida) if (s.op === 'guardar') this.aplicar(k, s.datos);
        this.avisar();
      })().finally(() => this.cargas.delete(mes));
      this.cargas.set(mes, carga);
    }
    return carga;
  }

  /** Todo, también los meses antiguos (copia de seguridad, exportar, borrar un cliente). */
  async cargarCompleto(): Promise<DatosApp> {
    await this.listo;
    const todo = new Map(await this.todosLosDocs());
    const porColeccion = Object.fromEntries([...COLECCIONES].map((c) => [c, [] as unknown[]])) as Record<NombreColeccion, unknown[]>;
    for (const [k, v] of todo) {
      const [c] = partes(k);
      porColeccion[c as NombreColeccion]?.push(v);
    }
    return normalizarDatos({ ...porColeccion, ajustes: this.ajustes });
  }

  /** Copia del dispositivo con lo que hay en memoria y en la salida por encima. */
  private async todosLosDocs(): Promise<[string, unknown][]> {
    await this.guardarLocal();
    let todo = new Map<string, unknown>();
    try {
      todo = new Map(await this.copia.leerTodo());
    } catch (e) {
      console.error('No se ha podido leer la copia del dispositivo', e);
    }
    for (const k of this.claves()) todo.set(k, this.leer(k));
    for (const [k, s] of this.salida) {
      if (s.op === 'guardar') todo.set(k, s.datos);
      else todo.delete(k);
    }
    todo.delete(CLAVE_AJUSTES);
    return [...todo];
  }

  async reemplazarTodo(datos: DatosApp) {
    await this.listo;
    const nuevos = new Set(COLECCIONES.flatMap((c) => datos[c].map((x) => clave(c, x.id))));
    for (const [k] of await this.todosLosDocs()) if (!nuevos.has(k)) this.cambiar(k, undefined, false);
    for (const c of COLECCIONES) for (const it of datos[c]) this.cambiar(clave(c, it.id), it, false, true);
    this.cambiar(CLAVE_AJUSTES, datos.ajustes, false, true);
    await this.enviarSalida();
  }

  suscribir(alCambiar: () => void) {
    this.oyentes.add(alCambiar);
    return () => this.oyentes.delete(alCambiar);
  }
}
