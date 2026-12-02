import type { Ajustes, FechaISO, Mes } from '../modelo/tipos';
import { aISO, domingoDePascua, enesimoDiaSemana, partesMes, sumarDias } from './fechas';

export interface DiaSenalado {
  fecha: FechaISO;
  nombre: string;
  tipo: 'festivo' | 'comercial' | 'propia';
}

const FIJAS: [string, string, DiaSenalado['tipo']][] = [
  ['01-01', 'Año Nuevo', 'festivo'],
  ['01-06', 'Reyes', 'festivo'],
  ['01-07', 'Empiezan las rebajas', 'comercial'],
  ['02-14', 'San Valentín', 'comercial'],
  ['03-08', 'Día de la Mujer', 'comercial'],
  ['03-19', 'Día del Padre', 'comercial'],
  ['05-01', 'Día del Trabajo', 'festivo'],
  ['08-15', 'Asunción de la Virgen', 'festivo'],
  ['10-12', 'Fiesta Nacional', 'festivo'],
  ['10-31', 'Halloween', 'comercial'],
  ['11-01', 'Todos los Santos', 'festivo'],
  ['12-06', 'Día de la Constitución', 'festivo'],
  ['12-08', 'Inmaculada Concepción', 'festivo'],
  ['12-24', 'Nochebuena', 'comercial'],
  ['12-25', 'Navidad', 'festivo'],
  ['12-31', 'Nochevieja', 'comercial'],
];

/** Festivos nacionales de España y fechas comerciales útiles para planificar. */
export function fechasDelAnio(anio: number): DiaSenalado[] {
  const lista: DiaSenalado[] = FIJAS.map(([dia, nombre, tipo]) => ({
    fecha: `${anio}-${dia}`,
    nombre,
    tipo,
  }));
  const pascua = domingoDePascua(anio);
  lista.push({ fecha: sumarDias(pascua, -2), nombre: 'Viernes Santo', tipo: 'festivo' });
  // Día de la Madre en España: primer domingo de mayo.
  lista.push({ fecha: enesimoDiaSemana(anio, 5, 6, 1), nombre: 'Día de la Madre', tipo: 'comercial' });
  // Black Friday: viernes siguiente al cuarto jueves de noviembre.
  const accionDeGracias = enesimoDiaSemana(anio, 11, 3, 4);
  lista.push({ fecha: sumarDias(accionDeGracias, 1), nombre: 'Black Friday', tipo: 'comercial' });
  lista.push({ fecha: sumarDias(accionDeGracias, 4), nombre: 'Cyber Monday', tipo: 'comercial' });
  return lista;
}

/** Fechas señaladas del mes, por fecha. */
export function senaladasDelMes(mes: Mes, ajustes: Ajustes): Map<FechaISO, DiaSenalado[]> {
  const [anio, m] = partesMes(mes);
  const resultado = new Map<FechaISO, DiaSenalado[]>();
  const anadir = (d: DiaSenalado) => {
    if (!d.fecha.startsWith(mes)) return;
    resultado.set(d.fecha, [...(resultado.get(d.fecha) ?? []), d]);
  };
  if (ajustes.mostrarFechasSenaladas) fechasDelAnio(anio).forEach(anadir);
  for (const p of ajustes.fechasPropias) {
    if (p.anio !== null && p.anio !== anio) continue;
    const [mm, dd] = p.dia.split('-').map(Number);
    if (mm !== m) continue;
    anadir({ fecha: aISO(anio, mm, dd), nombre: p.nombre, tipo: 'propia' });
  }
  return resultado;
}
