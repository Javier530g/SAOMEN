import type { FechaISO } from '../modelo/tipos';
import { hoyISO, partesFecha } from './fechas';

/**
 * Decoración de Navidad: del 1 de diciembre a Reyes (6 de enero). Fuera de
 * esas fechas desaparece sola. Cada dispositivo puede quitarla en Ajustes.
 */
export function esTemporadaNavidad(hoy: FechaISO = hoyISO()): boolean {
  const [, m, d] = partesFecha(hoy);
  return m === 12 || (m === 1 && d <= 6);
}

/** Frase corta para la cabecera de Hoy, o null si ese día no toca. */
export function mensajeNavidad(hoy: FechaISO = hoyISO()): string | null {
  if (!esTemporadaNavidad(hoy)) return null;
  const [a, m, d] = partesFecha(hoy);
  if (m === 12) {
    if (d < 23) return `🎄 Quedan ${25 - d} días para Navidad`;
    if (d === 23) return '🎄 Pasado mañana es Navidad';
    if (d === 24) return '⭐ Feliz Nochebuena';
    if (d === 25) return '🎄 ¡Feliz Navidad!';
    if (d === 31) return '🥂 Feliz Nochevieja';
    return '🎄 Felices fiestas';
  }
  if (d === 1) return `🎉 ¡Feliz ${a}!`;
  if (d === 5) return '👑 Esta noche vienen los Reyes';
  if (d === 6) return '👑 Feliz día de Reyes';
  return `👑 Quedan ${6 - d} días para Reyes`;
}

const CLAVE = 'saomen:navidad';

export function decoracionNavidad(hoy: FechaISO = hoyISO()): boolean {
  return esTemporadaNavidad(hoy) && localStorage.getItem(CLAVE) !== 'no';
}

/** Pone o quita la clase `navidad` en <html>, de la que cuelgan los estilos. */
export function aplicarNavidad(): void {
  document.documentElement.classList.toggle('navidad', decoracionNavidad());
}

export function setDecoracionNavidad(activa: boolean): void {
  if (activa) localStorage.removeItem(CLAVE);
  else localStorage.setItem(CLAVE, 'no');
  aplicarNavidad();
}
