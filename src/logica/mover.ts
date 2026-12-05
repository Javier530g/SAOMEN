import type { FechaISO, Pieza, TipoPieza } from '../modelo/tipos';
import { hoyISO, sumarDias, sumarMeses } from './fechas';
import { ordenarPiezas } from './piezas';

/**
 * Mover subidas cuando el cliente pide algo que no estaba en la
 * planificación: a otro día, correr las siguientes un hueco o pasarla al mes
 * que viene.
 *
 * El feed (reels, carruseles y publicaciones) y las historias se planifican
 * por separado: un día puede tener una publicación y una historia sin que
 * choquen.
 */
export const mismoHueco = (a: TipoPieza, b: TipoPieza) => (a === 'historia') === (b === 'historia');

/** Otra pieza sin subir del mismo cliente, día y hueco (la que «estorba»). */
export function choqueCon(p: Pieza, piezas: Pieza[]): Pieza | undefined {
  if (!p.fecha) return undefined;
  return ordenarPiezas(
    piezas.filter(
      (q) =>
        q.id !== p.id &&
        q.clienteId === p.clienteId &&
        q.fecha === p.fecha &&
        q.estado !== 'subido' &&
        mismoHueco(q.tipo, p.tipo),
    ),
  )[0];
}

/** Desde qué día sugerir: el siguiente al suyo o, si ya pasó o no tiene, hoy. */
export function inicioSugerencias(p: Pieza, hoy: FechaISO = hoyISO()): FechaISO {
  return p.fecha && p.fecha >= hoy ? sumarDias(p.fecha, 1) : hoy;
}

/** Próximos días en los que el cliente no tiene nada en ese hueco. */
export function diasLibres(p: Pieza, piezas: Pieza[], desde: FechaISO, n = 4, maxDias = 60): FechaISO[] {
  const ocupados = new Set(
    piezas
      .filter((q) => q.id !== p.id && q.clienteId === p.clienteId && q.fecha && mismoHueco(q.tipo, p.tipo))
      .map((q) => q.fecha),
  );
  const libres: FechaISO[] = [];
  for (let i = 0; i < maxDias && libres.length < n; i++) {
    const f = sumarDias(desde, i);
    if (!ocupados.has(f)) libres.push(f);
  }
  return libres;
}

/** Pasa la pieza al mes siguiente al suyo, sin día. */
export function alMesSiguiente(p: Pieza): Pieza {
  return { ...p, mes: sumarMeses(p.mes, 1), fecha: null };
}

/**
 * Correr un hueco: la pieza pasa al día (y hora) de la siguiente del mismo
 * cliente y hueco en su mes, esa al de la siguiente… y la última pasa al mes
 * que viene sin día. Lo ya subido no se mueve. Devuelve solo las que cambian.
 */
export function correrHueco(p: Pieza, piezas: Pieza[]): Pieza[] {
  if (!p.fecha) return [];
  const cadena = ordenarPiezas(
    piezas.filter(
      (q) =>
        q.clienteId === p.clienteId &&
        q.mes === p.mes &&
        q.fecha !== null &&
        // Lo subido o programado ya tiene su día fijo.
        q.estado !== 'subido' &&
        q.estado !== 'programado' &&
        mismoHueco(q.tipo, p.tipo),
    ),
  );
  const i = cadena.findIndex((q) => q.id === p.id);
  if (i < 0) return [];
  const desde = cadena.slice(i);
  return desde.map((q, i) => {
    const siguiente = desde[i + 1];
    return siguiente ? { ...q, fecha: siguiente.fecha, hora: siguiente.hora } : alMesSiguiente(q);
  });
}
