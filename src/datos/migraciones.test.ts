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

describe('piezas guardadas', () => {
  it('las piezas antiguas no se graban salvo que lo diga', () => {
    const { piezas } = normalizarDatos({
      piezas: [
        { id: 'a', clienteId: 'c', mes: '2026-12', tipo: 'historia' },
        { id: 'b', clienteId: 'c', mes: '2026-12', tipo: 'historia', grabar: true, estado: 'programado' },
      ],
    });
    expect(piezas.map((p) => p.grabar)).toEqual([false, true]);
    expect(piezas[1].estado).toBe('programado');
  });
});

describe('tareas guardadas', () => {
  it('las grabaciones antiguas no tienen piezas marcadas al terminarlas', () => {
    const { eventos } = normalizarDatos({
      eventos: [
        { id: 'a', fecha: '2026-12-09', tipo: 'grabacion', hecho: true },
        { id: 'b', fecha: '2026-12-09', tipo: 'grabacion', hecho: true, grabadas: ['p1', 3, 'p2'] },
      ],
    });
    expect(eventos.map((e) => e.grabadas)).toEqual([[], ['p1', 'p2']]);
  });

  it('la hora con segundos se queda sin ellos, y una que no es hora se quita', () => {
    const { eventos } = normalizarDatos({
      eventos: [
        { id: 'a', fecha: '2026-12-09', hora: '10:30:00' },
        { id: 'b', fecha: '2026-12-09', hora: '10:30' },
        { id: 'c', fecha: '2026-12-09', hora: 'mañana' },
      ],
    });
    expect(eventos.map((e) => e.hora)).toEqual(['10:30', '10:30', null]);
  });
});
