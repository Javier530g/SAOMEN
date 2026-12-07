import { describe, expect, it } from 'vitest';
import type { Nota } from '../modelo/tipos';
import { colorPersona, cuando, cuandoCorto, etiquetaDia, hilos, nombreCorto, nuevosPrimero, olvido, partirTexto, sinLeer } from './notas';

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

describe('como en un chat', () => {
  const ahora = new Date(2026, 11, 7, 12, 0).getTime(); // lunes 7 de diciembre
  it('hora en la lista de chats', () => {
    expect(cuandoCorto(new Date(2026, 11, 7, 9, 5).toISOString(), ahora)).toBe('09:05');
    expect(cuandoCorto(new Date(2026, 11, 6, 23, 59).toISOString(), ahora)).toBe('Ayer');
    expect(cuandoCorto(new Date(2026, 11, 3, 10, 0).toISOString(), ahora)).toBe('Jueves');
    expect(cuandoCorto(new Date(2026, 10, 20, 10, 0).toISOString(), ahora)).toBe('20/11/26');
  });
  it('separadores de día', () => {
    expect(etiquetaDia(new Date(2026, 11, 7, 0, 1).toISOString(), ahora)).toBe('Hoy');
    expect(etiquetaDia(new Date(2026, 11, 6, 10, 0).toISOString(), ahora)).toBe('Ayer');
    expect(etiquetaDia(new Date(2026, 11, 2, 10, 0).toISOString(), ahora)).toBe('Miércoles');
    expect(etiquetaDia(new Date(2026, 10, 20, 10, 0).toISOString(), ahora)).toBe('20 de noviembre');
    expect(etiquetaDia(new Date(2025, 10, 20, 10, 0).toISOString(), ahora)).toBe('20 de noviembre de 2025');
  });
  it('cada persona siempre con el mismo color, y título de la nota', () => {
    expect(colorPersona('abc')).toBe(colorPersona('abc'));
    expect(colorPersona('abc')).toBeGreaterThanOrEqual(0);
    expect(colorPersona('abc')).toBeLessThan(6);
    expect(partirTexto('  Reunión el lunes\nCon Mabel a las 10  ')).toEqual({ titulo: 'Reunión el lunes', resto: 'Con Mabel a las 10' });
    expect(partirTexto('Una línea')).toEqual({ titulo: 'Una línea', resto: '' });
  });
});

describe('nuevosPrimero', () => {
  it('sube lo nuevo dentro de su nivel, sin saltarse la importancia', () => {
    const [alta, media1, media2, baja] = hilos([
      nota('alta', { relevancia: 'alta' }),
      nota('media reciente', { creadoEn: '2026-12-03T10:00:00.000Z' }),
      nota('media con novedades'),
      nota('baja con novedades', { relevancia: 'baja', creadoEn: '2026-12-06T10:00:00.000Z' }),
    ]);
    const lista = nuevosPrimero([
      { ...alta, nuevos: 0 },
      { ...media1, nuevos: 0 },
      { ...media2, nuevos: 2 },
      { ...baja, nuevos: 1 },
    ]);
    expect(lista.map((h) => h.nota.id)).toEqual(['alta', 'media con novedades', 'media reciente', 'baja con novedades']);
  });
});

describe('olvido', () => {
  const ahora = Date.parse('2026-12-31T10:00:00.000Z');
  const hace = (dias: number) => new Date(ahora - dias * 86400000).toISOString();
  const hilo = (extra: Partial<Nota>, respuestas: Partial<Nota>[] = []) =>
    hilos([nota('n', extra), ...respuestas.map((r, i) => nota(`r${i}`, { notaId: 'n', ...r }))])[0];

  it('las poco importantes se van apagando y acaban en el olvido', () => {
    const baja = (dias: number) => hilo({ relevancia: 'baja', creadoEn: hace(dias), actualizadoEn: hace(dias) });
    expect([1, 3, 8, 15, 29, 30, 90].map((d) => olvido(baja(d), ahora))).toEqual([0, 1, 2, 3, 3, 4, 4]);
  });

  it('una respuesta o una edición la revive', () => {
    expect(olvido(hilo({ relevancia: 'baja', creadoEn: hace(40), actualizadoEn: hace(40) }, [{ creadoEn: hace(1) }]), ahora)).toBe(0);
    expect(olvido(hilo({ relevancia: 'baja', creadoEn: hace(40), actualizadoEn: hace(5) }), ahora)).toBe(1);
  });

  it('las importantes no se olvidan', () => {
    expect(olvido(hilo({ relevancia: 'media', creadoEn: hace(90), actualizadoEn: hace(90) }), ahora)).toBe(0);
    expect(olvido(hilo({ relevancia: 'alta', creadoEn: hace(90), actualizadoEn: hace(90) }), ahora)).toBe(0);
  });
});
