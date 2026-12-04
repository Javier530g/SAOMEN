import { describe, expect, it } from 'vitest';
import { esTemporadaNavidad, mensajeNavidad } from './navidad';

describe('navidad', () => {
  it('temporada: del 1 de diciembre al 6 de enero', () => {
    expect(esTemporadaNavidad('2026-11-30')).toBe(false);
    expect(esTemporadaNavidad('2026-12-01')).toBe(true);
    expect(esTemporadaNavidad('2027-01-06')).toBe(true);
    expect(esTemporadaNavidad('2027-01-07')).toBe(false);
  });

  it('mensajes del día', () => {
    expect(mensajeNavidad('2026-12-04')).toBe('🎄 Quedan 21 días para Navidad');
    expect(mensajeNavidad('2026-12-24')).toBe('⭐ Feliz Nochebuena');
    expect(mensajeNavidad('2026-12-25')).toBe('🎄 ¡Feliz Navidad!');
    expect(mensajeNavidad('2026-12-31')).toBe('🥂 Feliz Nochevieja');
    expect(mensajeNavidad('2027-01-01')).toBe('🎉 ¡Feliz 2027!');
    expect(mensajeNavidad('2027-01-03')).toBe('👑 Quedan 3 días para Reyes');
    expect(mensajeNavidad('2027-01-06')).toBe('👑 Feliz día de Reyes');
    expect(mensajeNavidad('2027-02-10')).toBeNull();
  });
});
