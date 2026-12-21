import { describe, expect, it } from 'vitest';
import type { Cobro, Plan } from '../modelo/tipos';
import { normalizarDatos } from '../datos/migraciones';
import { cobroPuntual, nuevoPlazo } from './cobros';
import {
  cobroDeExtras,
  comparacionPlan,
  conceptoExtras,
  estadoExtra,
  extraDePieza,
  extrasPorMes,
  lineasExtras,
  nuevoExtra,
  resumenExtras,
  totalExtra,
} from './extras';
import { cantidadesDelMes, nuevaPieza } from './piezas';

const ex = (o: Partial<Parameters<typeof nuevoExtra>[0]> = {}) => nuevoExtra({ clienteId: 'c', mes: '2026-12', tipo: 'reel', precio: 6000, ...o });
const cobro = (id: string, importe: number, pagado = 0): Cobro => {
  const p = nuevoPlazo('p', '2026-12-20', importe, false, 21);
  return cobroPuntual({ id, parte: 'redes', clienteId: 'c', origen: 'manual', refId: null, concepto: '' }, [
    pagado ? { ...p, pagos: [{ fecha: '2026-12-20', importe: pagado, metodo: null }] } : p,
  ]);
};
const plan: Plan = { id: 'p1', nombre: 'Crecimiento', descripcion: '', periodo: 'semana', incluye: { publicaciones: 2, historias: 2 }, precio: null };

describe('estado de un extra', () => {
  it('sin precio, por cobrar y regalo', () => {
    expect(estadoExtra(ex({ precio: null }), [])).toBe('sin-precio');
    expect(estadoExtra(ex({ precio: 0 }), [])).toBe('sin-precio');
    expect(estadoExtra(ex(), [])).toBe('por-cobrar');
    expect(estadoExtra(ex({ regalo: true }), [])).toBe('regalo');
  });

  it('en Cobros mientras no se paga; cobrado cuando se paga entero', () => {
    const x = ex({ cobroId: 'k' });
    expect(estadoExtra(x, [cobro('k', 7260)])).toBe('en-cobros');
    expect(estadoExtra(x, [cobro('k', 7260, 3000)])).toBe('en-cobros');
    expect(estadoExtra(x, [cobro('k', 7260, 7260)])).toBe('cobrado');
  });

  it('si el cobro se borra, vuelve a estar por cobrar', () => {
    expect(estadoExtra(ex({ cobroId: 'borrado' }), [cobro('otro', 100)])).toBe('por-cobrar');
  });
});

describe('totales', () => {
  it('precio × cantidad, y el resumen por estados (sin IVA)', () => {
    expect(totalExtra({ precio: 1500, cantidad: 3 })).toBe(4500);
    expect(totalExtra({ precio: null, cantidad: 3 })).toBe(0);
    const r = resumenExtras(
      [ex(), ex({ cantidad: 2 }), ex({ precio: null }), ex({ regalo: true }), ex({ cobroId: 'k' }), ex({ cobroId: 'pagado', precio: 1000 })],
      [cobro('k', 7260), cobro('pagado', 1210, 1210)],
    );
    expect(r).toEqual({ porCobrar: 18000, nPorCobrar: 2, nSinPrecio: 1, enCobros: 6000, cobrado: 1000, nRegalos: 1, n: 6 });
  });

  it('por meses: del más nuevo al más antiguo', () => {
    const g = extrasPorMes([ex({ mes: '2026-10' }), ex({ mes: '2026-12' }), ex({ mes: '2026-11' }), ex({ mes: '2026-12' })]);
    expect(g.map((x) => `${x.mes}:${x.extras.length}`)).toEqual(['2026-12:2', '2026-11:1', '2026-10:1']);
  });
});

describe('comparación con el plan', () => {
  const inc = cantidadesDelMes(plan, '2026-12');
  const piezas = (n: number, tipo: 'reel' | 'historia' | 'carrusel') => Array.from({ length: n }, () => nuevaPieza({ clienteId: 'c', mes: '2026-12', tipo }));

  it('dice cuántas publicaciones e historias hay de más', () => {
    const ps = [...piezas(inc.publicaciones + 1, 'reel'), ...piezas(1, 'carrusel'), ...piezas(inc.historias, 'historia')];
    const [pub, his] = comparacionPlan(plan, '2026-12', ps, []);
    expect(pub).toMatchObject({ grupo: 'publicaciones', hechas: inc.publicaciones + 2, plan: inc.publicaciones, deMas: 2, faltan: 2 });
    expect(his).toMatchObject({ grupo: 'historias', deMas: 0, faltan: 0 });
  });

  it('lo ya apuntado como extra ya no falta (contando las unidades)', () => {
    const ps = piezas(inc.publicaciones + 3, 'reel');
    const [pub] = comparacionPlan(plan, '2026-12', ps, [ex({ tipo: 'carrusel', cantidad: 2 }), ex({ tipo: 'historia' }), ex({ mes: '2026-11' })]);
    expect(pub).toMatchObject({ deMas: 3, apuntadas: 2, faltan: 1 });
  });

  it('sin plan, no compara', () => {
    expect(comparacionPlan(null, '2026-12', piezas(5, 'reel'), [])).toEqual([]);
  });

  it('un extra desde una pieza: su tipo, título, mes y el precio de siempre', () => {
    const p = nuevaPieza({ clienteId: 'c', mes: '2026-12', tipo: 'carrusel', titulo: ' Rebajas ' });
    const x = extraDePieza(p, { reel: 6000, carrusel: 4000, post: null, historia: null, otro: null });
    expect(x).toMatchObject({ clienteId: 'c', mes: '2026-12', tipo: 'carrusel', descripcion: 'Rebajas', piezaId: p.id, precio: 4000, cantidad: 1, cobroId: null });
  });
});

