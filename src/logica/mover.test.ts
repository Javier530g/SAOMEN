import { describe, expect, it } from 'vitest';
import type { Pieza } from '../modelo/tipos';
import { nuevaPieza } from './piezas';
import { alMesSiguiente, choqueCon, correrHueco, diasLibres, inicioSugerencias } from './mover';

const pieza = (id: string, fecha: string | null, extra: Partial<Pieza> = {}) =>
  nuevaPieza({ id, clienteId: 'c', mes: fecha ? fecha.slice(0, 7) : '2026-12', tipo: 'reel', fecha, ...extra });

describe('mover subidas', () => {
  it('choque: mismo cliente, día y hueco (feed con feed, historia con historia)', () => {
    const plan = [
      pieza('reel', '2026-12-05'),
      pieza('historia', '2026-12-05', { tipo: 'historia' }),
      pieza('otro-cliente', '2026-12-05', { clienteId: 'x' }),
    ];
    expect(choqueCon(pieza('nuevo', '2026-12-05', { tipo: 'post' }), plan)?.id).toBe('reel');
    expect(choqueCon(pieza('nueva', '2026-12-05', { tipo: 'historia' }), plan)?.id).toBe('historia');
    expect(choqueCon(pieza('nuevo', '2026-12-06'), plan)).toBeUndefined();
    // Lo ya subido no estorba
    expect(choqueCon(pieza('n', '2026-12-08'), [pieza('s', '2026-12-08', { estado: 'subido' })])).toBeUndefined();
  });

  it('días libres: salta los ocupados del mismo hueco', () => {
    const p = pieza('p', '2026-12-05');
    const plan = [p, pieza('a', '2026-12-06'), pieza('b', '2026-12-08'), pieza('h', '2026-12-07', { tipo: 'historia' })];
    expect(diasLibres(p, plan, '2026-12-06', 3)).toEqual(['2026-12-07', '2026-12-09', '2026-12-10']);
  });

  it('sugerencias desde el día siguiente, o desde hoy si ya pasó', () => {
    expect(inicioSugerencias(pieza('p', '2026-12-10'), '2026-12-04')).toBe('2026-12-11');
    expect(inicioSugerencias(pieza('p', '2026-12-01'), '2026-12-04')).toBe('2026-12-04');
    expect(inicioSugerencias(pieza('p', null), '2026-12-04')).toBe('2026-12-04');
  });

  it('al mes siguiente, sin día', () => {
    expect(alMesSiguiente(pieza('p', '2026-12-20'))).toMatchObject({ mes: '2027-01', fecha: null });
  });

  it('correr un hueco: cada una al día de la siguiente y la última al mes que viene', () => {
    const plan = [
      pieza('antes', '2026-12-02'),
      pieza('p', '2026-12-05', { hora: '10:00' }),
      pieza('subida', '2026-12-07', { estado: 'subido' }),
      pieza('programada', '2026-12-07', { estado: 'programado' }),
      pieza('historia', '2026-12-08', { tipo: 'historia' }),
      pieza('q', '2026-12-09', { tipo: 'carrusel' }),
      pieza('r', '2026-12-12', { hora: '18:00' }),
      pieza('enero', '2027-01-03'),
    ];
    const cambios = correrHueco(plan[1], plan);
    expect(cambios.map((c) => [c.id, c.mes, c.fecha, c.hora])).toEqual([
      ['p', '2026-12', '2026-12-09', null],
      ['q', '2026-12', '2026-12-12', '18:00'],
      ['r', '2027-01', null, '18:00'],
    ]);
  });

  it('correr no mueve nada si la pieza no tiene día o ya está subida', () => {
    expect(correrHueco(pieza('p', null), [])).toEqual([]);
    const s = pieza('s', '2026-12-05', { estado: 'subido' });
    expect(correrHueco(s, [s, pieza('q', '2026-12-09')])).toEqual([]);
  });
});
