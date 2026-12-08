import { describe, expect, it } from 'vitest';
import type { Cliente, Evento } from '../modelo/tipos';
import {
  agendaPendiente,
  avisosSinEditar,
  avisosSinGrabar,
  esDe,
  guionesDeGrabacion,
  limites,
  mesesDeAvisos,
  piezasADesgrabar,
  piezasDeGrabacion,
  porConfirmar,
  porGrabar,
  sinFechaDelMes,
  sinPlanificar,
  tramoDe,
} from './agenda';
import { CAMPOS_POR_DEFECTO } from '../datos/semilla';
import { nuevaPieza } from './piezas';

const pieza = (fecha: string | null, extra = {}) =>
  nuevaPieza({ clienteId: 'c', mes: fecha ? fecha.slice(0, 7) : '2026-12', tipo: 'reel', fecha, ...extra });
const evento = (fecha: string, extra: Partial<Evento> = {}): Evento => ({
  id: `e-${fecha}`,
  clienteId: null,
  tipo: 'grabacion',
  titulo: 'Grabar',
  fecha,
  hora: null,
  hecho: false,
  grabadas: [],
  responsable: null,
  notas: '',
  ...extra,
});

describe('agenda', () => {
  it('calcula los límites desde un viernes', () => {
    // Viernes 4 de diciembre de 2026
    expect(limites('2026-12-04')).toEqual({
      hoy: '2026-12-04',
      manana: '2026-12-05',
      finSemana: '2026-12-06',
      finProxima: '2026-12-13',
      finMes: '2026-12-31',
    });
  });

  it('un domingo: mañana es lunes y la semana que viene sigue hasta el domingo siguiente', () => {
    const l = limites('2026-12-06');
    expect(l.finSemana).toBe('2026-12-06');
    expect(tramoDe('2026-12-07', l)).toBe('manana');
    expect(tramoDe('2026-12-08', l)).toBe('proxima');
    expect(tramoDe('2026-12-13', l)).toBe('proxima');
    expect(tramoDe('2026-12-14', l)).toBe('mes');
  });

  it('la semana que viene puede pasar al mes siguiente', () => {
    const l = limites('2026-12-28'); // lunes
    expect(tramoDe('2027-01-03', l)).toBe('semana');
    expect(tramoDe('2027-01-10', l)).toBe('proxima');
    expect(tramoDe('2027-01-11', l)).toBeNull();
  });

  it('reparte lo pendiente por tramos', () => {
    const a = agendaPendiente(
      [
        pieza('2026-12-01'),
        pieza('2026-12-02', { estado: 'subido' }),
        pieza('2026-12-04'),
        pieza('2026-12-04', { estado: 'subido' }),
        pieza('2026-12-05'),
        pieza('2026-12-06'),
        pieza('2026-12-09', { estado: 'subido' }),
        pieza('2026-12-10'),
        pieza('2026-12-20'),
        pieza('2027-01-20'),
        pieza(null),
      ],
      [evento('2026-12-04', { hecho: true }), evento('2026-12-07')],
      '2026-12-04',
    );
    expect(a.retrasado).toHaveLength(1); // la subida no cuenta
    expect(a.hoy).toHaveLength(3); // en hoy también se ve lo hecho
    expect(a.manana).toHaveLength(1);
    expect(a.semana).toHaveLength(1);
    expect(a.proxima).toHaveLength(2); // pieza del 10 + grabación del 7
    expect(a.mes).toHaveLength(1);
  });

  it('en hoy, lo hecho va al final y las tareas antes que las piezas a la misma hora', () => {
    const a = agendaPendiente(
      [pieza('2026-12-04', { estado: 'subido' }), pieza('2026-12-04', { hora: '10:00' })],
      [evento('2026-12-04', { hora: '10:00' })],
      '2026-12-04',
    );
    expect(a.hoy.map((i) => `${i.clase}:${i.hecho}`)).toEqual(['evento:false', 'pieza:false', 'pieza:true']);
  });

  it('cuenta las piezas del mes sin fecha', () => {
    const ps = [pieza(null), pieza(null, { estado: 'subido' }), pieza(null, { mes: '2027-01' }), pieza('2026-12-08')];
    expect(sinFechaDelMes(ps, '2026-12-04')).toHaveLength(1);
  });

  it('filtro de persona: lo suyo y lo que no tiene responsable', () => {
    const equipo = new Set(['ana', 'bea']);
    expect(esDe('ana', null, equipo)).toBe(true);
    expect(esDe('ana', 'ana', equipo)).toBe(true);
    expect(esDe('bea', 'ana', equipo)).toBe(false);
    expect(esDe(null, 'ana', equipo)).toBe(true);
    expect(esDe('alguien-que-se-fue', 'ana', equipo)).toBe(true);
  });

  it('por grabar: piezas con guion aún sin grabar del cliente y mes', () => {
    const ps = [
      pieza('2026-12-08'),
      pieza('2026-12-03', { estado: 'grabado' }),
      pieza('2026-12-09', { tipo: 'post' }), // las publicaciones no llevan guion por defecto
      pieza('2026-12-11', { tipo: 'carrusel' }), // el texto de las slides no se graba
      pieza('2026-12-12', { tipo: 'historia' }),
      pieza('2026-12-13', { tipo: 'historia', grabar: true }),
      pieza('2026-12-10', { clienteId: 'otro' }),
      pieza('2027-01-05'),
    ];
    expect(porGrabar(ps, CAMPOS_POR_DEFECTO, 'c', '2026-12').map((p) => p.fecha)).toEqual(['2026-12-08', '2026-12-13']);
  });

  it('lo programado sale hasta su día, pero nunca como retrasado', () => {
    // Sábado 5: el domingo 6 es «esta semana» y el martes 8, «la que viene».
    const a = agendaPendiente(
      [
        pieza('2026-12-02'),
        pieza('2026-12-03', { estado: 'programado' }),
        pieza('2026-12-05', { estado: 'programado' }),
        pieza('2026-12-08', { estado: 'programado' }),
      ],
      [],
      '2026-12-05',
    );
    expect(a.retrasado.map((i) => i.fecha)).toEqual(['2026-12-02']);
    expect(a.hoy.map((i) => i.hecho)).toEqual([false]);
    expect(a.proxima.map((i) => i.fecha)).toEqual(['2026-12-08']);
  });
});