describe('cobrar', () => {
  it('el nombre dice de qué meses es', () => {
    expect(conceptoExtras([ex()])).toBe('Contenido extra de diciembre');
    expect(conceptoExtras([ex(), ex({ mes: '2026-11' })])).toBe('Contenido extra de noviembre y diciembre');
    expect(conceptoExtras([ex({ mes: '2026-10' }), ex({ mes: '2026-11' }), ex()])).toBe('Contenido extra de octubre, noviembre y diciembre');
    expect(conceptoExtras(['2026-09', '2026-10', '2026-11', '2026-12'].map((mes) => ex({ mes })))).toBe('Contenido extra de septiembre a diciembre');
    expect(conceptoExtras([ex(), ex({ mes: '2027-01' })])).toBe('Contenido extra de diciembre de 2026 y enero de 2027');
  });

  it('un pago con la suma más el IVA, y en las notas lo que incluye', () => {
    const xs = [ex({ cantidad: 2, descripcion: 'Navidad' }), ex({ tipo: 'historia', precio: 1500 })];
    const c = cobroDeExtras({ id: 'k', clienteId: 'c', extras: xs, fecha: '2026-12-31', iva: 21, concepto: '' });
    expect(c).toMatchObject({ id: 'k', parte: 'redes', clienteId: 'c', origen: 'manual', mensual: false, concepto: 'Contenido extra de diciembre' });
    expect(c.plazos).toHaveLength(1);
    expect(c.plazos[0]).toMatchObject({ fecha: '2026-12-31', importe: 16335, iva: 21, pagos: [] });
    expect(c.notas.replace(/\s/g, ' ')).toBe('Contenido extra: · 2 × Reel — Navidad (diciembre): 120 € · Historia (diciembre): 15 €');
    expect(lineasExtras([])).toBe('');
  });

  it('sin IVA, el importe es la suma; el nombre escrito manda', () => {
    const c = cobroDeExtras({ id: 'k', clienteId: 'c', extras: [ex()], fecha: '2026-12-31', iva: 0, concepto: '  Extras de Navidad ' });
    expect(c.plazos[0]).toMatchObject({ importe: 6000, iva: 0 });
    expect(c.concepto).toBe('Extras de Navidad');
  });
});

describe('guardar y leer', () => {
  it('normaliza los extras y descarta los que no tienen cliente o mes', () => {
    const { extras } = normalizarDatos({
      extras: [
        { id: 'a', clienteId: 'c', mes: '2026-12', tipo: 'reel', descripcion: 'X', cantidad: 2, precio: 6000, piezaId: 'p', cobroId: 'k', regalo: false },
        { id: 'b', clienteId: 'c', mes: '2026-12', tipo: 'raro', cantidad: -3, precio: 'mucho' },
        { id: 'c', mes: '2026-12' },
        { id: 'd', clienteId: 'c', mes: 'diciembre' },
      ],
    });
    expect(extras).toHaveLength(2);
    expect(extras[0]).toMatchObject({ id: 'a', tipo: 'reel', cantidad: 2, precio: 6000, piezaId: 'p', cobroId: 'k', regalo: false });
    expect(extras[1]).toMatchObject({ id: 'b', tipo: 'otro', cantidad: 1, precio: null, piezaId: null, cobroId: null, regalo: false, descripcion: '' });
  });

  it('los precios de los extras en ajustes: sin nada, todos sin precio', () => {
    expect(normalizarDatos({}).ajustes.preciosExtra).toEqual({ reel: null, carrusel: null, post: null, historia: null, otro: null });
    expect(normalizarDatos({ ajustes: { preciosExtra: { reel: 6000, historia: -5, otro: 'x' } } }).ajustes.preciosExtra).toEqual({
      reel: 6000,
      carrusel: null,
      post: null,
      historia: null,
      otro: null,
    });
    expect(normalizarDatos({}).extras).toEqual([]);
  });
});
