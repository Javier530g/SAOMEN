import { describe, expect, it } from 'vitest';
import { PLANES_INICIALES } from '../datos/semilla';
import type { Pieza, Plan } from '../modelo/tipos';
import {
  avance,
  calcularProgreso,
  cambiosGrabar,
  cantidadesDelMes,
  conEstado,
  copiarMes,
  estadosDe,
  estaRetrasada,
  filtrarPiezas,
  FILTROS_VACIOS,
  generarMes,
  inicioGenerar,
  mismoDiaSemana,
  nuevaPieza,
  repartir,
  seGraba,
  textoMovida,
} from './piezas';
import { domingoDePascua, semanasDelMes, sumarMeses } from './fechas';
import { fechasDelAnio } from './fechasSenaladas';

const presencia = PLANES_INICIALES[0];
const crecimiento = PLANES_INICIALES[1];
const referente = PLANES_INICIALES[2];

describe('fechas', () => {
  it('suma meses cruzando el año', () => {
    expect(sumarMeses('2026-12', 1)).toBe('2027-01');
    expect(sumarMeses('2026-01', -1)).toBe('2025-12');
  });

  it('semanas del mes con criterio ISO (jueves dentro del mes)', () => {
    // Diciembre 2026: jueves 3, 10, 17, 24 y 31 → 5 semanas
    const s = semanasDelMes('2026-12');
    expect(s).toHaveLength(5);
    expect(s[0][0]).toBe('2026-12-01'); // el lunes 30 nov no cuenta
    expect(s[4]).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
    // Febrero 2027: jueves 4, 11, 18, 25 → 4 semanas
    expect(semanasDelMes('2027-02')).toHaveLength(4);
  });

  it('calcula la Pascua', () => {
    expect(domingoDePascua(2026)).toBe('2026-04-05');
    expect(domingoDePascua(2027)).toBe('2027-03-28');
  });

  it('fechas comerciales móviles', () => {
    const f = fechasDelAnio(2026);
    expect(f.find((x) => x.nombre === 'Black Friday')?.fecha).toBe('2026-11-27');
    expect(f.find((x) => x.nombre === 'Día de la Madre')?.fecha).toBe('2026-05-03');
    expect(f.find((x) => x.nombre === 'Viernes Santo')?.fecha).toBe('2026-04-03');
  });
});

describe('generar mes', () => {
  it('reparte de forma uniforme', () => {
    const dias = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
    expect(repartir(dias, 1)).toEqual(['J']);
    expect(repartir(dias, 2)).toEqual(['M', 'S']);
    expect(repartir(dias, 3)).toEqual(['M', 'J', 'S']);
  });

  it('plan semanal: Presencia en diciembre 2026 (5 semanas)', () => {
    expect(cantidadesDelMes(presencia, '2026-12')).toEqual({ publicaciones: 5, historias: 10 });
    const { crear } = generarMes('c1', presencia, '2026-12', [], 'completar');
    expect(crear).toHaveLength(15);
    expect(crear.every((p) => p.mes === '2026-12' && p.fecha?.startsWith('2026-12'))).toBe(true);
  });

  it('plan mensual', () => {
    const mensual: Plan = { ...presencia, periodo: 'mes', incluye: { publicaciones: 6, historias: 0 } };
    const { crear } = generarMes('c1', mensual, '2027-02', [], 'completar');
    expect(crear).toHaveLength(6);
    expect(crear.every((p) => p.tipo === 'reel')).toBe(true);
  });

  it('un reel cambiado a carrusel o publicación sigue contando como publicación', () => {
    const primera = generarMes('c1', crecimiento, '2026-12', [], 'completar').crear;
    const cambiadas = primera.map((p, i) => (p.tipo === 'reel' ? { ...p, tipo: i % 2 ? ('carrusel' as const) : ('post' as const) } : p));
    expect(generarMes('c1', crecimiento, '2026-12', cambiadas, 'completar').crear).toHaveLength(0);
  });

  it('completar solo añade lo que falta', () => {
    const primera = generarMes('c1', referente, '2026-12', [], 'completar').crear;
    const quitadas = primera.filter((p) => p.tipo === 'reel').slice(0, 2);
    const quedan = primera.filter((p) => !quitadas.includes(p));
    const segunda = generarMes('c1', referente, '2026-12', quedan, 'completar');
    expect(segunda.crear).toHaveLength(2);
    expect(segunda.crear.every((p) => p.tipo === 'reel')).toBe(true);
    expect(segunda.eliminar).toHaveLength(0);
  });

  it('completar no duplica cuando ya está todo', () => {
    const primera = generarMes('c1', presencia, '2026-12', [], 'completar').crear;
    expect(generarMes('c1', presencia, '2026-12', primera, 'completar').crear).toHaveLength(0);
  });

  it('reemplazar borra y crea todo', () => {
    const primera = generarMes('c1', presencia, '2026-12', [], 'completar').crear;
    const r = generarMes('c1', presencia, '2026-12', primera, 'reemplazar');
    expect(r.eliminar).toHaveLength(primera.length);
    expect(r.crear).toHaveLength(primera.length);
  });

  it('en el mes en curso solo genera de hoy en adelante', () => {
    expect(inicioGenerar('2026-12', '2026-12-06')).toBe('2026-12-06');
    expect(inicioGenerar('2027-01', '2026-12-06')).toBeNull();
    const todo = generarMes('c1', presencia, '2026-12', [], 'completar').crear;
    const desdeHoy = generarMes('c1', presencia, '2026-12', [], 'completar', null, '2026-12-06').crear;
    expect(desdeHoy.length).toBeGreaterThan(0);
    expect(desdeHoy.length).toBe(todo.filter((p) => p.fecha! >= '2026-12-06').length);
    expect(desdeHoy.every((p) => p.fecha! >= '2026-12-06')).toBe(true);
    // Lo que ya hay no hace que se creen huecos pasados.
    expect(generarMes('c1', presencia, '2026-12', desdeHoy, 'completar', null, '2026-12-06').crear).toHaveLength(0);
  });

  it('rehacer el mes en curso mantiene lo de días pasados', () => {
    const primera = generarMes('c1', presencia, '2026-12', [], 'completar').crear;
    const pasadas = primera.filter((p) => p.fecha! < '2026-12-06');
    const r = generarMes('c1', presencia, '2026-12', primera, 'reemplazar', null, '2026-12-06');
    expect(r.eliminar).toHaveLength(primera.length - pasadas.length);
    expect(r.eliminar.some((id) => pasadas.some((p) => p.id === id))).toBe(false);
    expect(r.crear).toHaveLength(r.eliminar.length);
    expect(r.crear.every((p) => p.fecha! >= '2026-12-06')).toBe(true);
  });
});

