import type { DatosApp } from '../modelo/tipos';

export type Faltan = Pick<DatosApp, 'planes' | 'clientes' | 'meses' | 'piezas' | 'eventos' | 'notas'>;

/**
 * Lo de `otros` que no está en `actual` (por id). Sirve para subir datos de
 * otro sitio sin borrar ni pisar nada de lo que ya hay.
 */
export function queFalta(actual: DatosApp, otros: DatosApp): Faltan {
  const nuevos = <T extends { id: string }>(ya: T[], lista: T[]) => {
    const ids = new Set(ya.map((x) => x.id));
    return lista.filter((x) => !ids.has(x.id));
  };
  return {
    planes: nuevos(actual.planes, otros.planes),
    clientes: nuevos(actual.clientes, otros.clientes),
    meses: nuevos(actual.meses, otros.meses),
    piezas: nuevos(actual.piezas, otros.piezas),
    eventos: nuevos(actual.eventos, otros.eventos),
    notas: nuevos(actual.notas, otros.notas),
  };
}

export const totalFaltan = (f: Faltan) => f.planes.length + f.clientes.length + f.meses.length + f.piezas.length + f.eventos.length + f.notas.length;
