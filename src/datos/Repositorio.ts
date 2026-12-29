import type {
  Ajustes,
  Cliente,
  ClienteWeb,
  Cobro,
  DatosApp,
  Evento,
  Extra,
  TraspasoIva,
  CondicionesCobro,
  FechaWeb,
  Id,
  Mes,
  MesCliente,
  Nota,
  PackHoras,
  Pieza,
  Plan,
  ProyectoWeb,
  RegistroTiempo,
} from '../modelo/tipos';

/** Colecciones de registros (todo menos los ajustes). Las de la parte web, al final. */
export const COLECCIONES = [
  'planes',
  'clientes',
  'meses',
  'piezas',
  'eventos',
  'notas',
  'clientesWeb',
  'proyectos',
  'fechasWeb',
  'packs',
  'tiempos',
  'cobros',
  'extras',
  'traspasosIva',
  'condicionesCobro',
] as const satisfies readonly Exclude<keyof DatosApp, 'ajustes'>[];
export type NombreColeccion = (typeof COLECCIONES)[number];

/**
 * Capa de acceso a datos. La interfaz no depende de localStorage: para pasar
 * a la nube basta con otra clase que la implemente (RepositorioSupabase)
 * y elegirla en estado/Acceso.tsx.
 *
 * Todos los métodos son asíncronos aunque localStorage no lo necesite, para
 * que los componentes no cambien al usar un backend real.
 */
export interface Coleccion<T extends { id: Id }> {
  listar(): Promise<T[]>;
  guardar(item: T): Promise<void>;
  guardarVarios(items: T[]): Promise<void>;
  eliminar(id: Id): Promise<void>;
  eliminarVarios(ids: Id[]): Promise<void>;
}

export interface Repositorio {
  planes: Coleccion<Plan>;
  clientes: Coleccion<Cliente>;
  meses: Coleccion<MesCliente>;
  piezas: Coleccion<Pieza>;
  eventos: Coleccion<Evento>;
  notas: Coleccion<Nota>;
  clientesWeb: Coleccion<ClienteWeb>;
  proyectos: Coleccion<ProyectoWeb>;
  fechasWeb: Coleccion<FechaWeb>;
  packs: Coleccion<PackHoras>;
  tiempos: Coleccion<RegistroTiempo>;
  cobros: Coleccion<Cobro>;
  extras: Coleccion<Extra>;
  traspasosIva: Coleccion<TraspasoIva>;
  condicionesCobro: Coleccion<CondicionesCobro>;
  obtenerAjustes(): Promise<Ajustes>;
  guardarAjustes(ajustes: Ajustes): Promise<void>;
  /**
   * Lo que se usa en pantalla. Con Supabase, solo lo reciente y lo pendiente;
   * los meses antiguos se añaden con cargarMes.
   */
  cargarTodo(): Promise<DatosApp>;
  /** ¿Está cargado ese mes? Sin este método, todo lo está siempre. */
  mesCargado?(mes: Mes): boolean;
  /** Carga un mes antiguo y avisa con `suscribir` al terminar. */
  cargarMes?(mes: Mes): Promise<void>;
  /** Todo, también los meses antiguos (copia de seguridad, exportar). */
  cargarCompleto?(): Promise<DatosApp>;
  /** Reemplaza todos los datos (importar copia de seguridad). */
  reemplazarTodo(datos: DatosApp): Promise<void>;
  /**
   * Avisa cuando los datos cambian desde fuera (otra pestaña con
   * localStorage, otro usuario con Supabase). Devuelve la función para
   * cancelar la suscripción.
   */
  suscribir(alCambiar: () => void): () => void;
}