describe('copiar mes', () => {
  it('mantiene el día de la semana y la semana', () => {
    // Diciembre 2026 → enero 2027: el 2.º martes (8) pasa al 2.º martes (12).
    expect(mismoDiaSemana('2026-12-08', '2027-01')).toBe('2027-01-12');
    expect(mismoDiaSemana('2026-12-05', '2027-01')).toBe('2027-01-02'); // 1.er sábado
    expect(mismoDiaSemana('2026-12-01', '2027-01')).toBe('2027-01-05'); // 1.er martes
    // Enero no tiene 5.º martes: el del 29 de diciembre va al 4.º (26).
    expect(mismoDiaSemana('2026-12-29', '2027-01')).toBe('2027-01-26');
  });

  it('copia cada pieza a su día de la semana y reinicia estados', () => {
    const p = conEstado(
      nuevaPieza({ clienteId: 'c1', mes: '2027-01', tipo: 'reel', fecha: '2027-01-31', titulo: 'Rebajas' }),
      'subido',
    );
    const [c] = copiarMes([{ ...p, enlaceMaterial: 'https://x' }], '2027-02');
    // Domingo 31 (5.º domingo) → febrero no tiene 5.º: 4.º domingo, el 28.
    expect(c.fecha).toBe('2027-02-28');
    expect(c.titulo).toBe('Rebajas');
    expect(c.estado).toBe('pendiente');
    expect(c.subidoEn).toBeNull();
    expect(c.enlaceMaterial).toBe('');
    expect(c.id).not.toBe(p.id);
  });
});

describe('progreso y filtros', () => {
  const ps = [
    nuevaPieza({ clienteId: 'a', mes: '2026-12', tipo: 'reel', estado: 'grabado', titulo: 'Escaparate de Navidad' }),
    nuevaPieza({ clienteId: 'a', mes: '2026-12', tipo: 'historia', estado: 'subido' }),
    nuevaPieza({ clienteId: 'b', mes: '2026-12', tipo: 'historia' }),
    nuevaPieza({ clienteId: 'b', mes: '2026-12', tipo: 'post', estado: 'editado' }),
  ];

  it('calcula porcentajes', () => {
    const p = calcularProgreso(ps);
    expect(p.grabadas).toBe(3);
    expect(p.subidas).toBe(1);
    // Hecho: reel grabado 1/4, historia subida 1, historia pendiente 0, publicación diseñada 1/3.
    expect(p.pctHecho).toBe(40);
    expect(p.pctSubidas).toBe(25);
  });

  it('el % hecho cuenta los pasos de cada tipo', () => {
    const p = (tipo: Pieza['tipo'], estado: Pieza['estado'], extra: Partial<Pieza> = {}) =>
      nuevaPieza({ clienteId: 'a', mes: '2026-12', tipo, estado, ...extra });
    expect(avance(p('reel', 'editado'))).toBe(0.5);
    expect(avance(p('historia', 'editado'))).toBe(0.5);
    expect(avance(p('historia', 'grabado', { grabar: true }))).toBeCloseTo(1 / 3);
    expect(avance(p('carrusel', 'programado'))).toBeCloseTo(2 / 3);
    expect(avance(p('post', 'subido'))).toBe(1);
    // Todo grabado y las historias por hacer: no es un 50 %, sino lo que falta de verdad.
    const mes = [p('reel', 'grabado'), p('reel', 'grabado'), p('historia', 'pendiente'), p('historia', 'pendiente')];
    expect(calcularProgreso(mes).pctHecho).toBe(13);
  });

  it('filtra por cliente, tipo, estado y texto sin tildes', () => {
    expect(filtrarPiezas(ps, { ...FILTROS_VACIOS, clientes: ['b'] })).toHaveLength(2);
    expect(filtrarPiezas(ps, { ...FILTROS_VACIOS, tipos: ['historia'] })).toHaveLength(2);
    expect(filtrarPiezas(ps, { ...FILTROS_VACIOS, estados: ['subido', 'editado'] })).toHaveLength(2);
    expect(filtrarPiezas(ps, { ...FILTROS_VACIOS, texto: 'navidad' })).toHaveLength(1);
  });

  it('marca la fecha de subida al subir y la quita al volver atrás', () => {
    const p = conEstado(ps[0], 'subido', '2026-12-02');
    expect(p.subidoEn).toBe('2026-12-02');
    expect(conEstado(p, 'editado').subidoEn).toBeNull();
  });
});

