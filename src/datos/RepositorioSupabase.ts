import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { Ajustes, DatosApp, Id } from '../modelo/tipos';
import type { Coleccion, Repositorio } from './Repositorio';
import { normalizarDatos } from './migraciones';
import { datosIniciales } from './semilla';
import { nuevoId } from '../logica/util';

type NombreColeccion = 'planes' | 'clientes' | 'meses' | 'piezas' | 'eventos';
const COLECCIONES: NombreColeccion[] = ['planes', 'clientes', 'meses', 'piezas', 'eventos'];
/** Los ajustes van en la misma tabla, como colección «config». */
const CONFIG = 'config';
const AJUSTES = 'ajustes';

const TABLA = 'documentos';
/** Espera antes de enviar una edición, para no escribir en cada tecla. */
const ESPERA_MS = 500;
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

/**
 * Repositorio en Supabase (Postgres), compartido en tiempo real.
 *
 * Todo vive en la tabla `documentos` (espacio, coleccion, id, datos jsonb);
 * ver supabase/esquema.sql. Quién puede leer y escribir lo decide la
 * política de seguridad con la tabla `acceso`.
 *
 * Mantiene una copia en memoria: se descarga todo al entrar y después solo
 * llegan los cambios (Realtime). Las ediciones de un mismo registro se
 * agrupan (ESPERA_MS). Cada pestaña firma sus cambios en `origen` para
 * ignorar su propio eco, y mientras hay una edición propia pendiente se
 * ignoran los cambios remotos de ese registro para que el texto no "salte"
 * mientras se escribe.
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
  private ajustesExisten = false;
  private readonly origen = nuevoId();
  private pendientes = new Map<string, ReturnType<typeof setTimeout>>();
  private escrituras = new Map<string, () => Promise<void>>();
  private oyentes = new Set<() => void>();
  private cancelaciones: (() => void)[] = [];
  private canal: RealtimeChannel;
  private listo: Promise<void>;
  private sembrado = false;

  constructor(
    private db: SupabaseClient,
    private espacio: string,
  ) {
    this.planes = this.coleccion('planes');
    this.clientes = this.coleccion('clientes');
    this.meses = this.coleccion('meses');
    this.piezas = this.coleccion('piezas');
    this.eventos = this.coleccion('eventos');

    // Primero se escucha y luego se descarga, para no perder cambios que
    // lleguen mientras tanto. Los que llegan durante la descarga mandan.
    const tocadosAlCargar = new Set<string>();
    let cargando = true;
    this.canal = db
      .channel(`documentos-${espacio}-${this.origen}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: TABLA }, (cambio) => {
        const borrado = cambio.eventType === 'DELETE';
        const fila = (borrado ? cambio.old : cambio.new) as Partial<Fila>;
        if (!fila.coleccion || !fila.id || fila.espacio !== espacio) return;
        if (!borrado && fila.origen === this.origen) return; // eco propio
        const clave = `${fila.coleccion}/${fila.id}`;
        if (this.pendientes.has(clave)) return;
        if (cargando) tocadosAlCargar.add(clave);
        if (this.aplicar(fila.coleccion, fila.id, borrado ? undefined : fila.datos) && !cargando) this.avisar();
      })
      .subscribe((estado, error) => {
        if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT') console.error('Tiempo real sin conexión', error);
        // Al recuperar la conexión se vuelve a descargar por si se perdió algo.
        if (estado === 'SUBSCRIBED' && !cargando) this.recargar();
      });
    this.cancelaciones.push(() => void db.removeChannel(this.canal));

    this.listo = this.descargar().then((filas) => {
      for (const f of filas) {
        if (!tocadosAlCargar.has(`${f.coleccion}/${f.id}`)) this.aplicar(f.coleccion, f.id, f.datos);
      }
      cargando = false;
    });

    // Si se cierra o se oculta la pestaña, se envía lo pendiente al momento.
    const vaciar = () => document.visibilityState === 'hidden' && this.enviarPendientes();
    const salir = () => this.enviarPendientes();
    document.addEventListener('visibilitychange', vaciar);
    window.addEventListener('pagehide', salir);
    this.cancelaciones.push(() => {
      document.removeEventListener('visibilitychange', vaciar);
      window.removeEventListener('pagehide', salir);
    });
  }

  /** Corta las conexiones en tiempo real (al cerrar sesión). */
  cerrar() {
    this.enviarPendientes();
    this.cancelaciones.forEach((c) => c());
  }

  private async descargar(): Promise<Fila[]> {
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

  /** Vuelve a descargar todo (tras un corte de conexión). */
  private async recargar() {
    try {
      const filas = await this.descargar();
      const vistos = new Set<string>();
      for (const f of filas) {
        const clave = `${f.coleccion}/${f.id}`;
        vistos.add(clave);
        if (!this.pendientes.has(clave)) this.aplicar(f.coleccion, f.id, f.datos);
      }
      for (const c of COLECCIONES) {
        for (const id of [...this.cache[c].keys()]) {
          if (!vistos.has(`${c}/${id}`) && !this.pendientes.has(`${c}/${id}`)) this.cache[c].delete(id);
        }
      }
      this.avisar();
    } catch (e) {
      console.error('No se han podido recargar los datos', e);
    }
  }

  /** Aplica un cambio a la copia en memoria. Devuelve si era de esta app. */
  private aplicar(coleccion: string, id: string, datos: unknown): boolean {
    if (coleccion === CONFIG) {
      if (id !== AJUSTES) return false;
      this.ajustesExisten = datos !== undefined;
      this.ajustes = datos ?? null;
      return true;
    }
    const mapa = this.cache[coleccion as NombreColeccion];
    if (!mapa) return false;
    if (datos === undefined) mapa.delete(id);
    else mapa.set(id, datos);
    return true;
  }

  private avisar() {
    this.oyentes.forEach((f) => f());
  }

  private fila(coleccion: string, id: string, datos: unknown) {
    return { espacio: this.espacio, coleccion, id, datos, origen: this.origen, actualizado: new Date().toISOString() };
  }

  private async escribir(filas: ReturnType<RepositorioSupabase['fila']>[]) {
    for (let i = 0; i < filas.length; i += MAX_LOTE) {
      const { error } = await this.db.from(TABLA).upsert(filas.slice(i, i + MAX_LOTE));
      if (error) throw error;
    }
  }

  private async borrar(coleccion: string, ids: Id[]) {
    for (let i = 0; i < ids.length; i += MAX_BORRAR) {
      const { error } = await this.db
        .from(TABLA)
        .delete()
        .eq('espacio', this.espacio)
        .eq('coleccion', coleccion)
        .in('id', ids.slice(i, i + MAX_BORRAR));
      if (error) throw error;
    }
  }

  /** Programa una escritura agrupando ediciones seguidas del mismo registro. */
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
    escritura?.().catch((e) => console.error('Error al guardar en Supabase', e));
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
    return {
      listar: async () => {
        await this.listo;
        return [...this.cache[nombre].values()] as T[];
      },
      guardar: async (item) => {
        this.cache[nombre].set(item.id, item);
        this.programar(`${nombre}/${item.id}`, () => this.escribir([this.fila(nombre, item.id, item)]));
      },
      guardarVarios: async (items) => {
        for (const it of items) {
          this.cancelarPendiente(`${nombre}/${it.id}`);
          this.cache[nombre].set(it.id, it);
        }
        await this.escribir(items.map((it) => this.fila(nombre, it.id, it)));
      },
      eliminar: async (id) => {
        this.cancelarPendiente(`${nombre}/${id}`);
        this.cache[nombre].delete(id);
        await this.borrar(nombre, [id]);
      },
      eliminarVarios: async (ids) => {
        for (const id of ids) {
          this.cancelarPendiente(`${nombre}/${id}`);
          this.cache[nombre].delete(id);
        }
        await this.borrar(nombre, ids);
      },
    };
  }

  async obtenerAjustes(): Promise<Ajustes> {
    await this.listo;
    return normalizarDatos({ ajustes: this.ajustes }).ajustes;
  }

  async guardarAjustes(ajustes: Ajustes) {
    this.ajustes = ajustes;
    this.ajustesExisten = true;
    this.programar(`${CONFIG}/${AJUSTES}`, () => this.escribir([this.fila(CONFIG, AJUSTES, ajustes)]));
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
    this.cancelarPendiente(`${CONFIG}/${AJUSTES}`);
    this.ajustes = datos.ajustes;
    this.ajustesExisten = true;
    await this.escribir([this.fila(CONFIG, AJUSTES, datos.ajustes)]);
  }

  suscribir(alCambiar: () => void) {
    this.oyentes.add(alCambiar);
    return () => this.oyentes.delete(alCambiar);
  }
}
