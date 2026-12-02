import type { Cliente, Evento, Id, Pieza } from '../modelo/tipos';
import { ETIQUETA_TIPO, ETIQUETA_TIPO_EVENTO, etiquetaEstado } from '../modelo/catalogo';
import { sumarDias } from '../logica/fechas';
import { tituloVisible } from '../logica/piezas';

/**
 * Genera un calendario .ics (RFC 5545) para importar en Google Calendar.
 * - Piezas sin hora → evento de día completo; con hora → 30 minutos en hora de Madrid.
 * - El UID es el id de la pieza: al volver a importar, Google actualiza el
 *   evento en lugar de duplicarlo (si se importa en el mismo calendario).
 */

/** Escapa texto según RFC 5545 (barra, punto y coma, coma y saltos de línea). */
export function escaparTexto(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Pliega líneas de más de 75 bytes (UTF-8) con CRLF + espacio. */
export function plegarLinea(linea: string): string {
  const cod = new TextEncoder();
  const trozos: string[] = [];
  let actual = '';
  let bytes = 0;
  for (const ch of linea) {
    const b = cod.encode(ch).length;
    const limite = trozos.length === 0 ? 75 : 74; // las siguientes llevan un espacio delante
    if (bytes + b > limite) {
      trozos.push(actual);
      actual = '';
      bytes = 0;
    }
    actual += ch;
    bytes += b;
  }
  trozos.push(actual);
  return trozos.join('\r\n ');
}

const sinGuiones = (f: string) => f.replace(/-/g, '');
const horaIcs = (h: string) => `${h.replace(':', '')}00`;

function sumarMinutos(hora: string, min: number): { hora: string; diaSiguiente: boolean } {
  const [h, m] = hora.split(':').map(Number);
  const total = h * 60 + m + min;
  const hh = Math.floor(total / 60) % 24;
  return { hora: `${String(hh).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`, diaSiguiente: total >= 24 * 60 };
}

function marcaTiempo(d = new Date()): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

const ZONA = 'Europe/Madrid';
const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${ZONA}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

function lineasFechas(fecha: string, hora: string | null): string[] {
  if (!hora) {
    return [`DTSTART;VALUE=DATE:${sinGuiones(fecha)}`, `DTEND;VALUE=DATE:${sinGuiones(sumarDias(fecha, 1))}`];
  }
  const fin = sumarMinutos(hora, 30);
  const fechaFin = fin.diaSiguiente ? sumarDias(fecha, 1) : fecha;
  return [
    `DTSTART;TZID=${ZONA}:${sinGuiones(fecha)}T${horaIcs(hora)}`,
    `DTEND;TZID=${ZONA}:${sinGuiones(fechaFin)}T${horaIcs(fin.hora)}`,
  ];
}

export function generarIcs(
  piezas: Pieza[],
  eventos: Evento[],
  clientes: Map<Id, Cliente>,
  nombreCalendario = 'Saó · Contenido',
): string {
  const ahora = marcaTiempo();
  const lineas: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Saó//Planificador de contenido//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escaparTexto(nombreCalendario)}`,
    `X-WR-TIMEZONE:${ZONA}`,
    ...VTIMEZONE,
  ];

  for (const p of piezas) {
    if (!p.fecha) continue;
    const c = clientes.get(p.clienteId);
    const resumen = `${ETIQUETA_TIPO[p.tipo].toUpperCase()} · ${tituloVisible(p)}${c ? ` — ${c.nombreComercial}` : ''}`;
    const desc = [
      `Estado: ${etiquetaEstado(p.estado, p.tipo)}`,
      p.objetivo && `Objetivo: ${p.objetivo}`,
      p.necesitaInfo && '⚠ Falta información del cliente',
      p.preparacionPrevia && '⚠ Requiere preparación previa',
      p.contenido && `\nContenido:\n${p.contenido}`,
      p.guion && `\nGuion:\n${p.guion}`,
      p.copy && `\nCopy:\n${p.copy}`,
      p.musica && `\nMúsica: ${p.musica}`,
      p.enlaceMaterial && `\nMaterial: ${p.enlaceMaterial}`,
    ]
      .filter(Boolean)
      .join('\n');
    lineas.push(
      'BEGIN:VEVENT',
      `UID:${p.id}@saomen`,
      `DTSTAMP:${ahora}`,
      ...lineasFechas(p.fecha, p.hora),
      `SUMMARY:${escaparTexto(resumen)}`,
      `DESCRIPTION:${escaparTexto(desc)}`,
      `CATEGORIES:${escaparTexto(ETIQUETA_TIPO[p.tipo])}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }

  for (const e of eventos) {
    const c = e.clienteId ? clientes.get(e.clienteId) : undefined;
    lineas.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@saomen`,
      `DTSTAMP:${ahora}`,
      ...lineasFechas(e.fecha, e.hora),
      `SUMMARY:${escaparTexto(`${ETIQUETA_TIPO_EVENTO[e.tipo].toUpperCase()} · ${e.titulo}${c ? ` — ${c.nombreComercial}` : ''}`)}`,
      ...(e.notas ? [`DESCRIPTION:${escaparTexto(e.notas)}`] : []),
      'END:VEVENT',
    );
  }

  lineas.push('END:VCALENDAR');
  return lineas.map(plegarLinea).join('\r\n') + '\r\n';
}