describe('estados de cada tipo', () => {
  const p = (tipo: Pieza['tipo'], extra: Partial<Pieza> = {}) => nuevaPieza({ clienteId: 'c', mes: '2026-12', tipo, ...extra });

  it('reels, carruseles y publicaciones se programan; las historias no', () => {
    expect(estadosDe(p('reel'))).toEqual(['pendiente', 'grabado', 'editado', 'programado', 'subido']);
    expect(estadosDe(p('carrusel'))).toContain('programado');
    expect(estadosDe(p('historia', { grabar: true }))).toEqual(['pendiente', 'grabado', 'editado', 'subido']);
  });

  it('las historias que no se graban se saltan «grabado»', () => {
    expect(estadosDe(p('historia'))).toEqual(['pendiente', 'editado', 'subido']);
    // Si ya estaba en un estado que no le toca, se ofrecen todos para corregirlo.
    expect(estadosDe(p('historia', { estado: 'grabado' }))).toContain('grabado');
  });

  it('lo programado no está retrasado ni cuenta como subido', () => {
    const prog = p('reel', { estado: 'programado', fecha: '2026-12-01' });
    expect(estaRetrasada(prog, '2026-12-05')).toBe(false);
    expect(estaRetrasada(p('reel', { estado: 'editado', fecha: '2026-12-01' }), '2026-12-05')).toBe(true);
    const progreso = calcularProgreso([prog, p('reel', { estado: 'subido' }), p('reel')]);
    expect([progreso.subidas, progreso.programadas, progreso.editadas]).toEqual([1, 2, 2]);
  });

  it('al copiar el mes se mantiene si la historia se graba', () => {
    const [copia] = copiarMes([p('historia', { grabar: true })], '2027-01');
    expect(copia.grabar).toBe(true);
  });

  it('los reels se graban salvo que ya esté el contenido: entonces se saltan «grabado»', () => {
    expect(seGraba(p('reel'))).toBe(true);
    const yaHecho = p('reel', { noSeGraba: true });
    expect(seGraba(yaHecho)).toBe(false);
    expect(estadosDe(yaHecho)).toEqual(['pendiente', 'editado', 'programado', 'subido']);
    // Lo de las historias no afecta a los reels (en los guardados, grabar es false).
    expect(seGraba(p('reel', { grabar: false }))).toBe(true);
    const [copia] = copiarMes([yaHecho], '2027-01');
    expect(copia.noSeGraba).toBe(true);
  });

  it('decir que no se graba usa el campo de cada tipo y quita «grabado»', () => {
    expect(cambiosGrabar(p('reel'), false)).toEqual({ noSeGraba: true });
    expect(cambiosGrabar(p('reel', { estado: 'grabado' }), false)).toEqual({ noSeGraba: true, estado: 'pendiente' });
    expect(cambiosGrabar(p('reel', { noSeGraba: true }), true)).toEqual({ noSeGraba: false });
    expect(cambiosGrabar(p('historia'), true)).toEqual({ grabar: true });
    expect(cambiosGrabar(p('historia', { estado: 'grabado' }), false)).toEqual({ grabar: false, estado: 'pendiente' });
  });
});

describe('textoMovida', () => {
  it('dice a qué mes va si cambia de mes', () => {
    expect(textoMovida('2026-12', '2026-12-15')).toBe('Movida al mar 15 dic');
    expect(textoMovida('2026-12', '2027-01-02')).toBe('Movida al sáb 2 ene: ahora está en enero de 2027');
    expect(textoMovida('2027-02', '2027-01-31')).toBe('Movida al dom 31 ene: ahora está en enero');
  });
});
