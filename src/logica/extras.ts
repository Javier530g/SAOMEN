import type { Ajustes, Cobro, Extra, FechaISO, Id, Mes, Pieza, Plan, TipoExtra } from '../modelo/tipos';
import { cobroPuntual, conIva, formatoEuros, nuevoPlazo, pendienteDe } from './cobros';
import { nombreMes } from './fechas';
import { cantidadesDelMes } from './piezas';
import { ahora, nuevoId } from './util';

/**
 * Contenido extra: lo que se le hace de más a un cliente de redes, apuntado
 * para cobrárselo. Los precios van sin IVA; el IVA se pone al cobrarlo.
 */

export const ETIQUETA_EXTRA: Record<TipoExtra, string> = {
  reel: 'Reel',
  carrusel: 'Carrusel',
  post: 'Publicación',
  historia: 'Historia',
  otro: 'Otro',
};

export const ETIQUETA_EXTRA_PLURAL: Record<TipoExtra, string> = {
  reel: 'Reels',
  carrusel: 'Carruseles',
  post: 'Publicaciones',
  historia: 'Historias',
  otro: 'Otros',
};

/**
 * - sin-precio: aún no tiene precio (no se puede cobrar).
 * - por-cobrar: tiene precio y no está en ningún cobro.
 * - en-cobros: ya está en un cobro, pero el cliente aún no lo ha pagado.
 * - cobrado: el cobro en el que está ya está pagado.
 * - regalo: no se cobra.
 */
export type EstadoExtra = 'sin-precio' | 'por-cobrar' | 'en-cobros' | 'cobrado' | 'regalo';

export const ETIQUETA_ESTADO_EXTRA: Record<EstadoExtra, string> = {
  'sin-precio': 'Sin precio',
  'por-cobrar': 'Por cobrar',
  'en-cobros': 'En Cobros',
  cobrado: 'Cobrado',
  regalo: 'No se cobra',
};

/** Lo que vale (sin IVA): precio de cada una × cuántas. */
export const totalExtra = (e: Pick<Extra, 'precio' | 'cantidad'>) => (e.precio ?? 0) * e.cantidad;

/** El cobro en el que está (si sigue existiendo: si se borra, el extra vuelve a estar por cobrar). */
export const cobroDeExtra = (e: Extra, cobros: readonly Cobro[]) => (e.cobroId ? cobros.find((c) => c.id === e.cobroId) ?? null : null);

export function estadoExtra(e: Extra, cobros: readonly Cobro[]): EstadoExtra {
  if (e.regalo) return 'regalo';
  const c = cobroDeExtra(e, cobros);
  if (c) return c.plazos.length > 0 && c.plazos.every((p) => pendienteDe(p) === 0) ? 'cobrado' : 'en-cobros';
  return e.precio !== null && e.precio > 0 ? 'por-cobrar' : 'sin-precio';
}

export interface ResumenExtras {
  /** Sin IVA. */
  porCobrar: number;
  nPorCobrar: number;
  nSinPrecio: number;
  /** Ya en un cobro, aún sin pagar (sin IVA). */
  enCobros: number;
  cobrado: number;
  nRegalos: number;
  n: number;
}

export function resumenExtras(extras: readonly Extra[], cobros: readonly Cobro[]): ResumenExtras {
  const r: ResumenExtras = { porCobrar: 0, nPorCobrar: 0, nSinPrecio: 0, enCobros: 0, cobrado: 0, nRegalos: 0, n: extras.length };
  for (const x of extras) {
    const e = estadoExtra(x, cobros);
    if (e === 'por-cobrar') {
      r.porCobrar += totalExtra(x);
      r.nPorCobrar++;
    } else if (e === 'sin-precio') r.nSinPrecio++;
    else if (e === 'en-cobros') r.enCobros += totalExtra(x);
    else if (e === 'cobrado') r.cobrado += totalExtra(x);
    else r.nRegalos++;
  }
  return r;
}

/** Por meses, del más nuevo al más antiguo; dentro, por orden de alta. */
export function extrasPorMes(extras: readonly Extra[]): { mes: Mes; extras: Extra[] }[] {
  const meses = new Map<Mes, Extra[]>();
  for (const x of [...extras].sort((a, b) => a.creadoEn.localeCompare(b.creadoEn))) {
    const l = meses.get(x.mes);
    if (l) l.push(x);
    else meses.set(x.mes, [x]);
  }
  return [...meses.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([mes, extras]) => ({ mes, extras }));
}

// ---------- Comparación con el plan ----------

