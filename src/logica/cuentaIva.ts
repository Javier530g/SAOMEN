import type { Cobro, FechaISO, Id, Plazo, TraspasoIva } from '../modelo/tipos';
import { cobradoDe, ivaDentro } from './cobros';

/**
 * Cuentas separadas: de cada pago que llega, una parte es vuestra y otra es
 * IVA (de Hacienda), que se pasa a su propia cuenta. Lo que falta por pasar
 * es todo el IVA que ha llegado menos lo que ya se ha pasado (los
 * traspasos). Lo pasado cubre primero los pagos más viejos, para poder decir
 * de qué pagos falta pasar el IVA.
 */

/** El IVA de cada pago de un plazo, repartido para que juntos sumen el IVA de todo lo cobrado (sin céntimos sueltos). */
export function ivaDePagos(p: Plazo): number[] {
  if (p.iva <= 0) return p.pagos.map(() => 0);
  let suma = 0;
  let antes = 0;
  return p.pagos.map((x) => {
    suma += x.importe;
    const iva = ivaDentro(suma, p.iva);
    const parte = iva - antes;
    antes = iva;
    return parte;
  });
}

/** Todo el IVA que ha llegado en esos cobros. */
export const ivaCobradoDe = (cobros: Cobro[]) => cobros.reduce((n, c) => n + c.plazos.reduce((m, p) => m + ivaDentro(cobradoDe(p), p.iva), 0), 0);

/** El IVA que llega al pasar de un cobro a otro (al apuntar un pago): para avisar de cuánto hay que pasar. */
export const ivaQueLlega = (antes: Cobro, despues: Cobro) => Math.max(0, ivaCobradoDe([despues]) - ivaCobradoDe([antes]));

/** Un pago con IVA y lo que ya está en la cuenta del IVA de él. */
export interface IvaDePago {
  cobroId: Id;
  plazoId: Id;
  /** Su posición entre los pagos del plazo. */
  n: number;
  fecha: FechaISO;
  /** Lo que llegó (con el IVA). */
  total: number;
  iva: number;
  pasado: number;
}

export const clavePago = (cobroId: Id, plazoId: Id, n: number) => `${cobroId}|${plazoId}|${n}`;

export interface CuentaIva {
  /** Todo el IVA que ha llegado. */
  cobrado: number;
  /** Todo lo que se ha pasado a la cuenta del IVA. */
  pasado: number;
  /** Lo que falta pasar; negativo si se ha pasado de más. */
  porPasar: number;
  /** Los pagos con IVA, del más viejo al más nuevo. */
  pagos: IvaDePago[];
  /** Los pagos con IVA por `clavePago`. */
  porClave: Map<string, IvaDePago>;
}

export function cuentaIva(cobros: Cobro[], traspasos: TraspasoIva[]): CuentaIva {
  const pagos: IvaDePago[] = [];
  for (const c of cobros) {
    for (const p of c.plazos) {
      const ivas = ivaDePagos(p);
      p.pagos.forEach((x, n) => {
        if (ivas[n] > 0) pagos.push({ cobroId: c.id, plazoId: p.id, n, fecha: x.fecha, total: x.importe, iva: ivas[n], pasado: 0 });
      });
    }
  }
  pagos.sort((a, b) => a.fecha.localeCompare(b.fecha) || clavePago(a.cobroId, a.plazoId, a.n).localeCompare(clavePago(b.cobroId, b.plazoId, b.n)));
  const pasado = traspasos.reduce((n, t) => n + t.importe, 0);
  let queda = pasado;
  for (const x of pagos) {
    x.pasado = Math.min(x.iva, Math.max(0, queda));
    queda -= x.pasado;
  }
  const cobrado = pagos.reduce((n, x) => n + x.iva, 0);
  return { cobrado, pasado, porPasar: cobrado - pasado, pagos, porClave: new Map(pagos.map((x) => [clavePago(x.cobroId, x.plazoId, x.n), x])) };
}

/** Los pagos de los que aún falta pasar algo de IVA, del más nuevo al más viejo. */
export const pagosPorPasar = (c: CuentaIva) => c.pagos.filter((x) => x.pasado < x.iva).reverse();
