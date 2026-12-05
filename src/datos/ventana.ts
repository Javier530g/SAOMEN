import type { Mes } from '../modelo/tipos';
import { mesActual, sumarMeses } from '../logica/fechas';

/**
 * Qué se carga al abrir la app (con Supabase). Con los años habrá miles de
 * piezas; no hace falta tenerlas todas en pantalla:
 *
 * - Siempre: planes, clientes, ajustes y todo lo pendiente (piezas sin subir y
 *   tareas sin hacer), aunque sea de hace meses, para que nada se olvide.
 * - Los meses desde hace MESES_ATRAS hasta el futuro.
 * - Los meses anteriores, solo al abrirlos (salen de la copia del dispositivo,
 *   al momento y también sin cobertura).
 */
export const MESES_ATRAS = 3;

export const inicioVentana = (actual: Mes = mesActual()): Mes => sumarMeses(actual, -MESES_ATRAS);

/** Mes al que pertenece un registro, o '' si se carga siempre. */
export function mesDeDoc(coleccion: string, datos: unknown): Mes | '' {
  if (!datos || typeof datos !== 'object') return '';
  const d = datos as Record<string, unknown>;
  const mes = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}/.test(v) ? v.slice(0, 7) : '');
  switch (coleccion) {
    case 'piezas':
      return d.estado === 'subido' ? mes(d.mes) : '';
    case 'eventos':
      return d.hecho === true ? mes(d.fecha) : '';
    case 'meses':
      return mes(d.mes);
    default:
      return '';
  }
}

/** ¿Entra en lo que se carga al abrir? */
export const enVentana = (m: Mes | '', desde: Mes) => m === '' || m >= desde;
