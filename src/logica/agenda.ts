import type { Ajustes, Evento, FechaISO, Id, Mes, Pieza } from '../modelo/tipos';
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
    return { ...g, grabacion };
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
