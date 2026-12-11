import type { DatosApp } from '../modelo/tipos';
import { COLECCIONES, type NombreColeccion } from './Repositorio';

export type Faltan = Pick<DatosApp, NombreColeccion>;

/**
 * Lo de `otros` que no está en `actual` (por id). Sirve para subir datos de
 * otro sitio sin borrar ni pisar nada de lo que ya hay.
 */
export function queFalta(actual: DatosApp, otros: DatosApp): Faltan {
  const nuevos = <T extends { id: string }>(ya: T[], lista: T[]) => {
    const ids = new Set(ya.map((x) => x.id));
    return lista.filter((x) => !ids.has(x.id));
  };
  const f = {} as Record<NombreColeccion, { id: string }[]>;
  for (const c of COLECCIONES) f[c] = nuevos<{ id: string }>(actual[c], otros[c]);
  return f as Faltan;
}

export const totalFaltan = (f: Faltan) => COLECCIONES.reduce((n, c) => n + f[c].length, 0);
