import type { Id, Nota, Relevancia } from '../modelo/tipos';
import { MESES } from './fechas';
import { ahora as ahoraISO, nuevoId } from './util';

/** Una nota nueva (o una respuesta, con `notaId`) firmada por quien la escribe. */
export function nuevaNota(
  texto: string,
  autor: { id: string | null; nombre: string | null },
  extra: { relevancia?: Relevancia; notaId?: Id } = {},
): Nota {
  const t = ahoraISO();
  return {
    id: nuevoId(),
    notaId: extra.notaId ?? null,
    texto: texto.trim(),
    relevancia: extra.relevancia ?? 'media',
    resuelta: false,
    autor: nombreCorto(autor.nombre),
    autorId: autor.id ?? '',
    creadoEn: t,
    actualizadoEn: t,
  };
}

/** Una nota con sus respuestas, como una conversación. */
export interface Hilo {
  nota: Nota;
  /** De la más antigua a la más reciente. */
  respuestas: Nota[];
  /** Último mensaje (la nota o su última respuesta). */
  ultima: string;
}

const ORDEN: Record<Relevancia, number> = { alta: 0, media: 1, baja: 2 };

/**
 * Las notas con sus respuestas: primero las más importantes y, dentro de
 * cada nivel, las que tienen el mensaje más reciente.
 */
export function hilos(notas: Nota[]): Hilo[] {
  const porNota = new Map<Id, Nota[]>();
  for (const n of notas) if (n.notaId) porNota.set(n.notaId, [...(porNota.get(n.notaId) ?? []), n]);
  return notas
    .filter((n) => !n.notaId)
    .map((nota) => {
      const respuestas = (porNota.get(nota.id) ?? []).sort((a, b) => a.creadoEn.localeCompare(b.creadoEn));
      const ultima = respuestas.reduce((m, r) => (r.creadoEn > m ? r.creadoEn : m), nota.creadoEn);
      return { nota, respuestas, ultima };
    })
    .sort((a, b) => ORDEN[a.nota.relevancia] - ORDEN[b.nota.relevancia] || b.ultima.localeCompare(a.ultima));
}

/** Dentro de cada nivel de importancia, primero las que traen algo nuevo. */
export function nuevosPrimero<H extends Hilo & { nuevos: number }>(lista: H[]): H[] {
  return [...lista].sort(
    (a, b) =>
      ORDEN[a.nota.relevancia] - ORDEN[b.nota.relevancia] ||
      Number(b.nuevos > 0) - Number(a.nuevos > 0) ||
      b.ultima.localeCompare(a.ultima),
  );
}

/**
 * Días sin movimiento a partir de los que una nota «A tener en cuenta» se va
 * apagando; con el último pasa a «En el olvido».
 */
export const DIAS_OLVIDO = [3, 7, 14, 30] as const;
export type Olvido = 0 | 1 | 2 | 3 | 4;

/**
 * Cuánto se ha olvidado una nota poco importante: 0 = viva, 1–3 = cada vez
 * más apagada, 4 = en el olvido. Una respuesta (o editarla) la revive. Las
 * importantes no se olvidan nunca.
 */
export function olvido(h: Hilo, ahora: number = Date.now()): Olvido {
  if (h.nota.relevancia !== 'baja') return 0;
  const ultima = h.ultima > h.nota.actualizadoEn ? h.ultima : h.nota.actualizadoEn;
  const dias = (ahora - Date.parse(ultima)) / 86400000;
  return DIAS_OLVIDO.filter((d) => dias >= d).length as Olvido;
}

/** Mensajes de otras personas posteriores a la última vez que abrí la nota. */
export function sinLeer(h: Hilo, yo: string | null, vista: string): number {
  return [h.nota, ...h.respuestas].filter((m) => m.autorId !== yo && m.creadoEn > vista).length;
}

/** Nombre con el que se firma: el de pila. */
export function nombreCorto(nombre: string | null | undefined): string {
  return (nombre ?? '').trim().split(/\s+/)[0] ?? '';
}

const dosCifras = (n: number) => String(n).padStart(2, '0');

/** «ahora», «hace 5 min», «18:02», «ayer, 18:02», «3 dic, 10:15». */
export function cuando(iso: string, ahora: number = Date.now()): string {
  const t = new Date(iso);
  const min = Math.floor((ahora - t.getTime()) / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const hora = `${dosCifras(t.getHours())}:${dosCifras(t.getMinutes())}`;
  const hoy = new Date(ahora);
  const mismoDia = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (mismoDia(t, hoy)) return hora;
  const ayer = new Date(ahora);
  ayer.setDate(ayer.getDate() - 1);
  if (mismoDia(t, ayer)) return `ayer, ${hora}`;
  const anio = t.getFullYear() === hoy.getFullYear() ? '' : ` ${t.getFullYear()}`;
  return `${t.getDate()} ${MESES[t.getMonth()].slice(0, 3)}${anio}, ${hora}`;
}

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const medianoche = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const diasAtras = (t: Date, ahora: number) => Math.round((medianoche(new Date(ahora)) - medianoche(t)) / 86400000);

/** Hora de un mensaje dentro de la burbuja: «14:32». */
export function hora(iso: string): string {
  const t = new Date(iso);
  return `${dosCifras(t.getHours())}:${dosCifras(t.getMinutes())}`;
}

/** Como en la lista de chats: «14:32», «Ayer», «Lunes», «5/12/26». */
export function cuandoCorto(iso: string, ahora: number = Date.now()): string {
  const t = new Date(iso);
  const dias = diasAtras(t, ahora);
  if (dias <= 0) return hora(iso);
  if (dias === 1) return 'Ayer';
  if (dias < 7) return DIAS[t.getDay()];
  return `${t.getDate()}/${t.getMonth() + 1}/${String(t.getFullYear()).slice(2)}`;
}

/** Separador de día en la conversación: «Hoy», «Ayer», «Lunes», «5 de diciembre». */
export function etiquetaDia(iso: string, ahora: number = Date.now()): string {
  const t = new Date(iso);
  const dias = diasAtras(t, ahora);
  if (dias <= 0) return 'Hoy';
  if (dias === 1) return 'Ayer';
  if (dias < 7) return DIAS[t.getDay()];
  const anio = t.getFullYear() === new Date(ahora).getFullYear() ? '' : ` de ${t.getFullYear()}`;
  return `${t.getDate()} de ${MESES[t.getMonth()]}${anio}`;
}

/** ¿Son del mismo día (en este dispositivo)? */
export const mismoDia = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();

/** Color fijo para cada persona (0–5), como los nombres en un grupo de WhatsApp. */
export function colorPersona(autorId: string): number {
  let h = 0;
  for (const c of autorId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 6;
}

/** Primera línea (el título de la nota en la lista) y el resto. */
export function partirTexto(texto: string): { titulo: string; resto: string } {
  const limpio = texto.trim();
  const i = limpio.indexOf('\n');
  return i < 0 ? { titulo: limpio, resto: '' } : { titulo: limpio.slice(0, i).trim(), resto: limpio.slice(i + 1).trim() };
}
