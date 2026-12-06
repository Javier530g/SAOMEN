import { describe, expect, it } from 'vitest';
import { queFalta, totalFaltan } from './combinar';
import { datosIniciales } from './semilla';
import type { Cliente, DatosApp, Pieza } from '../modelo/tipos';

const cliente = (id: string, nombre: string) => ({ id, nombreComercial: nombre }) as Cliente;
const pieza = (id: string, titulo: string) => ({ id, titulo }) as Pieza;

describe('queFalta', () => {
  it('solo lo que no existe: no borra ni pisa nada', () => {
    const base = datosIniciales();
    const nube: DatosApp = { ...base, clientes: [cliente('a', 'En la nube')], piezas: [pieza('p1', 'Nube')] };
    const locales: DatosApp = {
      ...base,
      clientes: [cliente('a', 'Versión vieja'), cliente('b', 'Nuevo')],
      piezas: [pieza('p1', 'Vieja'), pieza('p2', 'Nueva')],
    };
    const f = queFalta(nube, locales);
    expect(f.clientes.map((c) => c.nombreComercial)).toEqual(['Nuevo']);
    expect(f.piezas.map((p) => p.titulo)).toEqual(['Nueva']);
    expect(f.planes).toEqual([]);
    expect(totalFaltan(f)).toBe(2);
  });
});
