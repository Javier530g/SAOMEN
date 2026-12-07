import type { FechaISO, Mes } from '../modelo/tipos';

/**
 * Utilidades de fechas que trabajan con cadenas "AAAA-MM-DD" y "AAAA-MM".
 * Evitamos objetos Date con zona horaria para no tener desfases de un día.
 */

export const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];
export const DIAS_SEMANA_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

const dos = (n: number) => String(n).padStart(2, '0');

export function aISO(anio: number, mes1: number, dia: number): FechaISO {
  return `${anio}-${dos(mes1)}-${dos(dia)}`;
}

export function hoyISO(): FechaISO {
  const d = new Date();
  return aISO(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function mesActual(): Mes {
  return hoyISO().slice(0, 7);
}

export function partesMes(mes: Mes): [number, number] {
  const [a, m] = mes.split('-').map(Number);
  return [a, m];
}

export function partesFecha(f: FechaISO): [number, number, number] {
  const [a, m, d] = f.split('-').map(Number);
  return [a, m, d];
}

export function mesDeFecha(f: FechaISO): Mes {
  return f.slice(0, 7);
}

export function diasDelMes(mes: Mes): number {
  const [a, m] = partesMes(mes);
  return new Date(a, m, 0).getDate();
}

export function sumarMeses(mes: Mes, n: number): Mes {
  const [a, m] = partesMes(mes);
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${dos((total % 12) + 1)}`;
}

export function sumarDias(f: FechaISO, n: number): FechaISO {
  const [a, m, d] = partesFecha(f);
  const dt = new Date(a, m - 1, d + n);
  return aISO(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
}

/** 0 = lunes … 6 = domingo */
export function diaSemana(f: FechaISO): number {
  const [a, m, d] = partesFecha(f);
  return (new Date(a, m - 1, d).getDay() + 6) % 7;
}

export function nombreMes(mes: Mes, conAnio = true): string {
  const [a, m] = partesMes(mes);
  const n = MESES[m - 1];
  return conAnio ? `${n} de ${a}` : n;
}

export function nombreMesCapital(mes: Mes, conAnio = true): string {
  const s = nombreMes(mes, conAnio);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "Jue 3 dic" */
export function fechaCorta(f: FechaISO): string {
  const [, m, d] = partesFecha(f);
  return `${DIAS_SEMANA_CORTOS[diaSemana(f)]} ${d} ${MESES[m - 1].slice(0, 3)}`;
}

/** "Jueves, 3 de diciembre" */
export function fechaLarga(f: FechaISO): string {
  const [a, m, d] = partesFecha(f);
  return `${DIAS_SEMANA[new Date(a, m - 1, d).getDay()]}, ${d} de ${MESES[m - 1]}`;
}

/**
 * Celdas de la cuadrícula mensual (semanas de lunes a domingo), incluyendo
 * los días de relleno del mes anterior y siguiente.
 */
export function cuadriculaMes(mes: Mes): FechaISO[] {
  const [a, m] = partesMes(mes);
  const primero = aISO(a, m, 1);
  const inicio = sumarDias(primero, -diaSemana(primero));
  const ultimo = aISO(a, m, diasDelMes(mes));
  const fin = sumarDias(ultimo, 6 - diaSemana(ultimo));
  const dias: FechaISO[] = [];
  for (let f = inicio; f <= fin; f = sumarDias(f, 1)) dias.push(f);
  return dias;
}

/** ¿Se ve esa fecha en la cuadrícula del mes (incluidos los días de los meses vecinos)? */
export function enCuadricula(mes: Mes): (f: FechaISO | null | undefined) => boolean {
  const dias = cuadriculaMes(mes);
  const [ini, fin] = [dias[0], dias[dias.length - 1]];
  return (f) => !!f && f >= ini && f <= fin;
}

/**
 * Semanas que pertenecen al mes, con el mismo criterio que las semanas ISO:
 * una semana (lunes-domingo) es del mes si su jueves cae en él. Devuelve, para
 * cada semana, los días que caen dentro del mes.
 */
export function semanasDelMes(mes: Mes): FechaISO[][] {
  const celdas = cuadriculaMes(mes);
  const semanas: FechaISO[][] = [];
  for (let i = 0; i < celdas.length; i += 7) {
    const semana = celdas.slice(i, i + 7);
    if (mesDeFecha(semana[3]) === mes) semanas.push(semana.filter((f) => mesDeFecha(f) === mes));
  }
  return semanas;
}

/** Domingo de Pascua (algoritmo gregoriano anónimo). */
export function domingoDePascua(anio: number): FechaISO {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return aISO(anio, mes, dia);
}

/** n-ésimo día de la semana (0 = lunes) de un mes. */
export function enesimoDiaSemana(anio: number, mes1: number, dia: number, n: number): FechaISO {
  const primero = aISO(anio, mes1, 1);
  const desfase = (dia - diaSemana(primero) + 7) % 7;
  return sumarDias(primero, desfase + (n - 1) * 7);
}
