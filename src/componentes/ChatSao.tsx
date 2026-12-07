import type { CSSProperties } from 'react';
import { CAJA_ISOTIPO, Isotipo, RUTA_ISOTIPO } from './Isotipo';
import { colorPersona } from '../logica/notas';

/** Avatar de SAÓ: el isotipo en un círculo (con gorrito en Navidad, por CSS). */
export function AvatarSao({ tam = 40 }: { tam?: number }) {
  return (
    <span className="avatar avatar-sao" style={{ '--tam': `${tam}px` } as CSSProperties} aria-hidden>
      <Isotipo />
    </span>
  );
}

/** Avatar de una persona: su inicial, siempre con el mismo color. */
export function AvatarPersona({ nombre, id, tam = 40 }: { nombre: string; id: string; tam?: number }) {
  return (
    <span
      className={`avatar avatar-persona persona-${colorPersona(id || nombre)}`}
      style={{ '--tam': `${tam}px` } as CSSProperties}
      aria-hidden
    >
      {(nombre || '?').charAt(0).toUpperCase()}
    </span>
  );
}

// ---------- Fondo de la conversación ----------
// Como el fondo de WhatsApp, pero con el isotipo de SAÓ muy suave y, en
// Navidad, unos copos casi invisibles.

const ALTO_ISOTIPO = 1068 / 1200;

function isotipo(x: number, y: number, ancho: number, giro: number) {
  const alto = ancho * ALTO_ISOTIPO;
  return `<g transform='translate(${x} ${y}) rotate(${giro})'><svg x='${-ancho / 2}' y='${-alto / 2}' width='${ancho}' height='${alto}' viewBox='${CAJA_ISOTIPO}'><path d='${RUTA_ISOTIPO}'/></svg></g>`;
}

function copo(x: number, y: number, r: number) {
  const a = (0.87 * r).toFixed(2);
  const b = (0.5 * r).toFixed(2);
  return `<path transform='translate(${x} ${y})' d='M0 ${-r}V${r}M-${a} -${b}L${a} ${b}M-${a} ${b}L${a} -${b}'/>`;
}

function patron(color: string, opacidad: number, nieve: boolean) {
  const isotipos = [isotipo(62, 58, 46, -12), isotipo(182, 168, 38, 10), isotipo(186, 46, 20, 6), isotipo(52, 188, 24, -4)].join('');
  const copos = nieve
    ? `<g stroke='${color}' stroke-opacity='${(opacidad * 2.6).toFixed(3)}' stroke-width='1.3' stroke-linecap='round' fill='none'>${[
        copo(124, 26, 5),
        copo(22, 118, 4),
        copo(214, 108, 5.5),
        copo(126, 214, 4),
        copo(104, 134, 3),
        copo(232, 228, 3),
      ].join('')}</g>`
    : '';
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240' viewBox='0 0 240 240'><g fill='${color}' fill-opacity='${opacidad}'>${isotipos}</g>${copos}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** El isotipo grande y casi transparente, de marca de agua en las tarjetas muy importantes. */
function marcaDeAgua(color: string, opacidad: number) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='${CAJA_ISOTIPO}'><path fill='${color}' fill-opacity='${opacidad}' d='${RUTA_ISOTIPO}'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Variables con los fondos (claro/oscuro, con y sin nieve); el CSS elige. */
export const FONDO_CHAT = {
  '--patron-claro': patron('#5c0601', 0.05, false),
  '--patron-oscuro': patron('#fff5e5', 0.04, false),
  '--nieve-claro': patron('#5c0601', 0.05, true),
  '--nieve-oscuro': patron('#fff5e5', 0.04, true),
  '--marca-agua': marcaDeAgua('#fff5e5', 0.07),
} as CSSProperties;
