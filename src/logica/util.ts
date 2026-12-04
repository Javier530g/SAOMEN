import type { Id } from '../modelo/tipos';

export function nuevoId(): Id {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function ahora(): string {
  return new Date().toISOString();
}

/** Inserta o reemplaza por id. */
export function upsert<T extends { id: Id }>(lista: T[], item: T): T[] {
  const i = lista.findIndex((x) => x.id === item.id);
  if (i === -1) return [...lista, item];
  const copia = lista.slice();
  copia[i] = item;
  return copia;
}

export function upsertVarios<T extends { id: Id }>(lista: T[], items: T[]): T[] {
  const porId = new Map(lista.map((x) => [x.id, x]));
  for (const it of items) porId.set(it.id, it);
  return [...porId.values()];
}

/** Normaliza texto para búsquedas: minúsculas y sin tildes. */
export function normalizar(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Color de texto legible (negro o blanco) sobre un fondo hex. */
export function colorTextoSobre(hex: string): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return '#fff';
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const luminancia = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminancia > 0.62 ? '#1a1a1a' : '#ffffff';
}

/** Copia texto al portapapeles. Devuelve si lo ha conseguido. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Navegadores sin API de portapapeles: se copia desde un textarea oculto.
    const area = document.createElement('textarea');
    area.value = texto;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

export function esEnlace(s: string): boolean {
  return /^https?:\/\//i.test(s.trim());
}
