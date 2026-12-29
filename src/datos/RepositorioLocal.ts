import type { Ajustes, DatosApp, Id } from '../modelo/tipos';
import { VERSION_ESQUEMA } from '../modelo/tipos';
import { COLECCIONES, type Coleccion, type NombreColeccion, type Repositorio } from './Repositorio';
import { datosIniciales } from './semilla';
import { normalizarDatos } from './migraciones';

const PREFIJO = 'saomen:';
const CLAVE_VERSION = `${PREFIJO}version`;

/** Almacén mínimo, para poder usar un sustituto en memoria en los tests. */
export interface Almacen {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
}

export function almacenEnMemoria(): Almacen {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}

class ColeccionLocal<T extends { id: Id }> implements Coleccion<T> {
  constructor(
    private almacen: Almacen,
    private clave: string,
  ) {}

  leer(): T[] {
    const crudo = this.almacen.getItem(this.clave);
    if (!crudo) return [];
    try {
      const v = JSON.parse(crudo);
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }

  escribir(items: T[]) {
    this.almacen.setItem(this.clave, JSON.stringify(items));
  }

  async listar() {
    return this.leer();
  }

  async guardar(item: T) {
    await this.guardarVarios([item]);
  }

  async guardarVarios(items: T[]) {
    const porId = new Map(this.leer().map((x) => [x.id, x]));
    for (const it of items) porId.set(it.id, it);
    this.escribir([...porId.values()]);
  }

  async eliminar(id: Id) {
    await this.eliminarVarios([id]);
  }

  async eliminarVarios(ids: Id[]) {
    const fuera = new Set(ids);
    this.escribir(this.leer().filter((x) => !fuera.has(x.id)));
  }
}

/**
 * Implementación con localStorage. Cada colección se guarda en su propia
 * clave ("saomen:piezas", …). Los datos solo existen en este navegador:
 * por eso hay copia de seguridad en JSON.
 */
export class RepositorioLocal implements Repositorio {
  planes;
  clientes;
  meses;
  piezas;
  eventos;
  notas;
  clientesWeb;
  proyectos;
  fechasWeb;
  packs;
  tiempos;
  cobros;
  extras;
  traspasosIva;
  condicionesCobro;

  constructor(private almacen: Almacen = window.localStorage) {
    this.planes = new ColeccionLocal<DatosApp['planes'][number]>(almacen, `${PREFIJO}planes`);
    this.clientes = new ColeccionLocal<DatosApp['clientes'][number]>(almacen, `${PREFIJO}clientes`);
    this.meses = new ColeccionLocal<DatosApp['meses'][number]>(almacen, `${PREFIJO}meses`);
    this.piezas = new ColeccionLocal<DatosApp['piezas'][number]>(almacen, `${PREFIJO}piezas`);
    this.eventos = new ColeccionLocal<DatosApp['eventos'][number]>(almacen, `${PREFIJO}eventos`);
    this.notas = new ColeccionLocal<DatosApp['notas'][number]>(almacen, `${PREFIJO}notas`);
    this.clientesWeb = new ColeccionLocal<DatosApp['clientesWeb'][number]>(almacen, `${PREFIJO}clientesWeb`);
    this.proyectos = new ColeccionLocal<DatosApp['proyectos'][number]>(almacen, `${PREFIJO}proyectos`);
    this.fechasWeb = new ColeccionLocal<DatosApp['fechasWeb'][number]>(almacen, `${PREFIJO}fechasWeb`);
    this.packs = new ColeccionLocal<DatosApp['packs'][number]>(almacen, `${PREFIJO}packs`);
    this.tiempos = new ColeccionLocal<DatosApp['tiempos'][number]>(almacen, `${PREFIJO}tiempos`);
    this.cobros = new ColeccionLocal<DatosApp['cobros'][number]>(almacen, `${PREFIJO}cobros`);
    this.extras = new ColeccionLocal<DatosApp['extras'][number]>(almacen, `${PREFIJO}extras`);
    this.traspasosIva = new ColeccionLocal<DatosApp['traspasosIva'][number]>(almacen, `${PREFIJO}traspasosIva`);
    this.condicionesCobro = new ColeccionLocal<DatosApp['condicionesCobro'][number]>(almacen, `${PREFIJO}condicionesCobro`);
    this.inicializarSiHaceFalta();
  }

  /** La primera vez se cargan los planes y ajustes de ejemplo. */
  private inicializarSiHaceFalta() {
    if (this.almacen.getItem(CLAVE_VERSION) !== null) return;
    this.escribirTodo(datosIniciales());
  }

  private escribirTodo(datos: DatosApp) {
    for (const c of COLECCIONES) this.almacen.setItem(`${PREFIJO}${c}`, JSON.stringify(datos[c] satisfies DatosApp[NombreColeccion]));
    this.almacen.setItem(`${PREFIJO}ajustes`, JSON.stringify(datos.ajustes));
    this.almacen.setItem(CLAVE_VERSION, String(VERSION_ESQUEMA));
  }

  async obtenerAjustes(): Promise<Ajustes> {
    const crudo = this.almacen.getItem(`${PREFIJO}ajustes`);
    const ajustes = crudo ? safeParse(crudo) : null;
    return normalizarDatos({ ajustes }).ajustes;
  }

  async guardarAjustes(ajustes: Ajustes) {
    this.almacen.setItem(`${PREFIJO}ajustes`, JSON.stringify(ajustes));
  }

  async cargarTodo(): Promise<DatosApp> {
    const datos: Partial<Record<keyof DatosApp, unknown>> = { ajustes: await this.obtenerAjustes() };
    for (const c of COLECCIONES) datos[c] = await this[c].listar();
    return normalizarDatos(datos);
  }

  async reemplazarTodo(datos: DatosApp) {
    this.escribirTodo(datos);
  }

  suscribir(alCambiar: () => void) {
    if (typeof window === 'undefined') return () => {};
    const manejador = (e: StorageEvent) => {
      if (e.key?.startsWith(PREFIJO)) alCambiar();
    };
    window.addEventListener('storage', manejador);
    return () => window.removeEventListener('storage', manejador);
  }
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
