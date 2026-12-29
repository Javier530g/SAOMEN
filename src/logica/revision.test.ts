import { describe, expect, it } from 'vitest';
import type { Cliente, Cobro, Plan, Plazo } from '../modelo/tipos';
import {
  aplicarDecision,
  cambioDePlan,
  conIva,
  cuotaDePlan,
  cuotaDecidida,
  cuotaEn,
  cuotaFinal,
  cuotasPorRevisar,
  cubiertoPorPagos,
  esMarcador,
  ivaDePagos,
  ivaDelTrimestre,
  limiteTrimestre,
  marcarCobrado,
  mensualesPropios,
  plazosDe,
  resolverCobros,
} from './cobros';
import { cuentaIva, ivaCobradoDe } from './cuentaIva';

function cobro(c: Partial<Cobro> = {}): Cobro {
  return {
    id: 'c1',
    parte: 'redes',
    clienteId: 'r1',
    origen: 'manual',
    refId: null,
    concepto: 'Redes',
    mensual: false,
    plazos: [],
    tramos: [],
    dia: 1,
    planVisto: null,
    notas: '',
    creadoEn: '',
    actualizadoEn: '',
    ...c,
  };
}

const plazo = (id: string, fecha: string, importe: number, iva: number, pagos: [string, number][] = [], facturado = false): Plazo => ({
  id,
  fecha,
  importe,
  iva,
  pagos: pagos.map(([f, i]) => ({ fecha: f, importe: i, metodo: null })),
  facturado,
  alEntregar: false,
});

const cliente = (c: Partial<Cliente> = {}): Cliente => ({
  id: 'r1',
  nombreComercial: 'Bar Nou',
  sector: '',
  color: '#000000',
  planId: 'p1',
  responsable: null,
  activo: true,
  notas: '',
  creadoEn: '',
  ...c,
});
const plan = (precio: number | null, id = 'p1'): Plan => ({ id, nombre: id === 'p1' ? 'Básico' : 'Crecimiento', descripcion: '', periodo: 'mes', incluye: { publicaciones: 8, historias: 4 }, precio });

describe('IVA: hasta cuándo se paga', () => {
  it('si el día cae en fin de semana, el plazo acaba el lunes', () => {
    // 30 de enero de 2027 es sábado; el de 2028, domingo.
    expect(limiteTrimestre({ anio: 2026, n: 4 })).toBe('2027-02-01');
    expect(limiteTrimestre({ anio: 2027, n: 4 })).toBe('2028-01-31');
    // 20 de octubre de 2029 es sábado.
    expect(limiteTrimestre({ anio: 2029, n: 3 })).toBe('2029-10-22');
    // Entre semana, el de siempre.
    expect(limiteTrimestre({ anio: 2026, n: 1 })).toBe('2026-04-20');
    expect(limiteTrimestre({ anio: 2028, n: 2 })).toBe('2028-07-20');
    expect(limiteTrimestre({ anio: 2025, n: 4 })).toBe('2026-01-30');
  });
});

describe('IVA: lo pagado de más no cuenta', () => {
  const p = plazo('a', '2027-01-10', 12100, 21, [['2027-01-05', 10000], ['2027-01-08', 5000]]);

  it('cada pago cubre hasta lo que se debe', () => {
    expect(cubiertoPorPagos(p)).toEqual([10000, 2100]);
    expect(ivaDePagos(p).reduce((a, b) => a + b, 0)).toBe(2100);
  });

  it('la cuenta del IVA y lo cobrado cuadran', () => {
    const c = cobro({ plazos: [p] });
    expect(ivaCobradoDe([c])).toBe(2100);
    expect(cuentaIva([c], []).cobrado).toBe(2100);
  });
});

