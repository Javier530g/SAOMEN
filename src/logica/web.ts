import type { EstadoProyecto, FechaISO, FechaWeb, Id, PackHoras, RegistroTiempo } from '../modelo/tipos';
import { diaSemana, sumarDias } from './fechas';

/**
 * Cálculos de la parte web: horas de los packs, tiempo de los proyectos y
 * fechas próximas. Sin React, para poder probarlos.
 */

/** «1 h 30 min», «45 min», «2 h». Con signo menos si se ha pasado. */
export function formatoMinutos(minutos: number): string {
  const signo = minutos < 0 ? '−' : '';
  const m = Math.abs(Math.round(minutos));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${signo}${r} min`;
  return `${signo}${h} h${r ? ` ${r} min` : ''}`;
}

/** Horas de un pack o de un presupuesto, en minutos. */
export const minutosDeHoras = (horas: number) => Math.round(horas * 60);

/** Cronómetro: «4:09» o «1:04:09». */
export function formatoCrono(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${seg}` : `${m}:${seg}`;
}

/** Minutos que se apuntan al parar el cronómetro (como mínimo 1). */
export const minutosCrono = (ms: number) => Math.max(1, Math.round(ms / 60000));

export const suma = (tiempos: RegistroTiempo[]) => tiempos.reduce((n, t) => n + t.minutos, 0);

// ---------- Packs de horas ----------

/**
 * - agotado: ya no quedan horas (o se ha pasado);
 * - caducado: quedan horas pero ya no valen;
 * - poco: queda una hora o menos, o menos del 20 %.
 */
export type NivelPack = 'ok' | 'poco' | 'agotado' | 'caducado';

export interface EstadoPack {
  total: number;
  usados: number;
  /** Negativo si se ha pasado. */
  quedan: number;
  nivel: NivelPack;
}

export function estadoPack(pack: PackHoras, tiempos: RegistroTiempo[], hoy: FechaISO): EstadoPack {
  const total = minutosDeHoras(pack.horas);
  const usados = suma(tiempos.filter((t) => t.packId === pack.id));
  const quedan = total - usados;
  const nivel: NivelPack =
    quedan <= 0 ? 'agotado' : pack.caducaEn && pack.caducaEn < hoy ? 'caducado' : quedan <= Math.max(60, total * 0.2) ? 'poco' : 'ok';
  return { total, usados, quedan, nivel };
}

export const packVigente = (e: EstadoPack) => e.nivel === 'ok' || e.nivel === 'poco';

/**
 * Pack del que se descuentan los retoques: el más antiguo que sigue con
 * horas y sin caducar (se gastan por orden de compra).
 */
export function packPorDefecto(clienteId: Id, packs: PackHoras[], tiempos: RegistroTiempo[], hoy: FechaISO): PackHoras | null {
  return (
    packs
      .filter((p) => p.clienteId === clienteId && packVigente(estadoPack(p, tiempos, hoy)))
      .sort((a, b) => a.compradoEn.localeCompare(b.compradoEn) || a.creadoEn.localeCompare(b.creadoEn))[0] ?? null
  );
}

// ---------- Proyectos ----------

/** Proyectos que siguen abiertos (todo menos entregados). */
export const proyectoAbierto = (estado: EstadoProyecto) => estado !== 'entregado';

/** Se está trabajando en él: en curso o en revisión. */
export const proyectoEnMarcha = (estado: EstadoProyecto) => estado === 'en-curso' || estado === 'revision';

// ---------- Fechas ----------

const porFecha = (a: FechaWeb, b: FechaWeb) =>
  a.fecha.localeCompare(b.fecha) || (a.hora ?? '99').localeCompare(b.hora ?? '99') || a.titulo.localeCompare(b.titulo);

export const ordenarFechas = (fechas: FechaWeb[]) => fechas.slice().sort(porFecha);

/** Lunes de la semana de esa fecha. */
export const inicioSemana = (f: FechaISO) => sumarDias(f, -diaSemana(f));

export interface AgendaWeb {
  /** Sin hacer y con el día ya pasado. */
  retrasado: FechaWeb[];
  /** Las de hoy, hechas o no. */
  hoy: FechaWeb[];
  /** Lo que queda de esta semana, sin hacer. */
  semana: FechaWeb[];
  /** Las dos semanas siguientes, sin hacer. */
  proximas: FechaWeb[];
}

export function agendaWeb(fechas: FechaWeb[], hoy: FechaISO): AgendaWeb {
  const domingo = sumarDias(inicioSemana(hoy), 6);
  const limite = sumarDias(domingo, 14);
  const a: AgendaWeb = { retrasado: [], hoy: [], semana: [], proximas: [] };
  for (const f of ordenarFechas(fechas)) {
    if (f.fecha === hoy) a.hoy.push(f);
    else if (f.hecho) continue;
    else if (f.fecha < hoy) a.retrasado.push(f);
    else if (f.fecha <= domingo) a.semana.push(f);
    else if (f.fecha <= limite) a.proximas.push(f);
  }
  return a;
}

/** La siguiente fecha sin hacer de un proyecto (también si ya se pasó). */
export function proximaFecha(proyectoId: Id, fechas: FechaWeb[]): FechaWeb | null {
  return ordenarFechas(fechas.filter((f) => f.proyectoId === proyectoId && !f.hecho))[0] ?? null;
}

/** La entrega de un proyecto: la primera sin hacer o, si ya están todas, la última. */
export function entregaDe(proyectoId: Id, fechas: FechaWeb[]): FechaWeb | null {
  const entregas = ordenarFechas(fechas.filter((f) => f.proyectoId === proyectoId && f.tipo === 'entrega'));
  return entregas.find((f) => !f.hecho) ?? entregas[entregas.length - 1] ?? null;
}
