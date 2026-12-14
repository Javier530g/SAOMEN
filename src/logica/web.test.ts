import { describe, expect, it } from 'vitest';
import type { FechaWeb, PackHoras, RegistroTiempo } from '../modelo/tipos';
import { normalizarDatos } from '../datos/migraciones';
import {
  cuantoFalta,
  horasCortas,
  iniciales,
  textoSobre,
  agendaWeb,
  entregaDe,
  estadoPack,
  formatoCrono,
  formatoMinutos,
  minutosCrono,
  packPorDefecto,
  proximaFecha,
} from './web';

const pack = (id: string, horas: number, compradoEn: string, caducaEn: string | null = null): PackHoras => ({
  id,
  clienteId: 'c1',
  nombre: `Pack ${horas} h`,
  horas,
  compradoEn,
  caducaEn,
  notas: '',
  creadoEn: `${compradoEn}T10:00:00.000Z`,
});

const tiempo = (minutos: number, packId: string | null = null, proyectoId: string | null = null): RegistroTiempo => ({
  id: Math.random().toString(36).slice(2),
  clienteId: 'c1',
  proyectoId,
  packId,
  fecha: '2026-12-01',
  minutos,
  descripcion: '',
  persona: null,
  creadoEn: '',
});

const fecha = (id: string, dia: string, extra: Partial<FechaWeb> = {}): FechaWeb => ({
  id,
  clienteId: 'c1',
  proyectoId: 'p1',
  tipo: 'revision',
  titulo: id,
  fecha: dia,
  hora: null,
  hecho: false,
  responsable: null,
  notas: '',
  ...extra,
});

describe('formatos de tiempo', () => {
  it('minutos en horas y minutos', () => {
    expect(formatoMinutos(45)).toBe('45 min');
    expect(formatoMinutos(60)).toBe('1 h');
    expect(formatoMinutos(90)).toBe('1 h 30 min');
    expect(formatoMinutos(0)).toBe('0 min');
    expect(formatoMinutos(-75)).toBe('−1 h 15 min');
  });
  it('cronómetro', () => {
    expect(formatoCrono(0)).toBe('0:00');
    expect(formatoCrono(249_000)).toBe('4:09');
    expect(formatoCrono(3_849_000)).toBe('1:04:09');
    expect(minutosCrono(10_000)).toBe(1);
    expect(minutosCrono(29.6 * 60_000)).toBe(30);
  });
});

describe('packs de horas', () => {
  const hoy = '2026-12-11';
  it('lo que queda y cuándo avisar', () => {
    const p = pack('a', 10, '2026-11-01');
    expect(estadoPack(p, [tiempo(120, 'a'), tiempo(30, 'b')], hoy)).toEqual({ total: 600, usados: 120, quedan: 480, nivel: 'ok' });
    expect(estadoPack(p, [tiempo(500, 'a')], hoy).nivel).toBe('poco');
    expect(estadoPack(p, [tiempo(600, 'a')], hoy).nivel).toBe('agotado');
    expect(estadoPack(p, [tiempo(650, 'a')], hoy).quedan).toBe(-50);
    // Un pack pequeño avisa cuando queda una hora.
    expect(estadoPack(pack('b', 2, '2026-11-01'), [tiempo(60, 'b')], hoy).nivel).toBe('poco');
  });
  it('caducado solo si aún le quedan horas', () => {
    expect(estadoPack(pack('a', 5, '2026-01-01', '2026-12-10'), [], hoy).nivel).toBe('caducado');
    expect(estadoPack(pack('a', 5, '2026-01-01', '2026-12-11'), [], hoy).nivel).toBe('ok');
    expect(estadoPack(pack('a', 1, '2026-01-01', '2026-12-10'), [tiempo(60, 'a')], hoy).nivel).toBe('agotado');
  });
  it('los retoques se descuentan del pack más antiguo que sigue vigente', () => {
    const viejo = pack('viejo', 5, '2026-09-01');
    const caducado = pack('caducado', 5, '2026-08-01', '2026-10-01');
    const nuevo = pack('nuevo', 10, '2026-11-15');
    const otro = { ...pack('otro', 10, '2026-01-01'), clienteId: 'c2' };
    const packs = [nuevo, caducado, viejo, otro];
    expect(packPorDefecto('c1', packs, [], hoy)?.id).toBe('viejo');
    expect(packPorDefecto('c1', packs, [tiempo(300, 'viejo')], hoy)?.id).toBe('nuevo');
    expect(packPorDefecto('c1', [caducado], [], hoy)).toBeNull();
    expect(packPorDefecto('c3', packs, [], hoy)).toBeNull();
  });
});