describe('IVA del trimestre: adelantos', () => {
  // 1.000 € + IVA que tocan en abril; la mitad se pagó en marzo.
  const c = cobro({ plazos: [plazo('a', '2027-04-10', 121000, 21, [['2027-03-15', 60500]])] });

  it('lo que se cobra antes de su fecha cuenta cuando se cobra', () => {
    const t1 = ivaDelTrimestre([c], { anio: 2027, n: 1 }, false);
    expect(t1.iva).toBe(10500);
    expect(t1.base).toBe(50000);
    expect(t1.sinCobrar).toBe(0);
  });

  it('y el resto, en su fecha, aunque aún no se haya cobrado', () => {
    const t2 = ivaDelTrimestre([c], { anio: 2027, n: 2 }, false);
    expect(t2.iva).toBe(10500);
    expect(t2.base).toBe(50000);
    // Esa otra mitad aún no ha llegado: hay que adelantar su IVA.
    expect(t2.sinCobrar).toBe(10500);
    expect(t2.sinFactura).toBe(10500);
  });

  it('entre los dos trimestres, el IVA justo (ni un céntimo de más)', () => {
    const t1 = ivaDelTrimestre([c], { anio: 2027, n: 1 }, false);
    const t2 = ivaDelTrimestre([c], { anio: 2027, n: 2 }, false);
    expect(t1.iva + t2.iva).toBe(21000);
  });

  it('una cuota adelantada de un mes que viene', () => {
    const m = cobro({ mensual: true, tramos: [{ desde: '2027-03', cuota: 36300, iva: 21 }] });
    // Se paga en marzo la cuota de mayo.
    const mayo = plazosDe(m, '2027-05').find((p) => p.id === 'mes-2027-05')!;
    const pagado = marcarCobrado(m, mayo, '2027-03-20');
    const t1 = ivaDelTrimestre([pagado], { anio: 2027, n: 1 }, false);
    // Marzo (su fecha) + mayo (adelantado).
    expect(t1.iva).toBe(6300 * 2);
    const t2 = ivaDelTrimestre([pagado], { anio: 2027, n: 2 }, false);
    // Abril y junio; mayo ya contó.
    expect(t2.iva).toBe(6300 * 2);
  });

  it('un presupuesto sin aceptar solo cuenta por lo cobrado', () => {
    const p = cobro({ plazos: [plazo('s', '2027-02-01', 60500, 21, [['2027-02-03', 30250]])] });
    const t1 = ivaDelTrimestre([], { anio: 2027, n: 1 }, false, [p]);
    expect(t1.iva).toBe(5250);
    expect(t1.sinCobrar).toBe(0);
  });
});

describe('IVA del trimestre: criterio de caja', () => {
  // 500 € + IVA de marzo de 2026: 300 € llegan en mayo de 2027, y lo demás nunca.
  const c = cobro({ plazos: [plazo('a', '2026-03-10', 60500, 21, [['2027-05-02', 30000], ['2028-02-01', 30500]])] });

  it('cuenta lo que llega, cuando llega', () => {
    expect(ivaDelTrimestre([c], { anio: 2026, n: 1 }, true).iva).toBe(0);
    const q2 = ivaDelTrimestre([c], { anio: 2027, n: 2 }, true);
    expect(q2.iva).toBe(5207);
    expect(q2.base).toBe(30000 - 5207);
  });

  it('lo que el 31 de diciembre del año siguiente no ha llegado, cuenta ese día', () => {
    const q4 = ivaDelTrimestre([c], { anio: 2027, n: 4 }, true);
    expect(q4.iva).toBe(10500 - 5207);
    // Lo de febrero de 2028 ya contó en 2027.
    expect(ivaDelTrimestre([c], { anio: 2028, n: 1 }, true).iva).toBe(0);
  });

  it('y en total, el IVA justo', () => {
    const suma = [
      ivaDelTrimestre([c], { anio: 2027, n: 2 }, true).iva,
      ivaDelTrimestre([c], { anio: 2027, n: 4 }, true).iva,
    ].reduce((a, b) => a + b, 0);
    expect(suma).toBe(10500);
  });
});

