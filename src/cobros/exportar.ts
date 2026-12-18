import { celdaCsv } from '../exportar/csv';
import { mesActual } from '../logica/fechas';
import { baseDe, cobradoDe, ivaDentro, pendienteDe, textoDeCentimos, todosLosPlazos, ultimoPago } from '../logica/cobros';
import type { DatosCobros } from './EstadoCobros';
import { ETIQUETA_METODO, textoPlazo } from './comunes';

const SEP = ';';

/**
 * Todos los plazos (las cuotas, hasta este mes) en un CSV para Excel o la
 * gestoría: de quién, qué, cuándo vence, cuánto (sin IVA, el IVA y el total),
 * lo cobrado y si hay factura.
 */
export function csvCobros(c: DatosCobros): string {
  const filas = [['Cliente', 'Concepto', 'Plazo', 'Vence', 'Base sin IVA (€)', 'IVA (%)', 'IVA (€)', 'Total (€)', 'Cobrado (€)', 'Falta (€)', 'Último pago', 'Cómo', 'Factura'].map(celdaCsv).join(SEP)];
  const euros = (n: number) => (n ? textoDeCentimos(n) : '0');
  for (const i of todosLosPlazos(c.vivos, mesActual())) {
    const u = ultimoPago(i.plazo);
    filas.push(
      [
        c.clienteDe(i.cobro)?.nombre ?? 'Cliente borrado',
        c.concepto(i.cobro),
        textoPlazo(i),
        i.plazo.fecha,
        euros(baseDe(i.plazo.importe, i.plazo.iva)),
        i.plazo.iva,
        euros(ivaDentro(i.plazo.importe, i.plazo.iva)),
        euros(i.plazo.importe),
        euros(cobradoDe(i.plazo)),
        euros(pendienteDe(i.plazo)),
        u?.fecha ?? '',
        u?.metodo ? ETIQUETA_METODO[u.metodo] : '',
        i.plazo.facturado,
      ]
        .map(celdaCsv)
        .join(SEP),
    );
  }
  return filas.join('\r\n') + '\r\n';
}
