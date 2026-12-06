import type { Ajustes, Cliente, Evento, FechaISO, Id, Mes, Pieza, Plan } from '../modelo/tipos';
import { aISO, diaSemana, diasDelMes, mesDeFecha, partesMes, sumarDias, sumarMeses } from './fechas';
import { estadoAlMenos, ordenarPiezas, seGraba } from './piezas';

/**
 * Agenda de pendientes: reparte piezas y tareas en tramos de tiempo a partir
 * de hoy (retrasado, hoy, mañana, resto de esta semana, semana que viene y
 * resto del mes). Las semanas van de lunes a domingo.
 */
export type Tramo = 'retrasado' | 'hoy' | 'manana' | 'semana' | 'proxima' | 'mes';
export const TRAMOS: Tramo[] = ['retrasado', 'hoy', 'manana', 'semana', 'proxima', 'mes'];

export type ItemAgenda =
  | { clase: 'pieza'; fecha: FechaISO; hora: string | null; hecho: boolean; pieza: Pieza }
  | { clase: 'evento'; fecha: FechaISO; hora: string | null; hecho: boolean; evento: Evento };

export interface Limites {
  hoy: FechaISO;
  manana: FechaISO;
  /** Domingo de esta semana. */
  finSemana: FechaISO;
  /** Domingo de la semana que viene. */
  finProxima: FechaISO;
  /** Último día del mes actual. */
  finMes: FechaISO;
}

export function limites(hoy: FechaISO): Limites {
  const finSemana = sumarDias(hoy, 6 - diaSemana(hoy));
  const mes = mesDeFecha(hoy);
  const [a, m] = partesMes(mes);
  return {
    hoy,
    manana: sumarDias(hoy, 1),
    finSemana,
    finProxima: sumarDias(finSemana, 7),
    finMes: aISO(a, m, diasDelMes(mes)),
  };
}

/** Tramo de una fecha, o null si cae después de este mes y de la semana que viene. */
export function tramoDe(fecha: FechaISO, l: Limites): Tramo | null {
  if (fecha < l.hoy) return 'retrasado';
  if (fecha === l.hoy) return 'hoy';
  if (fecha === l.manana) return 'manana';
  if (fecha <= l.finSemana) return 'semana';
  if (fecha <= l.finProxima) return 'proxima';
  if (fecha <= l.finMes) return 'mes';
  return null;
}

/**
 * Lo pendiente por tramos. Solo entra lo que falta por hacer (piezas sin
 * subir, tareas sin hacer), salvo en «hoy», donde también se ve lo ya hecho
 * para poder tacharlo y desmarcarlo. Lo programado sale hasta su día (para
 * marcarlo subido cuando salga), pero nunca como retrasado.
 */
export function agendaPendiente(piezas: Pieza[], eventos: Evento[], hoy: FechaISO): Record<Tramo, ItemAgenda[]> {
  const l = limites(hoy);
  const agenda = Object.fromEntries(TRAMOS.map((t) => [t, [] as ItemAgenda[]])) as Record<Tramo, ItemAgenda[]>;
  const meter = (it: ItemAgenda) => {
    const tramo = tramoDe(it.fecha, l);
    if (tramo && (!it.hecho || tramo === 'hoy')) agenda[tramo].push(it);
  };
  for (const p of piezas) {
    if (!p.fecha || (p.estado === 'programado' && p.fecha < hoy)) continue;
    meter({ clase: 'pieza', fecha: p.fecha, hora: p.hora, hecho: p.estado === 'subido', pieza: p });
  }
  for (const e of eventos) meter({ clase: 'evento', fecha: e.fecha, hora: e.hora, hecho: e.hecho, evento: e });
  for (const t of TRAMOS) agenda[t].sort(compararItems);
  return agenda;
}

/** Por fecha y hora; a la misma hora, primero las tareas (grabar antes de subir). */
function compararItems(a: ItemAgenda, b: ItemAgenda): number {
  return (
    a.fecha.localeCompare(b.fecha) ||
    Number(a.hecho) - Number(b.hecho) ||
    (a.hora ?? '99').localeCompare(b.hora ?? '99') ||
    (a.clase === b.clase ? 0 : a.clase === 'evento' ? -1 : 1) ||
    (a.clase === 'pieza' && b.clase === 'pieza' ? a.pieza.orden - b.pieza.orden : 0)
  );
}

/** Piezas del mes de `hoy` que aún no tienen día asignado. */
export function sinFechaDelMes(piezas: Pieza[], hoy: FechaISO): Pieza[] {
  const mes = mesDeFecha(hoy);
  return piezas.filter((p) => !p.fecha && p.mes === mes && p.estado !== 'subido');
}

