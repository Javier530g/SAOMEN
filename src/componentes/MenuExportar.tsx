import type { Evento, Pieza } from '../modelo/tipos';

/** Exportar a .ics y CSV (se completa en la fase de exportación). */
export function MenuExportar(_: { piezas: Pieza[]; eventos: Evento[]; nombre: string; alImprimir?: () => void }) {
  return null;
}
