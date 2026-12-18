import { describe, expect, it } from 'vitest';
import type { Cliente, ClienteWeb, Cobro, Plan, Plazo } from '../modelo/tipos';
import { normalizarDatos } from '../datos/migraciones';
import {
  ajustarTotal,
  alAceptarProyecto,
  alBorrarOrigen,
  alEntregarProyecto,
  aplicarDecision,
  cambiarCuota,
  centimosDeTexto,
  claveCliente,
  claveDeCobro,
  comoGuardado,
  clientesDeCobros,
  aniosDeCuotas,
  conCuotas,
  conImporteDelMes,
  conMarcas,
  conPlazo,
  cuotaEn,
  cuotaFinal,
  cuotasDelAnio,
  cuotasPorRevisar,
  deClave,
  desmarcarCobrado,
  estadoPlazo,
  eurosCortos,
  fechaCuota,
  formatoEuros,
  marcarCobrado,
  mesConImportePropio,
  moverPago,
  noSeCobra,
  nombrePlazo,
  pendienteDe,
  plazosDe,
  porMeses,
  registrarPago,
  repartir,
  resolverCobros,
  resumenCobro,
  sinPagos,
  sinFactura,
  textoDeCentimos,
  todosLosPlazos,
  totales,
} from './cobros';

const plazo = (id: string, fecha: string, euros: number, pagado = 0, alEntregar = false): Plazo => ({
  id,
  fecha,
  importe: euros * 100,
  iva: 0,
  pagos: pagado ? [{ fecha, importe: pagado * 100, metodo: null }] : [],
  facturado: false,
  alEntregar,
});