/**
 * ¿Se ve con el filtro de persona? Con «Todo» (yo = null) se ve todo; con una
 * persona, lo suyo y lo que no tiene responsable (para que nada se quede sin
 * hacer). Lo asignado a alguien que ya no está en el equipo cuenta como sin
 * responsable.
 */
export function esDe(responsable: Id | null, yo: Id | null, equipo: Set<Id>): boolean {
  return !yo || !responsable || responsable === yo || !equipo.has(responsable);
}

/** Piezas con guion que faltan por grabar (lo que lista la pestaña Guiones). */
export function porGrabar(piezas: Pieza[], camposActivos: Ajustes['camposActivos'], clienteId?: Id, mes?: Mes): Pieza[] {
  return ordenarPiezas(
    piezas.filter(
      (p) =>
        (!clienteId || p.clienteId === clienteId) &&
        (!mes || p.mes === mes) &&
        camposActivos[p.tipo].includes('guion') &&
        seGraba(p) &&
        !estadoAlMenos(p, 'grabado'),
    ),
  );
}

/** Piezas de un cliente en un mes (para «Por grabar» y «Por editar»). */
export interface GrupoPiezas {
  clienteId: Id;
  /** El mes actual o, en su última semana, también el siguiente. */
  mes: Mes;
  /** Por fecha y las que aún no tienen día al final. */
  piezas: Pieza[];
}

export interface AvisoGrabar extends GrupoPiezas {
  /** Primera grabación ya programada para ese cliente antes de la última subida. */
  grabacion: Evento | null;
  /** Cuántas se suben antes de esa grabación (llega tarde para ellas). */
  antes: number;
}

/** Meses que miran «Por grabar» y «Por editar»: el actual y, en su última semana, también el siguiente. */
export function mesesDeAvisos(hoy: FechaISO): Mes[] {
  const mes = mesDeFecha(hoy);
  return sumarDias(hoy, 7) > limites(hoy).finMes ? [mes, sumarMeses(mes, 1)] : [mes];
}

const finDeMes = (mes: Mes) => {
  const [a, m] = partesMes(mes);
  return aISO(a, m, diasDelMes(mes));
};

const primeraFecha = (g: GrupoPiezas) => g.piezas[0].fecha ?? '9999';

