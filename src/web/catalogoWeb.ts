import type { EstadoProyecto, TipoFechaWeb, TipoProyecto } from '../modelo/tipos';
import type { NombreIcono } from '../componentes/Icono';

/** Textos e iconos de la parte web. */

export const ETIQUETA_TIPO_PROYECTO: Record<TipoProyecto, string> = {
  web: 'Página web',
  ecommerce: 'Tienda online',
  landing: 'Landing',
  otro: 'Otro',
};

export const ICONO_PROYECTO: Record<TipoProyecto, NombreIcono> = {
  web: 'navegador',
  ecommerce: 'tienda',
  landing: 'landing',
  otro: 'otro',
};

export const ETIQUETA_ESTADO_PROYECTO: Record<EstadoProyecto, string> = {
  propuesta: 'Propuesta',
  'en-curso': 'En curso',
  revision: 'En revisión',
  entregado: 'Entregado',
  pausado: 'Pausado',
};

/** Orden en el que se listan: primero en lo que se está trabajando. */
export const ORDEN_ESTADO_PROYECTO: EstadoProyecto[] = ['en-curso', 'revision', 'propuesta', 'pausado', 'entregado'];

export const ETIQUETA_TIPO_FECHA: Record<TipoFechaWeb, string> = {
  entrega: 'Entrega',
  revision: 'Revisión',
  reunion: 'Reunión',
  otro: 'Otro',
};

export const ICONO_FECHA: Record<TipoFechaWeb, NombreIcono> = {
  entrega: 'entrega',
  revision: 'ojo',
  reunion: 'reunion',
  otro: 'calendario',
};

export const EJEMPLO_FECHA: Record<TipoFechaWeb, string> = {
  entrega: 'Entrega de la web',
  revision: 'Revisión del diseño con el cliente',
  reunion: 'Reunión de arranque',
  otro: 'Renovar el dominio',
};