function cobro(c: Partial<Cobro> = {}): Cobro {
  return {
    id: 'c1',
    parte: 'web',
    clienteId: 'w1',
    origen: 'manual',
    refId: null,
    concepto: 'Web nueva',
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

const mensual = (c: Partial<Cobro> = {}) =>
  cobro({ id: 'plan-r1', parte: 'redes', clienteId: 'r1', origen: 'plan', concepto: '', mensual: true, tramos: [{ desde: '2026-10', cuota: 30000, iva: 0 }], dia: 5, ...c });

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
const plan = (precio: number | null, id = 'p1'): Plan => ({ id, nombre: 'Crecimiento', descripcion: '', periodo: 'semana', incluye: { publicaciones: 2, historias: 2 }, precio });

describe('euros', () => {
  it('se escriben a la española, con el € pegado', () => {
    expect(formatoEuros(120000)).toBe('1.200 €');
    expect(formatoEuros(120050)).toBe('1.200,50 €');
    expect(formatoEuros(5)).toBe('0,05 €');
    expect(formatoEuros(123456789)).toBe('1.234.567,89 €');
    expect(formatoEuros(-3000)).toBe('−30 €');
  });

  it('las cifras grandes se acortan', () => {
    expect(eurosCortos(999949)).toBe('9.999 €');
    expect(eurosCortos(1234500)).toBe('12,3 mil €');
    expect(eurosCortos(2000000)).toBe('20 mil €');
  });

  it('se leen de lo que se escribe', () => {
    expect(centimosDeTexto('1200')).toBe(120000);
    expect(centimosDeTexto('1.200')).toBe(120000);
    expect(centimosDeTexto('1.200,50')).toBe(120050);
    expect(centimosDeTexto('1200,5')).toBe(120050);
    expect(centimosDeTexto('12.50')).toBe(1250);
    expect(centimosDeTexto(' 300 € ')).toBe(30000);
    expect(centimosDeTexto('0')).toBe(0);
    expect(centimosDeTexto('')).toBeNull();
    expect(centimosDeTexto('abc')).toBeNull();
    expect(centimosDeTexto('-5')).toBeNull();
    expect(centimosDeTexto('1,234,56')).toBeNull();
    expect(textoDeCentimos(120050)).toBe('1200,50');
    expect(textoDeCentimos(30000)).toBe('300');
    expect(textoDeCentimos(null)).toBe('');
  });

  it('se reparten sin perder céntimos', () => {
    expect(repartir(100000, 3)).toEqual([33333, 33333, 33334]);
    expect(repartir(100000, 1)).toEqual([100000]);
    expect(repartir(100000, 0)).toEqual([100000]);
    expect(repartir(100001, 2).reduce((a, b) => a + b)).toBe(100001);
  });
});

describe('plazos puntuales', () => {
  const c = cobro({ plazos: [plazo('b', '2027-01-15', 600), plazo('a', '2026-12-01', 600, 200)] });

  it('salen por fecha, con lo que falta de cada uno', () => {
    const ps = plazosDe(c, '2026-12');
    expect(ps.map((p) => p.id)).toEqual(['a', 'b']);
    expect(pendienteDe(ps[0])).toBe(40000);
  });

  it('el estado depende de hoy', () => {
    const [a, b] = plazosDe(c, '2026-12');
    expect(estadoPlazo(a, '2026-12-15')).toBe('retrasado');
    expect(estadoPlazo(b, '2027-01-15')).toBe('hoy');
    expect(estadoPlazo(b, '2026-12-15')).toBe('pendiente');
    expect(estadoPlazo(marcarCobrado(c, a, '2026-12-15').plazos[0], '2026-12-15')).toBe('cobrado');
  });

  it('marcar cobrado apunta lo que faltaba, y desmarcar lo quita', () => {
    const [a] = plazosDe(c, '2026-12');
    const hecho = marcarCobrado(c, a, '2026-12-15', 'bizum');
    const pa = hecho.plazos.find((p) => p.id === 'a')!;
    expect(pa.pagos.map((p) => p.importe)).toEqual([20000, 40000]);
    expect(pa.pagos[1]).toEqual({ fecha: '2026-12-15', importe: 40000, metodo: 'bizum' });
    expect(marcarCobrado(hecho, pa, '2026-12-16')).toBe(hecho);
    expect(desmarcarCobrado(hecho, pa).plazos.find((p) => p.id === 'a')!.pagos).toEqual([]);
  });

  it('el resumen cuenta lo acordado, lo cobrado y lo retrasado', () => {
    const r = resumenCobro(c, '2026-12-15');
    expect(r).toMatchObject({ total: 120000, cobrado: 20000, pendiente: 100000, retrasado: 40000, deMas: 0, terminado: false });
    expect(r.siguiente?.id).toBe('a');
    const todo = registrarPago(c, 100000, '2026-12-20', 'transferencia').cobro;
    expect(resumenCobro(todo, '2026-12-20')).toMatchObject({ pendiente: 0, terminado: true, siguiente: null });
  });

  it('un pago se reparte por orden de vencimiento y avisa si sobra', () => {
    const { cobro: r, sobra } = registrarPago(c, 70000, '2026-12-20', 'transferencia');
    expect(sobra).toBe(0);
    const [a, b] = plazosDe(r, '2027-01');
    expect(pendienteDe(a)).toBe(0);
    expect(pendienteDe(b)).toBe(30000);
    expect(b.pagos).toEqual([{ fecha: '2026-12-20', importe: 30000, metodo: 'transferencia' }]);
    expect(registrarPago(c, 150000, '2026-12-20', null).sobra).toBe(50000);
  });

  it('cambiar el total no toca lo cobrado', () => {
    const ps = [plazo('a', '2026-12-01', 600, 600), plazo('b', '2027-01-15', 600, 100)];
    expect(ajustarTotal(ps, 150000).plazos.map((p) => p.importe)).toEqual([60000, 90000]);
    expect(ajustarTotal(ps, 80000)).toMatchObject({ deMas: 0 });
    expect(ajustarTotal(ps, 80000).plazos.map((p) => p.importe)).toEqual([60000, 20000]);
    // No puede bajar de lo cobrado (700 €): avisa de lo que se ha cobrado de más.
    const bajo = ajustarTotal(ps, 50000);
    expect(bajo.plazos.map((p) => p.importe)).toEqual([60000, 10000]);
    expect(bajo.deMas).toBe(20000);
    // Todo cobrado y sube: lo que falta va al último.
    expect(ajustarTotal([plazo('a', '2026-12-01', 600, 600)], 70000).plazos[0].importe).toBe(70000);
  });
});

describe('cuotas mensuales', () => {
  it('una cuota por mes, el día elegido (o el último del mes)', () => {
    const c = mensual({ dia: 31 });
    expect(plazosDe(c, '2026-12').map((p) => p.fecha)).toEqual(['2026-10-31', '2026-11-30', '2026-12-31']);
    expect(fechaCuota('2027-02', 30)).toBe('2027-02-28');
    expect(plazosDe(mensual({ tramos: [{ desde: '2027-03', cuota: 100, iva: 0 }] }), '2026-12')).toEqual([]);
    expect(plazosDe(mensual({ tramos: [] }), '2026-12')).toEqual([]);
  });

  it('el precio puede cambiar y dejar de cobrarse (0)', () => {
    const c = mensual({ tramos: [{ desde: '2026-10', cuota: 30000, iva: 0 }, { desde: '2027-01', cuota: 35000, iva: 0 }, { desde: '2027-03', cuota: 0, iva: 0 }] });
    expect(plazosDe(c, '2027-06').map((p) => `${p.fecha}:${p.importe / 100}`)).toEqual([
      '2026-10-05:300',
      '2026-11-05:300',
      '2026-12-05:300',
      '2027-01-05:350',
      '2027-02-05:350',
    ]);
    expect(cuotaEn(c, '2026-09')).toBe(0);
    expect(cuotaEn(c, '2027-02')).toBe(35000);
    expect(cuotaFinal(c)).toBe(0);
    expect(resumenCobro(c, '2027-04-10').terminado).toBe(false);
    const pagado = registrarPago(c, 30000 * 3 + 35000 * 2, '2027-03-01', null).cobro;
    expect(resumenCobro(pagado, '2027-04-10')).toMatchObject({ pendiente: 0, terminado: true });
    // Con la baja programada pero aún por llegar, no está terminado.
    expect(resumenCobro(pagado, '2027-02-10').terminado).toBe(false);
  });

  it('cambiar la cuota desde un mes sustituye lo programado después y revalúa lo apuntado', () => {
    const base = mensual({ tramos: [{ desde: '2026-10', cuota: 30000, iva: 0 }, { desde: '2027-03', cuota: 40000, iva: 0 }] });
    const pagadoEnero = marcarCobrado(base, plazosDe(base, '2027-01').at(-1)!, '2027-01-05');
    const c = cambiarCuota(pagadoEnero, '2027-01', 35000, 0);
    expect(c.tramos).toEqual([
      { desde: '2026-10', cuota: 30000, iva: 0 },
      { desde: '2027-01', cuota: 35000, iva: 0 },
    ]);
    // Enero estaba pagado a 300: ahora vale 350 y faltan 50.
    const enero = plazosDe(c, '2027-01').at(-1)!;
    expect(enero.importe).toBe(35000);
    expect(pendienteDe(enero)).toBe(5000);
    // Mismo precio que antes: no se apunta un cambio.
    expect(cambiarCuota(mensual(), '2027-01', 30000, 0).tramos).toEqual([{ desde: '2026-10', cuota: 30000, iva: 0 }]);
    // Dejar de cobrar.
    expect(cuotaFinal(cambiarCuota(mensual(), '2027-01', 0, 0))).toBe(0);
  });

  it('con otro día de cobro, las cuotas ya apuntadas vencen el día nuevo', () => {
    const c = mensual();
    const [oct] = plazosDe(c, '2026-12');
    const facturada = conPlazo(c, { ...oct, facturado: true });
    const otroDia = conCuotas(facturada, facturada.tramos, 31);
    expect(otroDia.dia).toBe(31);
    // Octubre tiene 31 días; noviembre, 30.
    expect(plazosDe(otroDia, '2026-11').map((p) => p.fecha)).toEqual(['2026-10-31', '2026-11-30']);
    expect(otroDia.plazos[0].facturado).toBe(true);
  });

  it('un mes que deja de cobrarse con algo pagado se queda en lo pagado (no sale como deuda)', () => {
    const c = mensual();
    const [oct] = plazosDe(c, '2026-12');
    const medio = conPlazo(c, { ...oct, pagos: [{ fecha: '2026-10-05', importe: 10000, metodo: null }] });
    const sinOctubre = conCuotas(medio, [{ desde: '2026-11', cuota: 30000, iva: 0 }], 1);
    const octubre = plazosDe(sinOctubre, '2026-12').find((p) => p.id === 'mes-2026-10')!;
    expect(octubre.importe).toBe(10000);
    expect(pendienteDe(octubre)).toBe(0);
  });

  it('«próximo» es lo siguiente que aún no ha vencido; «siguiente», lo primero sin cobrar', () => {
    const c = cobro({ plazos: [plazo('a', '2026-12-01', 100), plazo('b', '2027-01-15', 100)] });
    const r = resumenCobro(c, '2026-12-15');
    expect(r.siguiente?.id).toBe('a');
    expect(r.proximo?.id).toBe('b');
  });

  it('solo se guardan los meses con algo; al desmarcar, el mes vuelve a calcularse', () => {
    const c = mensual();
    const [oct] = plazosDe(c, '2026-12');
    const hecho = marcarCobrado(c, oct, '2026-10-05');
    expect(hecho.plazos.map((p) => p.id)).toEqual(['mes-2026-10']);
    expect(plazosDe(hecho, '2026-12')).toHaveLength(3);
    expect(desmarcarCobrado(hecho, hecho.plazos[0]).plazos).toEqual([]);
    expect(conPlazo(c, { ...oct, facturado: true }).plazos).toHaveLength(1);
  });

  it('lo cobrado de meses que ya no tocan no se pierde', () => {
    const c = marcarCobrado(mensual(), plazosDe(mensual(), '2026-12')[0], '2026-10-05');
    const movido = { ...c, tramos: [{ desde: '2026-11', cuota: 30000, iva: 0 }] };
    expect(plazosDe(movido, '2026-12').map((p) => p.id)).toEqual(['mes-2026-10', 'mes-2026-11', 'mes-2026-12']);
  });

  it('el resumen llega hasta este mes y nunca está terminado si sigue cobrándose', () => {
    const c = mensual();
    const r = resumenCobro(c, '2026-12-03');
    expect(r).toMatchObject({ total: 90000, pendiente: 90000, retrasado: 60000, terminado: false });
    expect(r.siguiente?.id).toBe('mes-2026-10');
    const pagado = registrarPago(c, 90000, '2026-12-03', 'transferencia').cobro;
    const r2 = resumenCobro(pagado, '2026-12-03');
    expect(r2).toMatchObject({ pendiente: 0, terminado: false });
    expect(r2.siguiente?.id).toBe('mes-2027-01');
  });

  it('un pago grande adelanta cuotas', () => {
    const { cobro: c, sobra } = registrarPago(mensual(), 150000, '2026-12-03', 'transferencia');
    expect(sobra).toBe(0);
    expect(c.plazos.map((p) => p.id)).toEqual(['mes-2026-10', 'mes-2026-11', 'mes-2026-12', 'mes-2027-01', 'mes-2027-02']);
  });

  it('un mes que no se cobra no cuenta como deuda, y se puede volver a cobrar', () => {
    const c = conImporteDelMes(mensual(), '2026-11', 0);
    const nov = plazosDe(c, '2026-12').find((p) => p.id === 'mes-2026-11')!;
    expect(noSeCobra(nov)).toBe(true);
    expect(estadoPlazo(nov, '2026-12-15')).toBe('nada');
    expect(mesConImportePropio(c, nov)).toBe(true);
    expect(resumenCobro(c, '2026-12-15')).toMatchObject({ total: 60000, pendiente: 60000, retrasado: 60000 });
    expect(totales([c], '2026-12-15').retrasado).toBe(60000);
    // Un pago no va a parar al mes que no se cobra.
    const { cobro: pagado } = registrarPago(c, 30000, '2026-12-15', null);
    expect(pagado.plazos.find((p) => p.id === 'mes-2026-10')!.pagos).toHaveLength(1);
    expect(pagado.plazos.find((p) => p.id === 'mes-2026-11')!.pagos).toHaveLength(0);
    // Volver a cobrarlo: deja de guardarse.
    expect(conImporteDelMes(c, '2026-11', 30000).plazos).toEqual([]);
  });

  it('otro importe un mes: no baja de lo cobrado y sobrevive a los cambios de precio', () => {
    const pagado = marcarCobrado(mensual(), plazosDe(mensual(), '2026-10')[0], '2026-10-05');
    expect(conImporteDelMes(pagado, '2026-10', 0).plazos[0].importe).toBe(30000);
    const mitad = conImporteDelMes(mensual(), '2026-12', 15000);
    expect(plazosDe(mitad, '2026-12').map((p) => p.importe)).toEqual([30000, 30000, 15000]);
    // Sube la cuota: los meses normales cambian, el de la mitad y el que no se cobra no.
    const conCero = conImporteDelMes(mitad, '2026-11', 0);
    const subida = cambiarCuota(conCero, '2026-10', 32000, 0);
    expect(plazosDe(subida, '2026-12').map((p) => p.importe)).toEqual([32000, 0, 15000]);
    // Cambiar el día de cobro tampoco lo pierde.
    expect(plazosDe(conCuotas(conCero, conCero.tramos, 20), '2026-12').map((p) => `${p.fecha}:${p.importe}`)).toEqual([
      '2026-10-20:30000',
      '2026-11-20:0',
      '2026-12-20:15000',
    ]);
    // Un mes sin cuota no se toca.
    expect(conImporteDelMes(mensual(), '2026-09', 0)).toEqual(mensual());
  });

  it('las casillas de un año y los años que se pueden ver', () => {
    const c = conImporteDelMes(mensual(), '2026-11', 0);
    const casillas = cuotasDelAnio(c, 2026);
    expect(casillas).toHaveLength(12);
    expect(casillas.filter((x) => x.plazo).map((x) => x.mes)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(cuotasDelAnio(c, 2027).every((x) => x.plazo)).toBe(true);
    expect(aniosDeCuotas(c, '2026-12-15')).toEqual([2026, 2027]);
    expect(aniosDeCuotas(mensual({ tramos: [{ desde: '2025-03', cuota: 100, iva: 0 }, { desde: '2026-02', cuota: 0, iva: 0 }] }), '2026-12-15')).toEqual([2025, 2026]);
    expect(aniosDeCuotas(mensual({ tramos: [] }), '2026-12-15')).toEqual([2026]);
  });
  it('un pago apuntado en el mes que no era se pasa a otro mes', () => {
    const c = marcarCobrado(mensual(), plazosDe(mensual(), '2026-12').at(-1)!, '2026-11-20');
    const dic = c.plazos.find((p) => p.id === 'mes-2026-12')!;
    const movido = moverPago(c, dic, 0, '2026-11')!;
    const meses = new Map(plazosDe(movido, '2026-12').map((p) => [p.id, p]));
    expect(pendienteDe(meses.get('mes-2026-11')!)).toBe(0);
    expect(pendienteDe(meses.get('mes-2026-12')!)).toBe(30000);
    // Diciembre vuelve a ser un mes sin tocar: no se guarda.
    expect(movido.plazos.map((p) => p.id)).toEqual(['mes-2026-11']);
    // No cabe en un mes ya cobrado, ni en uno sin cuota, ni en el mismo.
    expect(moverPago(movido, meses.get('mes-2026-11')!, 0, '2026-11')).toBeNull();
    const dos = marcarCobrado(movido, meses.get('mes-2026-12')!, '2026-12-05');
    expect(moverPago(dos, dos.plazos.find((p) => p.id === 'mes-2026-12')!, 0, '2026-11')).toBeNull();
    expect(moverPago(c, dic, 0, '2026-09')).toBeNull();
    expect(moverPago(c, dic, 3, '2026-11')).toBeNull();
  });

  it('al pasar un pago a un mes que no se cobraba, vuelve a cobrarse', () => {
    const saltado = conImporteDelMes(mensual(), '2026-10', 0);
    const c = marcarCobrado(saltado, plazosDe(saltado, '2026-11').at(-1)!, '2026-11-05');
    const movido = moverPago(c, c.plazos.find((p) => p.id === 'mes-2026-11')!, 0, '2026-10')!;
    const oct = movido.plazos.find((p) => p.id === 'mes-2026-10')!;
    expect(oct).toMatchObject({ importe: 30000 });
    expect(pendienteDe(oct)).toBe(0);
  });

  it('el pago de un mes que ya no tiene cuota (se cambió el primer mes) se pasa sin dejar rastro', () => {
    const c = marcarCobrado(mensual(), plazosDe(mensual(), '2026-10')[0], '2026-10-05');
    const despues = conCuotas(c, [{ desde: '2026-11', cuota: 30000, iva: 0 }], 5);
    const oct = despues.plazos.find((p) => p.id === 'mes-2026-10')!;
    const movido = moverPago(despues, oct, 0, '2026-11')!;
    expect(movido.plazos.map((p) => p.id)).toEqual(['mes-2026-11']);
    expect(plazosDe(movido, '2026-11').map((p) => [p.id, pendienteDe(p)])).toEqual([['mes-2026-11', 0]]);
  });
});

describe('marcar al crear (lo que ya estaba cobrado)', () => {
  const hoy = '2026-12-16';

  it('cuotas: un mes cobrado con la fecha en que tocaba, otro que no se cobra; lo demás, igual', () => {
    const c = conMarcas(mensual(), new Map([['2026-10', 'cobrado'], ['2026-11', 'nada']]), hoy, 'bizum');
    const ps = plazosDe(c, '2026-12');
    expect(ps.map((p) => estadoPlazo(p, hoy))).toEqual(['cobrado', 'nada', 'retrasado']);
    expect(ps[0].pagos).toEqual([{ fecha: '2026-10-05', importe: 30000, metodo: 'bizum' }]);
    // Cuenta en octubre, que es su mes, y lo que llegó también.
    expect(porMeses([c], '2026-10', '2026-12').map((m) => m.cobrado)).toEqual([30000, 0, 0]);
  });

  it('cuotas: un mes que aún no toca, cobrado hoy (por adelantado); volver a «por cobrar» quita el «no se cobra»', () => {
    const c = conMarcas(mensual(), new Map([['2027-01', 'cobrado']]), hoy);
    expect(plazosDe(c, '2027-01').at(-1)!.pagos).toEqual([{ fecha: hoy, importe: 30000, metodo: null }]);
    const saltado = conImporteDelMes(mensual(), '2026-11', 0);
    expect(noSeCobra(plazosDe(saltado, '2026-11')[1])).toBe(true);
    const otraVez = conMarcas(saltado, new Map([['2026-11', 'pendiente']]), hoy);
    expect(plazosDe(otraVez, '2026-11')[1].importe).toBe(30000);
    // Sin tocar, no se guarda nada de más.
    expect(otraVez.plazos).toEqual([]);
  });

  it('cuotas: lo que ya tiene pagos, los meses sin cuota y las claves raras no se tocan', () => {
    const conPago = marcarCobrado(mensual(), plazosDe(mensual(), '2026-10')[0], '2026-10-20');
    const c = conMarcas(conPago, new Map([['2026-10', 'nada'], ['2026-08', 'cobrado'], ['0', 'cobrado']]), hoy);
    expect(c).toEqual(conPago);
  });

  it('plazos: por posición; lo cobrado, con la fecha del plazo (o hoy si es más tarde)', () => {
    const c = cobro({ plazos: [plazo('a', '2026-11-15', 400), plazo('b', '2027-01-15', 400), plazo('c', '2027-02-15', 400, 100)] });
    const m = conMarcas(c, new Map([['0', 'cobrado'], ['1', 'cobrado'], ['2', 'cobrado']]), hoy, 'efectivo');
    expect(m.plazos[0].pagos).toEqual([{ fecha: '2026-11-15', importe: 40000, metodo: 'efectivo' }]);
    expect(m.plazos[1].pagos).toEqual([{ fecha: hoy, importe: 40000, metodo: 'efectivo' }]);
    expect(m.plazos[2]).toEqual(c.plazos[2]);
    expect(conMarcas(c, new Map(), hoy)).toBe(c);
  });
});

describe('quitar todos los pagos (pruebas)', () => {
  it('se van los pagos y las facturas; se quedan el precio, los plazos y los meses que no se cobran', () => {
    const suelto = cobro({ plazos: [{ ...plazo('a', '2026-11-15', 400, 400), facturado: true }, plazo('b', '2027-01-15', 400, 100)] });
    expect(sinPagos(suelto).plazos.map((p) => [p.id, p.importe, p.pagos.length, p.facturado])).toEqual([
      ['a', 40000, 0, false],
      ['b', 40000, 0, false],
    ]);
    let c = registrarPago(mensual(), 60000, '2026-11-10', null).cobro;
    c = conImporteDelMes(c, '2026-12', 0);
    c = conPlazo({ ...c, tramos: [{ desde: '2026-11', cuota: 30000, iva: 0 }] }, { ...plazo('mes-2026-09', '2026-09-05', 300, 300) });
    const limpio = sinPagos(c);
    // Octubre y noviembre vuelven a ser cuotas sin tocar; diciembre sigue sin cobrarse; septiembre (sin cuota) se va.
    expect(limpio.plazos.map((p) => p.id)).toEqual(['mes-2026-12']);
    expect(noSeCobra(limpio.plazos[0])).toBe(true);
    expect(limpio.tramos).toEqual(c.tramos);
  });
});

describe('cuotas de los planes', () => {
  it('sin cuota y con precio: hay que añadirla; sin precio, nada', () => {
    const r = cuotasPorRevisar([cliente()], [plan(30000)], []);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ actual: 0, nueva: 30000, cobro: null, visto: { planId: 'p1', precio: 30000, activo: true } });
    expect(cuotasPorRevisar([cliente()], [plan(null)], [])).toEqual([]);
    expect(cuotasPorRevisar([cliente({ activo: false })], [plan(30000)], [])).toEqual([]);
    expect(cuotasPorRevisar([cliente({ planId: null })], [plan(30000)], [])).toEqual([]);
  });

  it('al decidir se apunta lo visto y no se vuelve a preguntar', () => {
    const [cambio] = cuotasPorRevisar([cliente()], [plan(30000)], []);
    const c = aplicarDecision(cambio, { tipo: 'cambiar', desde: '2026-12', iva: 0 });
    expect(c).toMatchObject({ id: 'plan-r1', origen: 'plan', mensual: true, tramos: [{ desde: '2026-12', cuota: 30000, iva: 0 }] });
    expect(cuotasPorRevisar([cliente()], [plan(30000)], [c])).toEqual([]);
  });

  it('si sube el precio, se pregunta; mantener deja lo que pagaba', () => {
    const c = aplicarDecision(cuotasPorRevisar([cliente()], [plan(30000)], [])[0], { tipo: 'cambiar', desde: '2026-10', iva: 0 });
    const [cambio] = cuotasPorRevisar([cliente()], [plan(35000)], [c]);
    expect(cambio).toMatchObject({ actual: 30000, nueva: 35000 });
    const mantenido = aplicarDecision(cambio, { tipo: 'mantener' });
    expect(mantenido.tramos).toEqual(c.tramos);
    expect(cuotasPorRevisar([cliente()], [plan(35000)], [mantenido])).toEqual([]);
    const subido = aplicarDecision(cambio, { tipo: 'cambiar', desde: '2027-01', iva: 0 });
    expect(cuotaEn(subido, '2026-12')).toBe(30000);
    expect(cuotaEn(subido, '2027-01')).toBe(35000);
  });

  it('archivar o cambiar de plan también pregunta', () => {
    const c = aplicarDecision(cuotasPorRevisar([cliente()], [plan(30000)], [])[0], { tipo: 'cambiar', desde: '2026-10', iva: 0 });
    const [baja] = cuotasPorRevisar([cliente({ activo: false })], [plan(30000)], [c]);
    expect(baja).toMatchObject({ actual: 30000, nueva: 0 });
    expect(cuotaFinal(aplicarDecision(baja, { tipo: 'cambiar', desde: '2027-01', iva: 0 }))).toBe(0);
    const [otroPlan] = cuotasPorRevisar([cliente({ planId: 'p2' })], [plan(30000), plan(45000, 'p2')], [c]);
    expect(otroPlan).toMatchObject({ actual: 30000, nueva: 45000 });
  });
});

describe('listas y cifras', () => {
  const web = cobro({ plazos: [plazo('a', '2026-12-01', 600, 600), plazo('b', '2026-12-20', 600), plazo('c', '2027-02-01', 300)] });
  const cuota = mensual();
  const hoy = '2026-12-10';

  it('todos los plazos, con su posición', () => {
    const items = todosLosPlazos([web, cuota], '2026-12');
    expect(items.map((i) => `${i.plazo.id}:${i.n}/${i.de}`)).toEqual(['mes-2026-10:0/0', 'mes-2026-11:0/0', 'a:1/3', 'mes-2026-12:0/0', 'b:2/3', 'c:3/3']);
    const nombreMes = (m: string) => (m === '2026-12' ? 'diciembre' : m);
    expect(nombrePlazo(items[3], nombreMes)).toBe('Cuota de diciembre');
    expect(nombrePlazo(items[4], nombreMes)).toBe('Plazo 2 de 3');
    expect(nombrePlazo({ plazo: web.plazos[0], n: 1, de: 1 }, nombreMes)).toBe('Pago único');
    expect(nombrePlazo({ plazo: { ...web.plazos[0], alEntregar: true }, n: 2, de: 2 }, nombreMes)).toBe('Plazo 2 de 2 · al entregar');
  });

  it('las cifras de arriba', () => {
    // La cuota de diciembre vence el día 5: el día 10 ya va con retraso.
    expect(totales([web, cuota], hoy)).toEqual({
      porCobrar: 60000 + 30000 + 90000,
      retrasado: 90000,
      cobradoMes: 60000,
      faltaMes: 60000,
    });
  });

  it('mes a mes', () => {
    const meses = porMeses([web, cuota], '2026-11', '2027-02');
    expect(meses.map((m) => [m.mes, m.cobrado / 100, m.pendiente / 100, m.previsto / 100])).toEqual([
      ['2026-11', 0, 300, 300],
      ['2026-12', 600, 900, 1500],
      ['2027-01', 0, 300, 300],
      ['2027-02', 0, 600, 600],
    ]);
  });

  it('lo cobrado cuenta en el mes al que pertenece, no en el que llegó', () => {
    // La cuota de noviembre se paga el 3 de diciembre.
    const pagada = marcarCobrado(cuota, plazosDe(cuota, '2026-11').at(-1)!, '2026-12-03');
    const [nov, dic] = porMeses([pagada], '2026-11', '2026-12');
    expect([nov.cobrado, nov.pendiente, nov.previsto]).toEqual([30000, 0, 30000]);
    expect([dic.cobrado, dic.pendiente, dic.previsto]).toEqual([0, 30000, 30000]);
    expect(totales([pagada], hoy).cobradoMes).toBe(0);
    // Y un adelanto cuenta en el mes que cubre.
    const adelantado = registrarPago(cuota, 120000, '2026-12-03', null).cobro;
    expect(porMeses([adelantado], '2027-01', '2027-01')[0]).toMatchObject({ cobrado: 30000, pendiente: 0 });
  });

  it('lo vencido sin factura', () => {
    expect(sinFactura([web, cuota], hoy).map((i) => i.plazo.id)).toEqual(['mes-2026-10', 'mes-2026-11', 'a', 'mes-2026-12']);
  });
});

describe('clientes', () => {
  const redes = [cliente(), cliente({ id: 'r2', nombreComercial: 'Atelier' })];
  const web: ClienteWeb[] = [
    { id: 'w1', nombre: 'Bar Nou (web)', sector: '', color: '#111111', responsable: null, activo: true, notas: '', clienteRedesId: 'r1', creadoEn: '' },
    { id: 'w2', nombre: 'Clínica', sector: '', color: '#222222', responsable: null, activo: true, notas: '', clienteRedesId: null, creadoEn: '' },
    { id: 'w3', nombre: 'Huérfano', sector: '', color: '#333333', responsable: null, activo: true, notas: '', clienteRedesId: 'borrado', creadoEn: '' },
  ];

  it('todos salen, y el de web enlazado con redes sale una vez', () => {
    const lista = clientesDeCobros(redes, web);
    expect(lista.map((c) => `${c.clave}:${c.nombre}:${c.redesId ?? '-'}:${c.webId ?? '-'}`)).toEqual([
      'redes-r2:Atelier:r2:-',
      'redes-r1:Bar Nou:r1:w1',
      'web-w2:Clínica:-:w2',
      'web-w3:Huérfano:-:w3',
    ]);
    expect(claveDeCobro(cobro({ parte: 'web', clienteId: 'w1' }), lista)).toBe('redes-r1');
    expect(claveDeCobro(cobro({ parte: 'web', clienteId: 'w2' }), lista)).toBe('web-w2');
    expect(claveDeCobro(mensual(), lista)).toBe('redes-r1');
  });

  it('claves', () => {
    expect(claveCliente('web', 'w1')).toBe('web-w1');
    expect(deClave('redes-r1')).toEqual({ parte: 'redes', id: 'r1' });
    expect(deClave('otra-x')).toBeNull();
  });
});

describe('cobros de proyectos', () => {
  it('lo cambiado con la fecha de la entrega se guarda con su fecha de siempre', () => {
    const guardado = cobro({ plazos: [plazo('a', '2026-12-01', 500), plazo('b', '2027-01-15', 500, 0, true)] });
    const { vivos } = resolverCobros([guardado], () => ({ nombre: 'Web', estado: 'en-curso', entrega: '2026-12-20' }));
    const { cobro: pagado } = registrarPago(vivos[0], 100000, '2026-12-20', null);
    const vuelta = comoGuardado(guardado, pagado);
    expect(vuelta.plazos.map((p) => `${p.id}:${p.fecha}:${p.pagos.length}`)).toEqual(['a:2026-12-01:1', 'b:2027-01-15:1']);
  });

  const c = cobro({ id: 'proyecto-p1', origen: 'proyecto', refId: 'p1', plazos: [plazo('a', '2026-11-01', 600), plazo('b', '2026-12-20', 600, 0, true)] });

  it('los de propuestas son presupuestos; lo de «al entregar» va con la entrega', () => {
    const r = resolverCobros([c, cobro({ id: 'otro' })], () => ({ nombre: 'Web', estado: 'propuesta', entrega: null }));
    expect(r.presupuestos.map((x) => x.id)).toEqual(['proyecto-p1']);
    expect(r.vivos.map((x) => x.id)).toEqual(['otro']);
    const vivo = resolverCobros([c], () => ({ nombre: 'Web', estado: 'en-curso', entrega: '2027-01-20' })).vivos[0];
    expect(vivo.plazos.map((p) => p.fecha)).toEqual(['2026-11-01', '2027-01-20']);
    // Proyecto borrado: cuenta como uno más.
    expect(resolverCobros([c], () => undefined).vivos).toHaveLength(1);
  });

  it('al aceptar, la señal que tocaba antes pasa a hoy; al entregar sin fecha, lo de al entregar también', () => {
    const aceptado = alAceptarProyecto(c, '2026-12-10');
    expect(aceptado.plazos.map((p) => p.fecha)).toEqual(['2026-12-10', '2026-12-20']);
    expect(alAceptarProyecto(aceptado, '2026-12-10')).toBe(aceptado);
    expect(alEntregarProyecto(c, '2026-12-15').plazos.map((p) => p.fecha)).toEqual(['2026-11-01', '2026-12-15']);
  });

  it('al borrar el proyecto: si no se cobró nada se borra; si no, se queda como suelto', () => {
    expect(alBorrarOrigen(c, 'Web nueva')).toBeNull();
    const conPago = marcarCobrado(c, c.plazos[0], '2026-12-01');
    expect(alBorrarOrigen({ ...conPago, concepto: '' }, 'Web nueva')).toMatchObject({ origen: 'manual', refId: null, concepto: 'Web nueva' });
  });
});

describe('normalizar', () => {
  it('cobros: rellena lo que falta y descarta lo que no vale', () => {
    const d = normalizarDatos({
      cobros: [
        {
          id: 'c1',
          clienteId: 'w1',
          parte: 'web',
          origen: 'proyecto',
          plazos: [{ id: 'p', fecha: '2026-12-01', importe: 100.4, pagos: [{ fecha: 'mal', importe: 5 }, { fecha: '2026-12-02', importe: 50, metodo: 'cheque' }] }, { fecha: 'x' }],
        },
        {
          id: 'c2',
          clienteId: 'r1',
          mensual: true,
          dia: 45,
          tramos: [{ desde: '2027-01', cuota: 1 }, { desde: '2026-10', cuota: 30000 }, { desde: '2027-01', cuota: 35000, iva: 21 }, { desde: 'x' }],
          planVisto: { planId: 'p1', precio: 30000 },
        },
        { id: 'c3' },
      ],
    });
    expect(d.cobros).toHaveLength(2);
    const [a, b] = d.cobros;
    expect(a.origen).toBe('proyecto');
    expect(a.plazos).toEqual([{ id: 'p', fecha: '2026-12-01', importe: 100, iva: 0, pagos: [{ fecha: '2026-12-02', importe: 50, metodo: null }], facturado: false, alEntregar: false }]);
    expect(b).toMatchObject({
      parte: 'redes',
      origen: 'manual',
      mensual: true,
      dia: 31,
      // Lo de antes del IVA se queda sin IVA.
      tramos: [{ desde: '2026-10', cuota: 30000, iva: 0 }, { desde: '2027-01', cuota: 35000, iva: 21 }],
      planVisto: { planId: 'p1', precio: 30000, activo: true },
    });
  });

  it('planes y tarifas web', () => {
    const d = normalizarDatos({ planes: [{ id: 'p', nombre: 'P', precio: 29999.6 }, { id: 'q', nombre: 'Q', precio: 'x' }], ajustes: { tarifasWeb: { hora: 4500, proyecto: { web: 150000, landing: -1 } } } });
    expect(d.planes.map((p) => p.precio)).toEqual([30000, null]);
    expect(d.ajustes.tarifasWeb).toEqual({ hora: 4500, proyecto: { web: 150000, ecommerce: null, landing: null, otro: null } });
    // Sin ajustes de IVA (lo de antes): el 21 % y al facturar.
    expect(d.ajustes.iva).toEqual({ porDefecto: 21, criterioCaja: false });
    expect(normalizarDatos({ ajustes: { iva: { porDefecto: 0, criterioCaja: true } } }).ajustes.iva).toEqual({ porDefecto: 0, criterioCaja: true });
    expect(normalizarDatos({ ajustes: { iva: { porDefecto: 'x' } } }).ajustes.iva.porDefecto).toBe(21);
  });
});