/** Todo lo que cumple `entra` en los meses de los avisos (también lo retrasado y lo que no tiene día), por cliente y mes. */
function agrupar(piezas: Pieza[], hoy: FechaISO, entra: (p: Pieza) => boolean): GrupoPiezas[] {
  const meses = mesesDeAvisos(hoy);
  const grupos = new Map<string, Pieza[]>();
  for (const p of piezas) {
    if (!entra(p) || !meses.includes(p.mes)) continue;
    const clave = `${p.mes}|${p.clienteId}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), p]);
  }
  return [...grupos.values()].map((g) => {
    const lista = ordenarPiezas(g);
    return { clienteId: lista[0].clienteId, mes: lista[0].mes, piezas: lista };
  });
}

/**
 * Todo lo que queda por grabar del mes y, en la última semana, lo del mes
 * siguiente. Solo cuenta lo que se graba: los reels y las historias marcadas
 * «hay que grabarla». Primero este mes y, dentro, lo que no tiene grabación
 * programada y lo más próximo.
 */
export function avisosSinGrabar(piezas: Pieza[], eventos: Evento[], hoy: FechaISO): AvisoGrabar[] {
  const avisos = agrupar(piezas, hoy, (p) => seGraba(p) && p.estado === 'pendiente').map((g): AvisoGrabar => {
    // Sirve una grabación hasta la última subida; si ya pasaron todas o hay
    // piezas sin día, cualquiera de aquí a fin de mes.
    const ultima = g.piezas[g.piezas.length - 1].fecha;
    const limite = ultima && ultima >= hoy ? ultima : finDeMes(g.mes);
    const grabacion =
      eventos
        .filter((e) => e.tipo === 'grabacion' && !e.hecho && e.clienteId === g.clienteId && e.fecha >= hoy && e.fecha <= limite)
        .sort((a, b) => a.fecha.localeCompare(b.fecha))[0] ?? null;
    const antes = grabacion ? g.piezas.filter((p) => p.fecha && p.fecha < grabacion.fecha).length : 0;
    return { ...g, grabacion, antes };
  });
  return avisos.sort(
    (a, b) => a.mes.localeCompare(b.mes) || Number(!!a.grabacion) - Number(!!b.grabacion) || primeraFecha(a).localeCompare(primeraFecha(b)),
  );
}

/**
 * Lo que falta por editar (o diseñar) y ya se puede: lo grabado y lo que no
 * se graba (historias normales, carruseles y publicaciones). Lo que aún está
 * por grabar sale solo en «Por grabar».
 */
export const faltaEditar = (p: Pieza) => !estadoAlMenos(p, 'editado') && (p.estado === 'grabado' || !seGraba(p));

/** Lo que queda por editar del mes y, en la última semana, lo del siguiente. */
export function avisosSinEditar(piezas: Pieza[], hoy: FechaISO): GrupoPiezas[] {
  return agrupar(piezas, hoy, faltaEditar).sort((a, b) => a.mes.localeCompare(b.mes) || primeraFecha(a).localeCompare(primeraFecha(b)));
}

// ---------- Grabaciones ----------

/**
 * Meses cuyo contenido se graba en una grabación: el suyo y, si cae en su
 * última semana o en su mes ya no queda nada por grabar, también el
 * siguiente (el 28 de diciembre se graba lo de enero).
 */
function mesesDeGrabacion(e: Evento, pendientes: Pieza[]): Mes[] {
  const mes = mesDeFecha(e.fecha);
  const meses = mesesDeAvisos(e.fecha);
  if (meses.length === 1 && !pendientes.some((p) => p.mes === mes)) meses.push(sumarMeses(mes, 1));
  return meses;
}

/** Guiones que faltan por grabar para una grabación (su botón «Guiones por grabar»). */
export function guionesDeGrabacion(e: Evento, piezas: Pieza[], camposActivos: Ajustes['camposActivos']): Pieza[] {
  if (e.tipo !== 'grabacion' || !e.clienteId) return [];
  const pendientes = porGrabar(piezas, camposActivos, e.clienteId);
  const meses = mesesDeGrabacion(e, pendientes);
  return pendientes.filter((p) => meses.includes(p.mes));
}

/**
 * Al marcar una grabación como hecha: lo que puede haberse grabado (lo que
 * falta por grabar de ese cliente del mes anterior al siguiente) y lo que se
 * propone marcado: lo de los meses de la grabación y, si hay otra grabación
 * después, solo lo que se sube antes de esa otra.
 */
export function piezasDeGrabacion(e: Evento, piezas: Pieza[], eventos: Evento[]): { piezas: Pieza[]; marcadas: Id[] } {
  if (e.tipo !== 'grabacion' || !e.clienteId) return { piezas: [], marcadas: [] };
  const mes = mesDeFecha(e.fecha);
  const lista = ordenarPiezas(
    piezas.filter(
      (p) =>
        p.clienteId === e.clienteId &&
        seGraba(p) &&
        p.estado === 'pendiente' &&
        p.mes >= sumarMeses(mes, -1) &&
        p.mes <= sumarMeses(mes, 1),
    ),
  );
  const meses = mesesDeGrabacion(e, lista);
  const otra = eventos
    .filter((x) => x.tipo === 'grabacion' && !x.hecho && x.id !== e.id && x.clienteId === e.clienteId && x.fecha > e.fecha)
    .sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
  const marcadas = lista
    .filter((p) => meses.includes(p.mes) && (!otra || (p.fecha !== null && p.fecha < otra.fecha)))
    .map((p) => p.id);
  return { piezas: lista, marcadas };
}

/** Al volver a dejar pendiente una grabación: lo que se marcó grabado al terminarla y sigue así vuelve a «Por grabar». */
export function piezasADesgrabar(e: Evento, piezas: Pieza[]): Pieza[] {
  const ids = new Set(e.grabadas);
  return piezas.filter((p) => ids.has(p.id) && p.estado === 'grabado');
}

// ---------- Otros avisos de Hoy ----------

/** Programadas cuyo día ya pasó: hay que confirmar que se subieron (las más antiguas primero). */
export function porConfirmar(piezas: Pieza[], hoy: FechaISO): Pieza[] {
  return ordenarPiezas(piezas.filter((p) => p.estado === 'programado' && p.fecha !== null && p.fecha < hoy));
}

/** En la última semana del mes: clientes activos con plan que aún no tienen nada el mes siguiente. */
export function sinPlanificar(clientes: Cliente[], planes: Plan[], piezas: Pieza[], hoy: FechaISO): { mes: Mes; clientes: Cliente[] } | null {
  const meses = mesesDeAvisos(hoy);
  if (meses.length < 2) return null;
  const mes = meses[1];
  const conPiezas = new Set(piezas.filter((p) => p.mes === mes).map((p) => p.clienteId));
  const conPlan = new Set(planes.map((p) => p.id));
  const lista = clientes.filter((c) => c.activo && c.planId && conPlan.has(c.planId) && !conPiezas.has(c.id));
  return lista.length ? { mes, clientes: lista } : null;
}
