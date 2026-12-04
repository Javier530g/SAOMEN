/**
 * Convierte el guion (texto libre) en filas para la tabla del PDF:
 * PLANO | LO QUE SE DICE O SALE EN CÁMARA.
 *
 * - «Plano 1: texto» o «Plano 1 | texto» → una fila con las dos columnas.
 * - Una línea en mayúsculas sin «:» («GANCHO (0-3 s)», «DESARROLLO») → separador de sección.
 * - Cualquier otra línea → fila solo con texto.
 */
export type FilaGuion = { seccion: string } | { plano: string; texto: string };

const MAX_PLANO = 40;

export function filasGuion(guion: string): FilaGuion[] {
  const filas: FilaGuion[] = [];
  for (const bruta of guion.split('\n')) {
    const linea = bruta.trim();
    if (!linea) continue;
    const barra = linea.indexOf('|');
    if (barra >= 0) {
      filas.push({ plano: linea.slice(0, barra).trim(), texto: linea.slice(barra + 1).trim() });
      continue;
    }
    const dosPuntos = linea.indexOf(':');
    if (dosPuntos > 0 && dosPuntos <= MAX_PLANO) {
      filas.push({ plano: linea.slice(0, dosPuntos).trim(), texto: linea.slice(dosPuntos + 1).trim() });
      continue;
    }
    if (esSeccion(linea)) {
      filas.push({ seccion: linea });
      continue;
    }
    filas.push({ plano: '', texto: linea });
  }
  return filas;
}

/** Mayúsculas antes de cualquier paréntesis: «GANCHO (0-3 s)», «CIERRE / LLAMADA A LA ACCIÓN». */
function esSeccion(linea: string): boolean {
  if (linea.length > 50) return false;
  const cabeza = linea.split('(')[0];
  return /[A-ZÁÉÍÓÚÑÜ]{2}/.test(cabeza) && cabeza === cabeza.toUpperCase();
}
