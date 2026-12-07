import { useMemo, useSyncExternalStore } from 'react';
import type { Id } from '../modelo/tipos';
import { useDatos } from './DatosProvider';
import { useSesion } from './Acceso';
import { hilos, nuevosPrimero, sinLeer, type Hilo } from '../logica/notas';

/**
 * Qué notas se han leído en este dispositivo, para marcar lo nuevo (como en
 * un chat). `desde`: lo anterior a la primera vez no cuenta como nuevo.
 */
interface Leidas {
  desde: string;
  vistas: Record<Id, string>;
}

const CLAVE = 'saomen:notas-leidas';
let actual: Leidas | null = null;
const oyentes = new Set<() => void>();

function leer(): Leidas {
  if (actual) return actual;
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Leidas | null;
    if (v && typeof v.desde === 'string' && v.vistas && typeof v.vistas === 'object') return (actual = v);
  } catch {
    /* se empieza de cero */
  }
  actual = { desde: new Date().toISOString(), vistas: {} };
  localStorage.setItem(CLAVE, JSON.stringify(actual));
  return actual;
}

function suscribir(f: () => void) {
  oyentes.add(f);
  // Otra pestaña del mismo navegador.
  const otra = (e: StorageEvent) => {
    if (e.key !== CLAVE) return;
    actual = null;
    f();
  };
  window.addEventListener('storage', otra);
  return () => {
    oyentes.delete(f);
    window.removeEventListener('storage', otra);
  };
}

/** Marca la nota como leída hasta `hasta` (su último mensaje si es posterior a ahora). */
export function marcarLeida(id: Id, hasta: string) {
  const l = leer();
  const momento = hasta > new Date().toISOString() ? hasta : new Date().toISOString();
  if ((l.vistas[id] ?? '') >= momento) return;
  actual = { ...l, vistas: { ...l.vistas, [id]: momento } };
  localStorage.setItem(CLAVE, JSON.stringify(actual));
  oyentes.forEach((f) => f());
}

const vistaEn = (l: Leidas, id: Id) => {
  const v = l.vistas[id] ?? '';
  return v > l.desde ? v : l.desde;
};

/** Hasta cuándo he leído esa nota (para poner «N mensajes sin leer» al abrirla). */
export const leidaHasta = (id: Id) => vistaEn(leer(), id);

export type HiloConNuevos = Hilo & {
  /** Mensajes de los demás que aún no he visto. */
  nuevos: number;
  /** Hasta cuándo la he leído: lo posterior (de los demás) es nuevo. */
  vista: string;
};

/**
 * Las notas en conversaciones, con lo que tengo sin leer en cada una; dentro
 * de cada nivel de importancia, primero las que traen algo nuevo.
 */
export function useHilos(): { hilos: HiloConNuevos[]; nuevos: number } {
  const { datos } = useDatos();
  const { uid } = useSesion();
  const leidas = useSyncExternalStore(suscribir, leer);
  return useMemo(() => {
    const lista = nuevosPrimero(
      hilos(datos.notas).map((h) => {
        const vista = vistaEn(leidas, h.nota.id);
        return { ...h, nuevos: sinLeer(h, uid, vista), vista };
      }),
    );
    return { hilos: lista, nuevos: lista.filter((h) => h.nuevos > 0).length };
  }, [datos.notas, uid, leidas]);
}
