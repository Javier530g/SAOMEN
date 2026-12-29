import { describe, expect, it } from 'vitest';
import type { Cobro, Plazo, TraspasoIva } from '../modelo/tipos';
import { normalizarDatos } from '../datos/migraciones';
import { ivaDentro, marcarCobrado, plazosDe, registrarPago } from './cobros';
import { clavePago, cuentaIva, ivaCobradoDe, ivaDePagos, ivaQueLlega, pagosPorPasar } from './cuentaIva';

function cobro(c: Partial<Cobro> = {}): Cobro {
  return {
    id: 'c1',
    parte: 'web',
    clienteId: 'w1',
    origen: 'manual',
    refId: null,
    concepto: 'Web',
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

const plazo = (id: string, fecha: string, importe: number, iva: number, pagos: [string, number][] = []): Plazo => ({
  id,
  fecha,
  importe,
  iva,
  pagos: pagos.map(([f, i]) => ({ fecha: f, importe: i, metodo: null })),
  facturado: false,
  alEntregar: false,
});

const traspaso = (importe: number, fecha = '2026-12-20'): TraspasoIva => ({ id: `t${importe}`, fecha, importe, creadoEn: '', actualizadoEn: '' });

describe('Cuenta del IVA', () => {
  it('parte cada pago: lo vuestro y el IVA', () => {
    // 363 € con el 21 % dentro: 300 vuestros y 63 de IVA.
    expect(ivaDePagos(plazo('a', '2026-12-01', 36300, 21, [['2026-12-01', 36300]]))).toEqual([6300]);
    expect(ivaDePagos(plazo('a', '2026-12-01', 30000, 0, [['2026-12-01', 30000]]))).toEqual([0]);
  });

  it('los pagos a medias suman justo el IVA de todo, sin céntimos sueltos', () => {
    const p = plazo('a', '2026-12-01', 10000, 21, [
      ['2026-12-01', 3333],
      ['2026-12-05', 3333],
      ['2026-12-09', 3334],
    ]);
    const ivas = ivaDePagos(p);
    expect(ivas.reduce((a, b) => a + b, 0)).toBe(ivaDentro(10000, 21));
    for (const x of ivas) expect(x).toBeGreaterThan(0);
  });

  it('lo que falta pasar es el IVA cobrado menos lo pasado; lo pasado cubre primero lo más viejo', () => {
    const cobros = [
      cobro({ id: 'a', plazos: [plazo('p1', '2026-11-01', 12100, 21, [['2026-11-03', 12100]])] }),
      cobro({ id: 'b', plazos: [plazo('p1', '2026-12-01', 36300, 21, [['2026-12-02', 36300]]), plazo('p2', '2027-01-01', 36300, 21)] }),
      // Lo de antes, sin IVA: todo vuestro.
      cobro({ id: 'c', plazos: [plazo('p1', '2026-10-01', 50000, 0, [['2026-10-01', 50000]])] }),
    ];
    const sin = cuentaIva(cobros, []);
    expect(sin.cobrado).toBe(2100 + 6300);
    expect(sin.porPasar).toBe(8400);
    expect(sin.pagos.map((x) => x.cobroId)).toEqual(['a', 'b']);

    const r = cuentaIva(cobros, [traspaso(3000)]);
    expect(r.pasado).toBe(3000);
    expect(r.porPasar).toBe(5400);
    expect(r.porClave.get(clavePago('a', 'p1', 0))?.pasado).toBe(2100);
    expect(r.porClave.get(clavePago('b', 'p1', 0))?.pasado).toBe(900);
    expect(pagosPorPasar(r).map((x) => x.cobroId)).toEqual(['b']);

    const todo = cuentaIva(cobros, [traspaso(3000), traspaso(5400)]);
    expect(todo.porPasar).toBe(0);
    expect(pagosPorPasar(todo)).toEqual([]);
  });

  it('si se quita un pago después de pasar su IVA, se ve que se ha pasado de más', () => {
    const r = cuentaIva([cobro({ plazos: [plazo('p1', '2026-12-01', 36300, 21)] })], [traspaso(6300)]);
    expect(r.cobrado).toBe(0);
    expect(r.porPasar).toBe(-6300);
  });

  it('cuenta las cuotas mensuales con IVA cobradas', () => {
    const c = cobro({ id: 'plan-r1', parte: 'redes', clienteId: 'r1', origen: 'plan', mensual: true, tramos: [{ desde: '2026-11', cuota: 24200, iva: 21 }] });
    const [nov] = plazosDe(c, '2026-11');
    const cobrado = marcarCobrado(c, nov, '2026-11-05');
    expect(cuentaIva([cobrado], []).porPasar).toBe(4200);
    expect(ivaQueLlega(c, cobrado)).toBe(4200);
  });

  it('al apuntar un pago que cubre varios plazos, dice todo el IVA que llega', () => {
    const c = cobro({ plazos: [plazo('p1', '2026-12-01', 12100, 21), plazo('p2', '2027-01-01', 12100, 21)] });
    const r = registrarPago(c, 24200, '2026-12-10', null);
    expect(ivaQueLlega(c, r.cobro)).toBe(4200);
    expect(ivaCobradoDe([r.cobro])).toBe(4200);
  });

  it('los traspasos se guardan y se limpian al cargar', () => {
    const d = normalizarDatos({ traspasosIva: [{ id: 't1', fecha: '2026-12-20', importe: 6300 }, { id: 't2', fecha: 'mal', importe: 100 }, { id: 't3', fecha: '2026-12-20', importe: 0 }] });
    expect(d.traspasosIva.map((t) => t.id)).toEqual(['t1']);
    expect(normalizarDatos({}).traspasosIva).toEqual([]);
  });
});