describe('avisos de piezas sin grabar', () => {
  // Hoy: sábado 5 de diciembre de 2026; la semana que viene acaba el domingo 13.
  const hoy = '2026-12-05';

  it('avisa de todo lo que queda por grabar del mes: reels e historias que se graban', () => {
    const avisos = avisosSinGrabar(
      [
        pieza('2026-12-10'),
        pieza('2026-12-07', { tipo: 'historia', grabar: true }),
        pieza('2026-12-06', { tipo: 'historia' }), // las historias normales no se graban
        pieza('2026-12-06', { noSeGraba: true }), // reel con el contenido ya hecho
        pieza('2026-12-06', { tipo: 'carrusel' }),
        pieza('2026-12-06', { tipo: 'post' }),
        pieza('2026-12-08', { estado: 'grabado' }),
        pieza('2026-12-14'),
        pieza('2026-12-04'), // retrasada, pero sigue sin grabar
        pieza(null), // de diciembre, sin día
        pieza('2027-01-05'), // el mes que viene aún no
        pieza('2026-12-09', { clienteId: 'otro' }),
      ],
      [],
      hoy,
    );
    expect(avisos.map((a) => [a.clienteId, a.mes])).toEqual([
      ['c', '2026-12'],
      ['otro', '2026-12'],
    ]);
    expect(avisos[0].piezas.map((p) => p.fecha)).toEqual(['2026-12-04', '2026-12-07', '2026-12-10', '2026-12-14', null]);
  });

  it('en la última semana del mes añade lo del mes siguiente', () => {
    expect(mesesDeAvisos('2026-12-24')).toEqual(['2026-12']);
    expect(mesesDeAvisos('2026-12-25')).toEqual(['2026-12', '2027-01']);
    const avisos = avisosSinGrabar(
      [
        pieza('2027-01-04'),
        pieza(null, { mes: '2027-01' }),
        pieza('2026-12-28'),
        pieza('2027-02-01'),
      ],
      [evento('2027-01-02', { clienteId: 'c' })],
      '2026-12-26',
    );
    expect(avisos.map((a) => [a.mes, a.piezas.length])).toEqual([
      ['2026-12', 1],
      ['2027-01', 2],
    ]);
    // La grabación del 2 de enero llega a tiempo para enero (tiene una pieza sin día), no para el día 28.
    expect(avisos.map((a) => a.grabacion?.fecha ?? null)).toEqual([null, '2027-01-02']);
  });

  it('indica la grabación ya programada y la deja para el final', () => {
    const avisos = avisosSinGrabar(
      [pieza('2026-12-10'), pieza('2026-12-12', { clienteId: 'otro' })],
      [
        evento('2026-12-08', { clienteId: 'c' }),
        evento('2026-12-11', { clienteId: 'c', id: 'tarde' }),
        evento('2026-12-09', { clienteId: 'c', tipo: 'reunion', id: 'r' }),
        evento('2026-12-13', { clienteId: 'otro', id: 'despues' }),
      ],
      hoy,
    );
    expect(avisos.map((a) => a.clienteId)).toEqual(['otro', 'c']);
    expect(avisos[1].grabacion?.fecha).toBe('2026-12-08');
    expect(avisos[1].antes).toBe(0);
    expect(avisos[0].grabacion).toBeNull();
  });

  it('cuenta lo que se sube antes de la grabación', () => {
    const [a] = avisosSinGrabar(
      [pieza('2026-12-08'), pieza('2026-12-04'), pieza('2026-12-09'), pieza('2026-12-15'), pieza(null)],
      [evento('2026-12-09', { clienteId: 'c' })],
      hoy,
    );
    expect(a.grabacion?.fecha).toBe('2026-12-09');
    expect(a.antes).toBe(2); // el 4 (ya pasado) y el 8; el mismo día 9 no
  });

  it('por editar: lo grabado y lo que no se graba, aún sin editar', () => {
    const avisos = avisosSinEditar(
      [
        pieza('2026-12-10', { estado: 'grabado' }),
        pieza('2026-12-11'), // aún por grabar: sale en «Por grabar», no aquí
        pieza('2026-12-03', { tipo: 'historia' }), // no se graba: se edita directamente
        pieza('2026-12-04', { noSeGraba: true }), // reel con el contenido ya hecho: también
        pieza('2026-12-12', { tipo: 'historia', grabar: true }), // por grabar
        pieza('2026-12-13', { tipo: 'carrusel', estado: 'grabado' }), // material listo, por diseñar
        pieza(null, { tipo: 'post' }),
        pieza('2026-12-14', { estado: 'editado' }),
        pieza('2026-12-15', { estado: 'programado' }),
        pieza('2026-12-16', { tipo: 'historia', estado: 'subido' }),
        pieza('2027-01-05', { estado: 'grabado' }), // el mes que viene aún no
        pieza('2026-12-09', { clienteId: 'otro', estado: 'grabado' }),
      ],
      hoy,
    );
    expect(avisos.map((a) => a.clienteId)).toEqual(['c', 'otro']);
    expect(avisos[0].piezas.map((p) => [p.fecha, p.tipo])).toEqual([
      ['2026-12-03', 'historia'],
      ['2026-12-04', 'reel'],
      ['2026-12-10', 'reel'],
      ['2026-12-13', 'carrusel'],
      [null, 'post'],
    ]);
  });
});

