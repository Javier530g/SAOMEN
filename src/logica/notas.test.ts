import { describe, expect, it } from 'vitest';
import type { Nota } from '../modelo/tipos';
import { cuando, hilos, nombreCorto, sinLeer } from './notas';

const nota = (id: string, extra: Partial<Nota> = {}): Nota => ({
  id,
  notaId: null,
  texto: id,
  relevancia: 'media',
  resuelta: false,
  autor: 'Javier',
  autorId: 'j',
  creadoEn: '2026-12-01T10:00:00.000Z',
  actualizadoEn: '2026-12-01T10:00:00.000Z',
  ...extra,
});

describe('hilos', () => {
  it('agrupa las respuestas y ordena por relevancia y por el último mensaje', () => {
    const lista = hilos([
      nota('baja', { relevancia: 'baja', creadoEn: '2026-12-05T10:00:00.000Z' }),
      nota('media vieja'),
      nota('media nueva', { creadoEn: '2026-12-02T10:00:00.000Z' }),
      nota('alta', { relevancia: 'alta' }),
      nota('r2', { notaId: 'media vieja', creadoEn: '2026-12-04T10:00:00.000Z' }),
      nota('r1', { notaId: 'media vieja', creadoEn: '2026-12-03T10:00:00.000Z' }),
      nota('huérfana', { notaId: 'ya no existe' }),
    ]);
    expect(lista.map((h) => h.nota.id)).toEqual(['alta', 'media vieja', 'media nueva', 'baja']);
    expect(lista[1].respuestas.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(lista[1].ultima).toBe('2026-12-04T10:00:00.000Z');
  });
});

describe('sinLeer', () => {
  it('cuenta solo lo de otras personas posterior a la última vez que se abrió', () => {
    const [h] = hilos([
      nota('n'),
      nota('mía', { notaId: 'n', creadoEn: '2026-12-03T10:00:00.000Z' }),
      nota('de Lara', { notaId: 'n', autor: 'Lara', autorId: 'l', creadoEn: '2026-12-03T11:00:00.000Z' }),
      nota('vieja de Lara', { notaId: 'n', autor: 'Lara', autorId: 'l', creadoEn: '2026-12-02T09:00:00.000Z' }),
    ]);
    expect(sinLeer(h, 'j', '2026-12-02T12:00:00.000Z')).toBe(1);
    expect(sinLeer(h, 'l', '2026-11-30T00:00:00.000Z')).toBe(2);
  });
});

describe('nombreCorto y cuando', () => {
  it('firma con el nombre de pila', () => {
    expect(nombreCorto('Javier Gimenez Segovia')).toBe('Javier');
    expect(nombreCorto(null)).toBe('');
  });
  it('dice cuándo de forma breve', () => {
    const ahora = new Date(2026, 11, 7, 12, 0).getTime();
    expect(cuando(new Date(2026, 11, 7, 11, 59, 40).toISOString(), ahora)).toBe('ahora');
    expect(cuando(new Date(2026, 11, 7, 11, 45).toISOString(), ahora)).toBe('hace 15 min');
    expect(cuando(new Date(2026, 11, 7, 9, 5).toISOString(), ahora)).toBe('09:05');
    expect(cuando(new Date(2026, 11, 6, 18, 2).toISOString(), ahora)).toBe('ayer, 18:02');
    expect(cuando(new Date(2026, 11, 3, 10, 15).toISOString(), ahora)).toBe('3 dic, 10:15');
    expect(cuando(new Date(2025, 10, 3, 10, 15).toISOString(), ahora)).toBe('3 nov 2025, 10:15');
  });
});
