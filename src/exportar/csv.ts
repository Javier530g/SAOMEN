import type { Cliente, Id, Pieza, RegistroTiempo } from '../modelo/tipos';
import { ETIQUETA_TIPO, etiquetaEstado } from '../modelo/catalogo';
import { ordenarPiezas } from '../logica/piezas';

/**
 * CSV para abrir en Excel o Google Sheets. Usa punto y coma como separador
 * (lo que espera Excel en español) y BOM UTF-8 para que las tildes se vean bien.
 */
const SEP = ';';

export function celdaCsv(v: string | number | boolean | null): string {
  const s = v === null ? '' : typeof v === 'boolean' ? (v ? 'Sí' : 'No') : String(v);
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const COLUMNAS: [string, (p: Pieza, c?: Cliente) => string | number | boolean | null][] = [
  ['Cliente', (_, c) => c?.nombreComercial ?? ''],
  ['Mes', (p) => p.mes],
  ['Fecha', (p) => p.fecha],
  ['Hora', (p) => p.hora],
  ['Tipo', (p) => ETIQUETA_TIPO[p.tipo]],
  ['Título', (p) => p.titulo],
  ['Estado', (p) => etiquetaEstado(p.estado, p.tipo)],
  ['Objetivo', (p) => p.objetivo],
  ['Contenido', (p) => p.contenido],
  ['Guion', (p) => p.guion],
  ['Copy', (p) => p.copy],
  ['Música', (p) => p.musica],
  ['Nº historias', (p) => (p.tipo === 'historia' ? p.cantidad : null)],
  ['Nº slides', (p) => (p.tipo === 'carrusel' ? p.numSlides : null)],
  ['Enlace', (p) => p.enlaceMaterial],
  ['Subido el', (p) => p.subidoEn],
  ['Notas', (p) => p.notas],
];

export function generarCsv(piezas: Pieza[], clientes: Map<Id, Cliente>): string {
  const filas = [COLUMNAS.map(([t]) => celdaCsv(t)).join(SEP)];
  const ordenadas = ordenarPiezas(piezas).sort((a, b) =>
    (clientes.get(a.clienteId)?.nombreComercial ?? '').localeCompare(clientes.get(b.clienteId)?.nombreComercial ?? '', 'es'),
  );
  for (const p of ordenadas) {
    const c = clientes.get(p.clienteId);
    filas.push(COLUMNAS.map(([, f]) => celdaCsv(f(p, c))).join(SEP));
  }
  return '﻿' + filas.join('\r\n') + '\r\n';
}

/** Tiempo apuntado de la parte web (para revisar las horas o pasarlas a factura). */
export function generarCsvTiempo(
  tiempos: RegistroTiempo[],
  nombre: { cliente(id: Id): string; proyecto(id: Id | null): string; pack(id: Id | null): string; persona(id: Id | null): string },
): string {
  const filas = [['Fecha', 'Cliente', 'Proyecto', 'Pack de horas', 'Minutos', 'Horas', 'Quién', 'Qué se ha hecho'].map(celdaCsv).join(SEP)];
  const ordenados = tiempos.slice().sort((a, b) => a.fecha.localeCompare(b.fecha) || nombre.cliente(a.clienteId).localeCompare(nombre.cliente(b.clienteId), 'es'));
  for (const t of ordenados) {
    filas.push(
      [
        t.fecha,
        nombre.cliente(t.clienteId),
        nombre.proyecto(t.proyectoId),
        nombre.pack(t.packId),
        t.minutos,
        // Con coma decimal, como lo espera Excel en español.
        (Math.round((t.minutos / 60) * 100) / 100).toString().replace('.', ','),
        nombre.persona(t.persona),
        t.descripcion,
      ]
        .map(celdaCsv)
        .join(SEP),
    );
  }
  return '﻿' + filas.join('\r\n') + '\r\n';
}