describe('Cuotas de plan', () => {
  it('«no cobrarle» deja una cuota vacía que no se enseña', () => {
    const [cambio] = cuotasPorRevisar([cliente()], [plan(30000)], []);
    const vacia = aplicarDecision(cambio, { tipo: 'mantener' });
    expect(esMarcador(vacia)).toBe(true);
    expect(resolverCobros([vacia], () => undefined).vivos).toEqual([]);
    // Ya no pregunta.
    expect(cuotasPorRevisar([cliente()], [plan(30000)], [vacia])).toEqual([]);
  });

  it('una cuota que se dejó de cobrar con algo cobrado sí se enseña', () => {
    const [cambio] = cuotasPorRevisar([cliente()], [plan(30000)], []);
    const c = aplicarDecision(cambio, { tipo: 'cambiar', desde: '2026-10', iva: 21 });
    const cobrada = marcarCobrado(c, plazosDe(c, '2026-10')[0], '2026-10-01');
    const parada = aplicarDecision({ ...cambio, cobro: cobrada }, { tipo: 'nada', desde: '2026-11' });
    expect(cuotaFinal(parada)).toBe(0);
    expect(cuotaEn(parada, '2026-10')).toBe(36300);
    expect(esMarcador(parada)).toBe(false);
  });

  it('dejar de cobrar desde un mes', () => {
    const [cambio] = cuotasPorRevisar([cliente()], [plan(30000)], []);
    const c = aplicarDecision(cambio, { tipo: 'cambiar', desde: '2026-10', iva: 21 });
    const [otra] = cuotasPorRevisar([cliente()], [plan(33000)], [c]);
    const parada = aplicarDecision(otra, { tipo: 'nada', desde: '2027-01' });
    expect(cuotaEn(parada, '2026-12')).toBe(36300);
    expect(cuotaEn(parada, '2027-01')).toBe(0);
    expect(cuotaDecidida(otra, { tipo: 'nada', desde: '2027-01' })).toBe(0);
  });

  it('un cobro mensual hecho a mano pasa a ser su cuota, con lo cobrado', () => {
    const manual = marcarCobrado(
      cobro({ id: 'm1', mensual: true, tramos: [{ desde: '2026-09', cuota: 25000, iva: 0 }] }),
      plazo('mes-2026-09', '2026-09-01', 25000, 0),
      '2026-09-02',
    );
    expect(mensualesPropios([manual], 'r1')).toHaveLength(1);
    const [cambio] = cuotasPorRevisar([cliente()], [plan(30000)], [manual]);
    expect(cambio.cobro).toBeNull();
    // Se queda con lo que paga y desde enero pasa al precio del plan + IVA.
    const cuota = aplicarDecision(cambio, { tipo: 'cambiar', desde: '2027-01', iva: 21 }, manual);
    expect(cuota.id).toBe('m1');
    expect(cuota.origen).toBe('plan');
    expect(cuotaEn(cuota, '2026-12')).toBe(25000);
    expect(cuotaEn(cuota, '2027-01')).toBe(36300);
    expect(cuota.plazos.find((p) => p.id === 'mes-2026-09')?.pagos).toHaveLength(1);
    // Ya no es «suyo» (no se sumaría) y no pregunta más.
    expect(mensualesPropios([cuota], 'r1')).toHaveLength(0);
    expect(cuotasPorRevisar([cliente()], [plan(30000)], [cuota])).toEqual([]);
    expect(cuotaDecidida(cambio, { tipo: 'mantener' }, cuotaFinal(manual))).toBe(25000);
  });

  it('si hay dos cuotas de plan, cuenta la que tiene algo', () => {
    const vacia = cobro({ id: 'plan-r1', origen: 'plan', mensual: true, planVisto: { planId: 'p1', precio: 30000, activo: true } });
    const llena = cobro({ id: 'm1', origen: 'plan', mensual: true, tramos: [{ desde: '2026-09', cuota: 25000, iva: 0 }], planVisto: { planId: 'p1', precio: 30000, activo: true } });
    expect(cuotaDePlan([vacia, llena], 'r1')?.id).toBe('m1');
    expect(cuotaDePlan([llena, vacia], 'r1')?.id).toBe('m1');
  });

  it('cambiar de plan: lo que paga ahora y lo que tocaría con el nuevo', () => {
    const [cambio] = cuotasPorRevisar([cliente()], [plan(30000)], []);
    const c = aplicarDecision(cambio, { tipo: 'cambiar', desde: '2026-10', iva: 21 });
    const nuevo = cambioDePlan(cliente(), plan(45000, 'p2'), [c]);
    expect(nuevo.cliente.planId).toBe('p2');
    expect(nuevo.actual).toBe(36300);
    expect(nuevo.nueva).toBe(45000);
    const despues = aplicarDecision(nuevo, { tipo: 'cambiar', desde: '2027-01', iva: 21 });
    expect(cuotaEn(despues, '2026-12')).toBe(36300);
    expect(cuotaEn(despues, '2027-01')).toBe(conIva(45000, 21));
    // Con el cliente ya en el plan nuevo, no queda nada por revisar.
    expect(cuotasPorRevisar([nuevo.cliente], [plan(30000), plan(45000, 'p2')], [despues])).toEqual([]);
    // Sin plan: no tocaría nada.
    expect(cambioDePlan(cliente(), undefined, [c]).nueva).toBe(0);
  });
});
