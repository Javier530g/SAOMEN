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
