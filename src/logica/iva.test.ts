import { describe, expect, it } from 'vitest';
import type { Cliente, Cobro, Plan, Plazo } from '../modelo/tipos';
import {
  aplicarDecision,
  baseDe,
  cambiarCuota,
  conIva,
  cuotaEn,
  cuotaFinal,
  cuotasPorRevisar,
  desgloseIva,
  escritoDe,
  ivaDelTrimestre,
  ivaDentro,
  ivaEn,
  ivaFinal,
  limiteTrimestre,
  marcarCobrado,
  modoDe,
  pagaLoMismo,
  pendienteDe,
  plazosDe,
  resumenCobro,
  totalEscrito,
  trimestreAnterior,
  trimestreDe,
} from './cobros';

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

const plazo = (id: string, fecha: string, importe: number, iva: number, pagado = 0, facturado = false): Plazo => ({
  id,
  fecha,
  importe,
  iva,
  pagos: pagado ? [{ fecha, importe: pagado, metodo: null }] : [],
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
const plan = (precio: number | null): Plan => ({ id: 'p1', nombre: 'Crecimiento', descripcion: '', periodo: 'semana', incluye: { publicaciones: 2, historias: 2 }, precio });

describe('IVA: cuentas', () => {
  it('300 € + 21 % son 363 €, y de 363 € con IVA salen otra vez 300 €', () => {
    expect(conIva(30000, 21)).toBe(36300);
    expect(baseDe(36300, 21)).toBe(30000);
    expect(ivaDentro(36300, 21)).toBe(6300);
    expect(conIva(30000, 0)).toBe(30000);
    expect(baseDe(30000, 0)).toBe(30000);
  });

  it('cualquier precio sin IVA vuelve a salir igual después de sumarle el IVA (sin perder céntimos)', () => {
    for (const pct of [21, 10, 4]) {
      for (let b = 0; b <= 300000; b += 7) expect(baseDe(conIva(b, pct), pct)).toBe(b);
    }
  });

  it('se escribe sin IVA (se suma), con el IVA incluido o sin IVA', () => {
    expect(totalEscrito(30000, { pct: 21, incluido: false })).toBe(36300);
    expect(totalEscrito(50000, { pct: 21, incluido: true })).toBe(50000);
    expect(totalEscrito(30000, { pct: 0, incluido: false })).toBe(30000);
    expect(escritoDe(36300, { pct: 21, incluido: false })).toBe(30000);
    expect(escritoDe(50000, { pct: 21, incluido: true })).toBe(50000);
  });

  it('al editar, adivina cómo se escribió: 500 € con IVA incluido, o 300 € + IVA', () => {
    expect(modoDe(50000, 21)).toEqual({ pct: 21, incluido: true });
    expect(modoDe(36300, 21)).toEqual({ pct: 21, incluido: false });
    expect(modoDe(121000, 21)).toEqual({ pct: 21, incluido: false });
    expect(modoDe(30000, 0)).toEqual({ pct: 0, incluido: false });
  });

  it('desglose', () => {
    expect(desgloseIva(36300, 21)?.replace(/\s/g, ' ')).toBe('300 € + 63 € de IVA');
    expect(desgloseIva(30000, 0)).toBeNull();
  });
});

describe('IVA: cuotas', () => {
  // Un cliente que pagaba 250 € sin IVA desde octubre, con octubre a diciembre cobrados.
  const antiguo = () => {
    let c = cobro({ mensual: true, tramos: [{ desde: '2026-10', cuota: 25000, iva: 0 }] });
    for (const m of ['2026-10', '2026-11', '2026-12']) {
      const p = plazosDe(c, m).find((x) => x.id === `mes-${m}`)!;
      c = marcarCobrado(c, p, `${m}-01`);
    }
    return c;
  };

  it('subirle el precio con IVA desde febrero no toca lo de antes ni lo cobrado', () => {
    const c = cambiarCuota(antiguo(), '2027-02', conIva(27000, 21), 21);
    expect(c.tramos).toEqual([
      { desde: '2026-10', cuota: 25000, iva: 0 },
      { desde: '2027-02', cuota: 32670, iva: 21 },
    ]);
    const ps = plazosDe(c, '2027-03');
    const de = (m: string) => ps.find((p) => p.id === `mes-${m}`)!;
    expect(de('2026-12')).toMatchObject({ importe: 25000, iva: 0 });
    expect(pendienteDe(de('2026-12'))).toBe(0);
    expect(de('2027-01')).toMatchObject({ importe: 25000, iva: 0 });
    expect(de('2027-02')).toMatchObject({ importe: 32670, iva: 21 });
    expect(ivaEn(c, '2027-01')).toBe(0);
    expect(ivaFinal(c)).toBe(21);
  });

  it('el mismo importe con otro IVA también es un cambio', () => {
    const c = cambiarCuota(cobro({ mensual: true, tramos: [{ desde: '2026-10', cuota: 30000, iva: 0 }] }), '2027-01', 30000, 21);
    expect(c.tramos).toHaveLength(2);
    expect(cuotaEn(c, '2027-01')).toBe(30000);
    expect(ivaEn(c, '2027-01')).toBe(21);
    // Dejar de cobrar no lleva IVA.
    expect(cambiarCuota(c, '2027-03', 0, 21).tramos.at(-1)).toEqual({ desde: '2027-03', cuota: 0, iva: 0 });
  });

  it('lo que se debe es lo de con IVA', () => {
    const c = cobro({ plazos: [plazo('a', '2026-12-01', 36300, 21)] });
    expect(resumenCobro(c, '2026-12-17')).toMatchObject({ total: 36300, pendiente: 36300 });
  });
});

describe('IVA: precio de un plan', () => {
  it('a un cliente sin cuota se le puede poner otro precio (la subida pequeña de los de siempre)', () => {
    const cambio = cuotasPorRevisar([cliente()], [plan(30000)], [])[0];
    expect(cambio.nueva).toBe(30000);
    const c = aplicarDecision(cambio, { tipo: 'otro', desde: '2027-02', cuota: conIva(27000, 21), iva: 21 });
    expect(cuotaFinal(c)).toBe(32670);
    expect(ivaFinal(c)).toBe(21);
    // Ya está decidido: no vuelve a preguntar.
    expect(cuotasPorRevisar([cliente()], [plan(30000)], [c])).toHaveLength(0);
  });

  it('pasar al precio del plan le suma el IVA elegido', () => {
    const cambio = cuotasPorRevisar([cliente()], [plan(30000)], [])[0];
    expect(cuotaFinal(aplicarDecision(cambio, { tipo: 'cambiar', desde: '2027-01', iva: 21 }))).toBe(36300);
    expect(cuotaFinal(aplicarDecision(cambio, { tipo: 'cambiar', desde: '2027-01', iva: 0 }))).toBe(30000);
  });

  it('paga lo mismo si su cuota es la del plan con su IVA', () => {
    const conIva21 = cobro({ id: 'plan-r1', origen: 'plan', mensual: true, tramos: [{ desde: '2026-10', cuota: 36300, iva: 21 }] });
    const sinIva = cobro({ id: 'plan-r1', origen: 'plan', mensual: true, tramos: [{ desde: '2026-10', cuota: 30000, iva: 0 }] });
    expect(pagaLoMismo(cuotasPorRevisar([cliente()], [plan(30000)], [conIva21])[0])).toBe(true);
    expect(pagaLoMismo(cuotasPorRevisar([cliente()], [plan(30000)], [sinIva])[0])).toBe(true);
    expect(pagaLoMismo(cuotasPorRevisar([cliente()], [plan(35000)], [conIva21])[0])).toBe(false);
  });
});

describe('IVA: trimestres', () => {
  it('cuál es y hasta cuándo se paga', () => {
    expect(trimestreDe('2026-12-17')).toEqual({ anio: 2026, n: 4 });
    expect(trimestreDe('2027-04-01')).toEqual({ anio: 2027, n: 2 });
    expect(trimestreAnterior({ anio: 2027, n: 1 })).toEqual({ anio: 2026, n: 4 });
    expect(limiteTrimestre({ anio: 2026, n: 4 })).toBe('2027-01-30');
    expect(limiteTrimestre({ anio: 2027, n: 1 })).toBe('2027-04-20');
    expect(limiteTrimestre({ anio: 2027, n: 3 })).toBe('2027-10-20');
  });

  const cobros = () => [
    // 300 € + IVA al mes desde enero: el de enero ya cobrado.
    (() => {
      const c = cobro({ id: 'm', mensual: true, tramos: [{ desde: '2027-01', cuota: 36300, iva: 21 }] });
      return marcarCobrado(c, plazosDe(c, '2027-01')[0], '2027-01-03');
    })(),
    // 1.000 € + IVA en febrero, con factura.
    cobro({ id: 'u', plazos: [plazo('a', '2027-02-10', 121000, 21, 0, true)] }),
    // Lo de antes, sin IVA: no cuenta.
    cobro({ id: 'v', plazos: [plazo('b', '2027-02-10', 50000, 0, 50000)] }),
    // Otro trimestre.
    cobro({ id: 'w', plazos: [plazo('c', '2027-04-02', 12100, 21)] }),
  ];

  it('al facturar: el IVA de lo de esos meses, se haya cobrado o no', () => {
    const r = ivaDelTrimestre(cobros(), { anio: 2027, n: 1 }, false);
    expect(r.iva).toBe(6300 * 3 + 21000);
    expect(r.base).toBe(30000 * 3 + 100000);
    // Las cuotas no tienen la factura marcada.
    expect(r.sinFactura).toBe(6300 * 3);
    expect(r.plazos).toBe(4);
  });

  it('con criterio de caja: el IVA de lo que ha llegado', () => {
    const r = ivaDelTrimestre(cobros(), { anio: 2027, n: 1 }, true);
    expect(r.iva).toBe(6300);
    expect(r.base).toBe(30000);
  });

  it('sin nada con IVA, 0', () => {
    expect(ivaDelTrimestre([cobro({ plazos: [plazo('b', '2026-11-10', 50000, 0)] })], { anio: 2026, n: 4 }, false).iva).toBe(0);
  });
});
