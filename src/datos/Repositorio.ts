import type { Ajustes, Cliente, DatosApp, Evento, Id, MesCliente, Pieza, Plan } from '../modelo/tipos';

/**
 * Capa de acceso a datos. La interfaz no depende de localStorage: para pasar
 * a Firebase basta con escribir otra clase que la implemente (p. ej.
 * RepositorioFirebase con Firestore) y cambiarla en `datos/index.ts`.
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
  obtenerAjustes(): Promise<Ajustes>;
  guardarAjustes(ajustes: Ajustes): Promise<void>;
  /** Lee todo de una vez (arranque y copia de seguridad). */
  cargarTodo(): Promise<DatosApp>;
  /** Reemplaza todos los datos (importar copia de seguridad). */
  reemplazarTodo(datos: DatosApp): Promise<void>;
  /**
   * Avisa cuando los datos cambian desde fuera (otra pestaña con
   * localStorage, otro usuario con Firebase). Devuelve la función para
   * cancelar la suscripción.
   */
  suscribir(alCambiar: () => void): () => void;
}