describe('fechas web', () => {
  // Jueves 10 de diciembre de 2026: la semana acaba el domingo 13.
  const hoy = '2026-12-10';
  it('agenda: retrasado, hoy, esta semana y las dos siguientes', () => {
    const a = agendaWeb(
      [
        fecha('pasada', '2026-12-01'),
        fecha('pasada-hecha', '2026-12-02', { hecho: true }),
        fecha('hoy-tarde', hoy, { hora: '17:00' }),
        fecha('hoy-hecha', hoy, { hecho: true, hora: '09:00' }),
        fecha('domingo', '2026-12-13'),
        fecha('lunes', '2026-12-14'),
        fecha('limite', '2026-12-27'),
        fecha('lejos', '2026-12-28'),
      ],
      hoy,
    );
    expect(a.retrasado.map((f) => f.id)).toEqual(['pasada']);
    expect(a.hoy.map((f) => f.id)).toEqual(['hoy-hecha', 'hoy-tarde']);
    expect(a.semana.map((f) => f.id)).toEqual(['domingo']);
    expect(a.proximas.map((f) => f.id)).toEqual(['lunes', 'limite']);
  });
  it('próxima fecha y entrega de un proyecto', () => {
    const fechas = [
      fecha('rev', '2026-12-20'),
      fecha('ent1', '2026-12-05', { tipo: 'entrega', hecho: true }),
      fecha('ent2', '2027-01-15', { tipo: 'entrega' }),
      fecha('otro', '2026-12-01', { proyectoId: 'p2' }),
    ];
    expect(proximaFecha('p1', fechas)?.id).toBe('rev');
    expect(entregaDe('p1', fechas)?.id).toBe('ent2');
    expect(entregaDe('p1', fechas.map((f) => ({ ...f, hecho: true })))?.id).toBe('ent2');
    expect(entregaDe('p3', fechas)).toBeNull();
  });
});

describe('normalizar la parte web', () => {
  it('rellena lo que falta y descarta lo que no sirve', () => {
    const d = normalizarDatos({
      clientesWeb: [{ id: 'c1', nombre: 'Mabel' }],
      proyectos: [{ id: 'p1', clienteId: 'c1', tipo: 'tienda', horasPrevistas: 12.345 }, { id: 'sin-cliente' }],
      fechasWeb: [{ id: 'f1', clienteId: 'c1', fecha: '2026-12-20' }, { id: 'sin-fecha', clienteId: 'c1' }],
      packs: [{ id: 'k1', clienteId: 'c1', horas: 10, compradoEn: '2026-12-01' }],
      tiempos: [{ id: 't1', clienteId: 'c1', fecha: '2026-12-02', minutos: 44.6, packId: 'k1' }],
    });
    expect(d.clientesWeb[0]).toMatchObject({ nombre: 'Mabel', activo: true, clienteRedesId: null });
    expect(d.proyectos).toHaveLength(1);
    expect(d.proyectos[0]).toMatchObject({ tipo: 'web', estado: 'en-curso', horasPrevistas: 12.35 });
    expect(d.fechasWeb.map((f) => f.id)).toEqual(['f1']);
    expect(d.fechasWeb[0]).toMatchObject({ tipo: 'entrega', hecho: false, proyectoId: null });
    expect(d.packs[0]).toMatchObject({ horas: 10, caducaEn: null });
    expect(d.tiempos[0]).toMatchObject({ minutos: 45, packId: 'k1', proyectoId: null });
    // Una copia antigua, sin la parte web, se lee igual.
    expect(normalizarDatos({}).tiempos).toEqual([]);
  });
});

describe('para dibujar', () => {
  it('cuánto falta para una fecha, en palabras', () => {
    const hoy = '2026-12-14';
    expect(['2026-12-14', '2026-12-15', '2026-12-13', '2026-12-11', '2026-12-17', '2027-01-03', '2027-03-01'].map((f) => cuantoFalta(f, hoy))).toEqual([
      'Hoy',
      'Mañana',
      'Ayer',
      'Hace 3 días',
      'En 3 días',
      'En 3 semanas',
      'En 3 meses',
    ]);
    // Cambio de hora (marzo) y de año sin saltos raros
    expect(cuantoFalta('2027-03-29', '2027-03-27')).toBe('En 2 días');
    expect(cuantoFalta('2027-01-01', '2026-12-31')).toBe('Mañana');
  });

  it('horas en corto para el gráfico', () => {
    expect([30, 60, 90, 150, 125].map(horasCortas)).toEqual(['30 min', '1 h', '1,5 h', '2,5 h', '2,1 h']);
  });

  it('iniciales del cliente', () => {
    expect(['Joyería Mabel', 'Bar Nou', 'Clínica Dental Ruzafa', 'Saó', 'Casa de la Paella', '  ', 'élite estudio'].map(iniciales)).toEqual([
      'JM',
      'BN',
      'CD',
      'SA',
      'CP',
      '?',
      'ÉE',
    ]);
  });

  it('texto oscuro sobre los colores claros y blanco sobre los oscuros', () => {
    expect(textoSobre('#f6bf26')).toBe('#1f1b18');
    expect(textoSobre('#33b679')).toBe('#1f1b18');
    expect(textoSobre('#3f51b5')).toBe('#ffffff');
    expect(textoSobre('#6e1414')).toBe('#ffffff');
    expect(textoSobre('no es un color')).toBe('#ffffff');
  });
});
