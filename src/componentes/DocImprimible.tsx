import type { Cliente, Mes, Pieza } from '../modelo/tipos';

/** Versión del mes para imprimir o guardar en PDF (se completa en la fase de exportación). */
export function DocImprimible(_: { cliente: Cliente; mes: Mes; piezas: Pieza[] }) {
  return null;
}
