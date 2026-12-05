import { describe, expect, it } from 'vitest';
import { normalizarDatos } from './migraciones';

describe('planes guardados', () => {
  it('pasa reels, carruseles y publicaciones del formato antiguo a publicaciones', () => {
    const { planes } = normalizarDatos({
      planes: [{ id: 'p', nombre: 'Viejo', descripcion: '2 contenidos y 2 historias a la semana', periodo: 'semana', incluye: { reel: 1, carrusel: 1, post: 1, historia: 2 } }],
    });
    expect(planes[0].incluye).toEqual({ publicaciones: 3, historias: 2 });
    expect(planes[0].descripcion).toBe('2 publicaciones y 2 historias a la semana');
  });

  it('lee el formato nuevo tal cual', () => {
    const { planes } = normalizarDatos({ planes: [{ id: 'p', nombre: 'Nuevo', incluye: { publicaciones: 2, historias: 0 } }] });
    expect(planes[0].incluye).toEqual({ publicaciones: 2, historias: 0 });
  });
});