export type GrupoPlan = keyof Plan['incluye'];
const GRUPO: Record<TipoExtra, GrupoPlan | null> = { reel: 'publicaciones', carrusel: 'publicaciones', post: 'publicaciones', historia: 'historias', otro: null };
export const grupoDe = (t: TipoExtra) => GRUPO[t];

export interface DeMas {
  grupo: GrupoPlan;
  /** Piezas de ese grupo en el calendario del mes. */
  hechas: number;
  /** Las que incluye el plan ese mes. */
  plan: number;
  deMas: number;
  /** Extras de ese grupo ya apuntados en el mes (unidades). */
  apuntadas: number;
  /** De más y aún sin apuntar. */
  faltan: number;
}

/**
 * ¿Lleva el mes más piezas de las que incluye su plan? Solo lo que se pasa
 * (y aún no está apuntado como extra) cuenta en `faltan`.
 */
export function comparacionPlan(plan: Plan | null | undefined, mes: Mes, piezas: readonly Pieza[], extras: readonly Extra[]): DeMas[] {
  if (!plan) return [];
  const incluye = cantidadesDelMes(plan, mes);
  return (['publicaciones', 'historias'] as const).map((grupo) => {
    const hechas = piezas.filter((p) => p.mes === mes && GRUPO[p.tipo] === grupo).length;
    const enPlan = incluye[grupo];
    const deMas = Math.max(0, hechas - enPlan);
    const apuntadas = extras.filter((x) => x.mes === mes && GRUPO[x.tipo] === grupo).reduce((n, x) => n + x.cantidad, 0);
    return { grupo, hechas, plan: enPlan, deMas, apuntadas, faltan: Math.max(0, deMas - apuntadas) };
  });
}

// ---------- Crear ----------

export function nuevoExtra(d: Pick<Extra, 'clienteId' | 'mes' | 'tipo'> & Partial<Extra>): Extra {
  const t = ahora();
  return {
    id: nuevoId(),
    descripcion: '',
    cantidad: 1,
    precio: null,
    piezaId: null,
    cobroId: null,
    regalo: false,
    creadoEn: t,
    actualizadoEn: t,
    ...d,
  };
}

/** Un extra a partir de una pieza del calendario, con el precio de siempre de su tipo. */
export function extraDePieza(p: Pieza, precios: Ajustes['preciosExtra']): Extra {
  return nuevoExtra({ clienteId: p.clienteId, mes: p.mes, tipo: p.tipo, descripcion: p.titulo.trim(), piezaId: p.id, precio: precios[p.tipo] });
}

// ---------- Cobrar ----------

/** «a», «a y b», «a, b y c». */
function enLista(xs: string[]): string {
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`;
}

/** «Contenido extra de diciembre», «… de noviembre y diciembre», «… de septiembre a diciembre». */
export function conceptoExtras(extras: readonly Extra[]): string {
  const meses = [...new Set(extras.map((x) => x.mes))].sort();
  if (meses.length === 0) return 'Contenido extra';
  const anios = new Set(meses.map((m) => m.slice(0, 4))).size;
  const nombre = (m: Mes) => nombreMes(m, anios > 1);
  if (meses.length > 3) return `Contenido extra de ${nombre(meses[0])} a ${nombre(meses.at(-1)!)}`;
  return `Contenido extra de ${enLista(meses.map(nombre))}`;
}

/** Una línea por extra, para las notas del cobro: «· 2 × Reel — Navidad (diciembre): 120 €». */
export function lineasExtras(extras: readonly Extra[]): string {
  return extras
    .map((x) => {
      const que = `${x.cantidad > 1 ? `${x.cantidad} × ` : ''}${ETIQUETA_EXTRA[x.tipo]}${x.descripcion ? ` — ${x.descripcion}` : ''}`;
      return `· ${que} (${nombreMes(x.mes, false)}): ${formatoEuros(totalExtra(x))}`;
    })
    .join('\n');
}

/**
 * El cobro de unos extras: un solo pago con la suma (sin IVA) más el IVA.
 * Las notas dicen qué incluye, también para verlo fuera de la app.
 */
export function cobroDeExtras(o: { id: Id; clienteId: Id; extras: readonly Extra[]; fecha: FechaISO; iva: number; concepto: string }): Cobro {
  const base = o.extras.reduce((n, x) => n + totalExtra(x), 0);
  const c = cobroPuntual(
    { id: o.id, parte: 'redes', clienteId: o.clienteId, origen: 'manual', refId: null, concepto: o.concepto.trim() || conceptoExtras(o.extras) },
    [nuevoPlazo(nuevoId(), o.fecha, conIva(base, o.iva), false, o.iva)],
  );
  return { ...c, notas: `Contenido extra:\n${lineasExtras(o.extras)}` };
}
