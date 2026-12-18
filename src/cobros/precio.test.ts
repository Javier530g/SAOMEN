import { describe, expect, it } from 'vitest';
import { estadoPrecioInicial, fechaMasMeses, validarPrecio, type EstadoPrecio } from './Formularios';

const base = (e: Partial<EstadoPrecio>): EstadoPrecio => ({ total: '', iva: { pct: 0, incluido: false }, forma: 'unico', n: 3, inicio: '2026-12-15', filas: [], ...e });

describe('precio y plazos de un cobro', () => {
  it('el mismo día dentro de unos meses (o el último si el mes es más corto)', () => {
    expect(fechaMasMeses('2026-01-31', 1)).toBe('2026-02-28');
    expect(fechaMasMeses('2026-12-15', 2)).toBe('2027-02-15');
  });

  it('sin precio no hay cobro; con un precio mal escrito o a 0, avisa', () => {
    expect(validarPrecio(base({}), null)).toEqual({ plazos: null, error: null });
    expect(validarPrecio(base({ total: 'mil' }), null).error).toMatch(/euros/);
    expect(validarPrecio(base({ total: '0' }), null).error).toMatch(/0 €/);
  });

  it('mitad y mitad: hoy y al entregar (con la fecha de entrega si la hay)', () => {
    const { plazos } = validarPrecio(base({ total: '1801', forma: 'mitad' }), '2027-01-20');
    expect(plazos?.map((p) => [p.fecha, p.importe, p.alEntregar])).toEqual([
      ['2026-12-15', 90050, false],
      ['2027-01-20', 90050, true],
    ]);
    // Sin fecha de entrega, de momento un mes después.
    expect(validarPrecio(base({ total: '1800', forma: 'entrega' }), null).plazos?.[0].fecha).toBe('2027-01-15');
  });

  it('en plazos: reparte y los céntimos que sobran van al último', () => {
    const { plazos } = validarPrecio(base({ total: '100', forma: 'plazos', n: 3 }), null);
    expect(plazos?.map((p) => p.importe)).toEqual([3333, 3333, 3334]);
    expect(plazos?.map((p) => p.fecha)).toEqual(['2026-12-15', '2027-01-15', '2027-02-15']);
  });

  it('a mano: los plazos tienen que sumar el precio y no bajar de lo cobrado', () => {
    const cobrado = estadoPrecioInicial(
      [
        { id: 'a', fecha: '2026-11-05', importe: 150000, iva: 0, pagos: [{ fecha: '2026-11-06', importe: 150000, metodo: null }], facturado: true, alEntregar: false },
        { id: 'b', fecha: '2027-01-04', importe: 150000, iva: 0, pagos: [], facturado: false, alEntregar: true },
      ],
      'mitad',
      { pct: 21, incluido: false },
    );
    // Lo de antes, sin IVA: se queda sin IVA.
    expect(cobrado.iva).toEqual({ pct: 0, incluido: false });
    expect(cobrado.forma).toBe('medida');
    expect(cobrado.total).toBe('3000');
    expect(validarPrecio(cobrado, null).plazos?.length).toBe(2);
    expect(validarPrecio({ ...cobrado, total: '3500' }, null).error).toMatch(/suman 3\.000/);
    expect(validarPrecio({ ...cobrado, total: '1000' }, null).error).toMatch(/no puede ser menos/);
    const menos = { ...cobrado, filas: cobrado.filas.map((f) => (f.id === 'a' ? { ...f, importe: '1000' } : f)) };
    expect(validarPrecio({ ...menos, total: '2500' }, null).error).toMatch(/plazo 1/);
    // Quitar el precio con algo cobrado: no se puede.
    expect(validarPrecio({ ...cobrado, total: '' }, null).error).toMatch(/ponle precio/);
  });

  it('con IVA: se escribe sin IVA y se guarda lo que paga el cliente', () => {
    const { plazos } = validarPrecio(base({ total: '1000', forma: 'mitad', iva: { pct: 21, incluido: false } }), '2027-01-20');
    expect(plazos?.map((p) => [p.importe, p.iva])).toEqual([
      [60500, 21],
      [60500, 21],
    ]);
    // Con el IVA incluido, el precio es lo que paga.
    expect(validarPrecio(base({ total: '500', iva: { pct: 21, incluido: true } }), null).plazos?.map((p) => [p.importe, p.iva])).toEqual([[50000, 21]]);
  });

  it('al editar, se escribe como se puso', () => {
    const p = (importe: number, iva: number) => ({ id: 'a', fecha: '2026-12-01', importe, iva, pagos: [], facturado: false, alEntregar: false });
    const conIva = estadoPrecioInicial([p(36300, 21)], 'unico', { pct: 0, incluido: false });
    expect([conIva.total, conIva.iva]).toEqual(['300', { pct: 21, incluido: false }]);
    expect(validarPrecio(conIva, null).plazos?.[0].importe).toBe(36300);
    const incluido = estadoPrecioInicial([p(50000, 21)], 'unico', { pct: 0, incluido: false });
    expect([incluido.total, incluido.iva]).toEqual(['500', { pct: 21, incluido: true }]);
    // Uno nuevo: con el IVA de siempre.
    expect(estadoPrecioInicial([], 'unico', { pct: 21, incluido: false }).iva).toEqual({ pct: 21, incluido: false });
  });
});