describe('grabaciones', () => {
  const campos = CAMPOS_POR_DEFECTO;
  const reel = (fecha: string | null, extra = {}) => pieza(fecha, { guion: 'Guion', ...extra });

  it('los guiones de una grabación son los de su mes', () => {
    const ps = [reel('2026-12-10'), reel('2027-01-05')];
    expect(guionesDeGrabacion(evento('2026-12-09', { clienteId: 'c' }), ps, campos).map((p) => p.fecha)).toEqual(['2026-12-10']);
  });

  it('en la última semana del mes, también los del siguiente', () => {
    const ps = [reel('2026-12-29'), reel('2027-01-05'), reel('2027-02-02')];
    expect(guionesDeGrabacion(evento('2026-12-28', { clienteId: 'c' }), ps, campos).map((p) => p.fecha)).toEqual([
      '2026-12-29',
      '2027-01-05',
    ]);
  });

  it('si en su mes ya está todo grabado, los del siguiente', () => {
    const ps = [reel('2026-12-10', { estado: 'grabado' }), reel('2027-01-05')];
    expect(guionesDeGrabacion(evento('2026-12-15', { clienteId: 'c' }), ps, campos).map((p) => p.fecha)).toEqual(['2027-01-05']);
  });

  it('al marcarla hecha propone lo que falta por grabar de su mes', () => {
    const ps = [
      reel('2026-12-10'),
      reel(null),
      reel('2026-12-12', { tipo: 'historia', grabar: true }),
      reel('2026-12-13', { tipo: 'historia' }), // no se graba
      reel('2026-12-14', { estado: 'grabado' }),
      reel('2027-01-05'), // se ve, pero sin marcar
      reel('2026-11-28'), // del mes anterior, sin marcar
      reel('2026-12-11', { clienteId: 'otro' }),
    ];
    const r = piezasDeGrabacion(evento('2026-12-09', { clienteId: 'c' }), ps, []);
    expect(r.piezas.map((p) => p.fecha)).toEqual(['2026-11-28', '2026-12-10', '2026-12-12', '2027-01-05', null]);
    expect(r.piezas.filter((p) => r.marcadas.includes(p.id)).map((p) => p.fecha)).toEqual(['2026-12-10', '2026-12-12', null]);
  });

  it('con otra grabación después, solo propone lo que se sube antes de esa', () => {
    const ps = [reel('2026-12-10'), reel('2026-12-20'), reel(null)];
    const eventos = [evento('2026-12-09', { clienteId: 'c' }), evento('2026-12-18', { clienteId: 'c', id: 'segunda' })];
    const r = piezasDeGrabacion(eventos[0], ps, eventos);
    expect(r.piezas.filter((p) => r.marcadas.includes(p.id)).map((p) => p.fecha)).toEqual(['2026-12-10']);
  });
});

