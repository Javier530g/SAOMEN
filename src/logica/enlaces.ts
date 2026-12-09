/** Un trozo de texto: o texto normal, o un enlace (con la dirección que se abre). */
export type Trozo = { texto: string; url?: string };

// «https://…», «http://…» o «www.…», hasta el siguiente espacio.
const ENLACE = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
// Lo que suele ir pegado al final de un enlace pero no es suyo: «mira esto: https://x.com.»
const SOBRA_AL_FINAL = /[.,;:!?¡¿'"»”’)\]}]+$/;

/** Quita del final la puntuación y los paréntesis que no abrió el propio enlace. */
function recortar(bruto: string): string {
  let s = bruto;
  for (;;) {
    const sobra = s.match(SOBRA_AL_FINAL)?.[0];
    if (!sobra) return s;
    // «https://es.wikipedia.org/wiki/Foo_(bar)»: ese «)» sí es del enlace.
    const abre = (s.match(/\(/g) ?? []).length;
    const cierra = (s.match(/\)/g) ?? []).length;
    if (sobra === ')' && abre >= cierra) return s;
    s = s.slice(0, -1);
  }
}

/** Parte un texto en trozos normales y enlaces. Solo da por enlaces http/https. */
export function partirEnlaces(texto: string): Trozo[] {
  const trozos: Trozo[] = [];
  let desde = 0;
  for (const m of texto.matchAll(ENLACE)) {
    const visto = recortar(m[0]);
    if (!/[a-z0-9]\.[a-z]{2,}/i.test(visto)) continue; // «www.» a secas no es un enlace
    const i = m.index;
    if (i > desde) trozos.push({ texto: texto.slice(desde, i) });
    trozos.push({ texto: visto, url: /^https?:\/\//i.test(visto) ? visto : `https://${visto}` });
    desde = i + visto.length;
  }
  if (desde < texto.length) trozos.push({ texto: texto.slice(desde) });
  return trozos;
}

/** Los enlaces de un texto, sin repetir. */
export function enlacesDe(texto: string): string[] {
  return [...new Set(partirEnlaces(texto).flatMap((t) => (t.url ? [t.url] : [])))];
}

/** «drive.google.com», para enseñar a dónde lleva. */
export function dominio(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