describe('volver a dejar pendiente una grabación', () => {
  it('solo vuelve a «Por grabar» lo que se marcó al terminarla y sigue grabado', () => {
    const marcada = pieza('2026-12-10', { estado: 'grabado' });
    const yaEditada = pieza('2026-12-11', { estado: 'editado' });
    const otra = pieza('2026-12-12', { estado: 'grabado' }); // grabada por otro lado
    const e = evento('2026-12-09', { clienteId: 'c', hecho: true, grabadas: [marcada.id, yaEditada.id] });
    expect(piezasADesgrabar(e, [marcada, yaEditada, otra]).map((p) => p.id)).toEqual([marcada.id]);
    expect(piezasADesgrabar(evento('2026-12-09'), [marcada])).toEqual([]);
  });
});

describe('otros avisos de Hoy', () => {
  it('por confirmar: lo programado cuyo día ya pasó', () => {
    const ps = [
      pieza('2026-12-03', { estado: 'programado' }),
      pieza('2026-12-01', { estado: 'programado' }),
      pieza('2026-12-05', { estado: 'programado' }), // hoy: aún no
      pieza('2026-12-02', { estado: 'subido' }),
      pieza('2026-12-02', { estado: 'editado' }),
    ];
    expect(porConfirmar(ps, '2026-12-05').map((p) => p.fecha)).toEqual(['2026-12-01', '2026-12-03']);
  });

  it('en la última semana avisa de los clientes sin el mes siguiente', () => {
    const cliente = (id: string, extra: Partial<Cliente> = {}): Cliente => ({
      id,
      nombreComercial: id,
      sector: '',
      color: '#000',
      planId: 'p',
      responsable: null,
      notas: '',
      activo: true,
      creadoEn: '',
      ...extra,
    });
    const clientes = [cliente('hecho'), cliente('falta'), cliente('sinPlan', { planId: null }), cliente('archivado', { activo: false })];
    const planes = [{ id: 'p' }] as never;
    const ps = [pieza('2027-01-05', { clienteId: 'hecho' }), pieza('2026-12-28', { clienteId: 'falta' })];
    expect(sinPlanificar(clientes, planes, ps, '2026-12-20')).toBeNull();
    const r = sinPlanificar(clientes, planes, ps, '2026-12-26');
    expect(r?.mes).toBe('2027-01');
    expect(r?.clientes.map((c) => c.id)).toEqual(['falta']);
    expect(sinPlanificar([clientes[0]], planes, ps, '2026-12-26')).toBeNull();
  });
});
