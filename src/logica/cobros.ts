import type {
  Cliente,
  ClienteWeb,
  Cobro,
  CondicionesCobro,
  EstadoProyecto,
  FechaISO,
  Id,
  Mes,
  MetodoPago,
  Pago,
  ParteCliente,
  Plan,
  PlanVisto,
  Plazo,
  TramoCuota,
} from '../modelo/tipos';
import { diaSemana, diasDelMes, mesDeFecha, sumarDias, sumarMeses } from './fechas';
import { ahora } from './util';

/**
 * Cobros: cuánto nos deben los clientes, cuándo toca cobrarlo y lo que ya ha
 * llegado. Los importes van siempre en céntimos (enteros) para que las sumas
 * cuadren; los euros solo aparecen al escribirlos o enseñarlos.
 */

// ---------- Euros ----------

const ESPACIO = ' ';

/** «1.200 €», «1.200,50 €». Con el € pegado al número para que no se separen al partir la línea. */
export function formatoEuros(centimos: number): string {
  const c = Math.round(centimos);
  const abs = Math.abs(c);
  const enteros = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const decimales = abs % 100 ? `,${String(abs % 100).padStart(2, '0')}` : '';
  return `${c < 0 ? '−' : ''}${enteros}${decimales}${ESPACIO}€`;
}

/** Para las cifras grandes: sin céntimos y, desde 10.000 €, «12,3 mil €». */
export function eurosCortos(centimos: number): string {
  const euros = Math.round(centimos / 100);
  if (Math.abs(euros) < 10000) return formatoEuros(euros * 100);
  const miles = Math.round(euros / 100) / 10;
  return `${String(miles).replace('.', ',')}${ESPACIO}mil${ESPACIO}€`;
}

/**
 * Lo que se escribe en un campo de importe, en céntimos; null si no es un
 * importe. Vale «1200», «1.200», «1.200,50», «1200,5» y «12.50».
 */
export function centimosDeTexto(texto: string): number | null {
  let t = texto.replace(/[\s€ ]/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return null;
  return Math.round(parseFloat(t) * 100);
}

/** Para rellenar un campo: «1200» o «1200,50» (sin puntos de miles, que estorban al editar). */
export function textoDeCentimos(centimos: number | null): string {
  if (centimos === null) return '';
  const c = Math.max(0, Math.round(centimos));
  return `${Math.floor(c / 100)}${c % 100 ? `,${String(c % 100).padStart(2, '0')}` : ''}`;
}

/** Reparte un total en `n` partes iguales; los céntimos que sobran van al último plazo. */
export function repartir(total: number, n: number): number[] {
  const partes = Math.max(1, Math.round(n));
  const base = Math.floor(total / partes);
  return Array.from({ length: partes }, (_, i) => base + (i === partes - 1 ? total - base * partes : 0));
}

// ---------- IVA ----------

/**
 * Cada plazo y cada cuota guarda lo que paga el cliente (con el IVA, si
 * lleva) y el % de IVA que va dentro. Lo de antes de que hubiera IVA en la
 * app no lleva (0 %), y se queda como estaba.
 */

/** El IVA general en España, en %. */
export const IVA_GENERAL = 21;

/**
 * Cómo se escribe un importe: sin IVA y la app le suma el `pct` (lo normal),
 * con el IVA ya dentro (un precio cerrado), o sin IVA (`pct` 0).
 */
export interface ModoIva {
  pct: number;
  incluido: boolean;
}

export const SIN_IVA: ModoIva = { pct: 0, incluido: false };
export const masIva = (pct: number): ModoIva => ({ pct, incluido: false });

/** El IVA que va dentro de un total. */
export const ivaDentro = (total: number, pct: number) => (pct > 0 ? Math.round((total * pct) / (100 + pct)) : 0);
/** Un total sin su IVA (la base). */
export const baseDe = (total: number, pct: number) => total - ivaDentro(total, pct);
/** Una base con su IVA encima. */
export const conIva = (base: number, pct: number) => (pct > 0 ? base + Math.round((base * pct) / 100) : base);

/** Lo que paga el cliente por un importe escrito de esa forma. */
export const totalEscrito = (escrito: number, m: ModoIva) => (m.incluido || m.pct <= 0 ? escrito : conIva(escrito, m.pct));
/** Cómo se escribe ese total de esa forma (al revés que `totalEscrito`). */
export const escritoDe = (total: number, m: ModoIva) => (m.incluido || m.pct <= 0 ? total : baseDe(total, m.pct));

/**
 * Cómo se escribió un total con ese IVA: con el IVA incluido si así es un
 * número redondo y sin él no (500 € con IVA), y si no, sin IVA (300 € + IVA).
 */
export function modoDe(total: number, pct: number): ModoIva {
  if (pct <= 0) return SIN_IVA;
  return { pct, incluido: total > 0 && total % 100 === 0 && baseDe(total, pct) % 100 !== 0 };
}

/**
 * Lo que cubre cada pago de un plazo: lo pagado de más (más que el importe)
 * no cuenta, ni para lo cobrado ni para el IVA.
 */
export function cubiertoPorPagos(p: Plazo): number[] {
  let suma = 0;
  return p.pagos.map((x) => {
    const antes = suma;
    suma = Math.min(Math.max(0, p.importe), suma + x.importe);
    return suma - antes;
  });
}

/** El IVA de cada pago de un plazo, repartido para que juntos sumen el IVA de todo lo cobrado (sin céntimos sueltos). */
export function ivaDePagos(p: Plazo): number[] {
  if (p.iva <= 0) return p.pagos.map(() => 0);
  let suma = 0;
  let antes = 0;
  return cubiertoPorPagos(p).map((parte) => {
    suma += parte;
    const iva = ivaDentro(suma, p.iva);
    const res = iva - antes;
    antes = iva;
    return res;
  });
}

/** «300 € + 63 € de IVA»; null si no lleva IVA. */
export function desgloseIva(total: number, pct: number): string | null {
  if (pct <= 0 || total <= 0) return null;
  return `${formatoEuros(baseDe(total, pct))} + ${formatoEuros(ivaDentro(total, pct))} de IVA`;
}

// ---------- Plazos ----------

export const sumaPagos = (pagos: Pago[]) => pagos.reduce((n, p) => n + p.importe, 0);
export const cobradoDe = (p: Plazo) => sumaPagos(p.pagos);
export const pendienteDe = (p: Plazo) => Math.max(0, p.importe - cobradoDe(p));
export const estaCobrado = (p: Plazo) => pendienteDe(p) === 0;
export const sumaImportes = (ps: Plazo[]) => ps.reduce((n, p) => n + p.importe, 0);

/** Una cuota de un mes que se ha decidido no cobrar (0 € y nada pagado). */
export const noSeCobra = (p: Plazo) => p.importe === 0 && p.pagos.length === 0;

export type EstadoPlazo = 'nada' | 'cobrado' | 'retrasado' | 'hoy' | 'pendiente';

export function estadoPlazo(p: Plazo, hoy: FechaISO): EstadoPlazo {
  if (noSeCobra(p)) return 'nada';
  if (estaCobrado(p)) return 'cobrado';
  if (p.fecha < hoy) return 'retrasado';
  return p.fecha === hoy ? 'hoy' : 'pendiente';
}

/** El pago más reciente de un plazo. */
export const ultimoPago = (p: Plazo): Pago | null => (p.pagos.length ? p.pagos.reduce((a, b) => (b.fecha >= a.fecha ? b : a)) : null);

const porFecha = (a: Plazo, b: Plazo) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id);

export function nuevoPlazo(id: Id, fecha: FechaISO, importe: number, alEntregar = false, iva = 0): Plazo {
  return { id, fecha, importe, iva, pagos: [], facturado: false, alEntregar };
}

// ---------- Cuotas mensuales ----------

/** Id de la cuota de un mes (cobros mensuales). */
export const idCuota = (mes: Mes) => `mes-${mes}`;
/** Mes de una cuota a partir de su id; null si no es una cuota. */
export const mesDeCuota = (id: Id): Mes | null => (/^mes-\d{4}-\d{2}$/.test(id) ? id.slice(4) : null);

/** Día de cobro de la cuota de un mes: el día elegido o, si el mes es más corto, el último. */
export function fechaCuota(mes: Mes, dia: number): FechaISO {
  return `${mes}-${String(Math.min(dia, diasDelMes(mes))).padStart(2, '0')}`;
}

const tramosOrdenados = (c: Cobro) => c.tramos.slice().sort((a, b) => a.desde.localeCompare(b.desde));

/** El precio que tiene un mes: el del último cambio hasta ese mes (null si aún no había empezado). */
export function tramoEn(c: Cobro, mes: Mes): TramoCuota | null {
  let res: TramoCuota | null = null;
  for (const t of tramosOrdenados(c)) if (t.desde <= mes) res = t;
  return res;
}

/** La cuota de un mes, con IVA si lleva (0 = ese mes no se cobra). */
export const cuotaEn = (c: Cobro, mes: Mes): number => tramoEn(c, mes)?.cuota ?? 0;
/** El IVA de la cuota de un mes, en %. */
export const ivaEn = (c: Cobro, mes: Mes): number => tramoEn(c, mes)?.iva ?? 0;

/** La cuota de ahora en adelante (la del último cambio, aunque sea en el futuro). */
export const cuotaFinal = (c: Cobro): number => tramosOrdenados(c).at(-1)?.cuota ?? 0;
/** El IVA de la cuota de ahora en adelante. */
export const ivaFinal = (c: Cobro): number => tramosOrdenados(c).at(-1)?.iva ?? 0;

/** Cuota de un mes tal y como sería sin nada apuntado. */
function cuotaVacia(c: Cobro, mes: Mes): Plazo {
  return nuevoPlazo(idCuota(mes), fechaCuota(mes, c.dia), cuotaEn(c, mes), false, ivaEn(c, mes));
}

/**
 * Cambia la cuota desde un mes: lo que hubiera programado a partir de ese
 * mes se sustituye. Las cuotas ya apuntadas de esos meses pasan a valer lo
 * nuevo (lo que ya se pagó se queda, y si no llega, falta la diferencia).
 */
export function cambiarCuota(c: Cobro, desde: Mes, cuota: number, iva: number): Cobro {
  const antes = c.tramos.filter((t) => t.desde < desde);
  const anterior = antes.length ? antes.reduce((a, b) => (b.desde > a.desde ? b : a)) : { cuota: 0, iva: 0 };
  const pct = cuota > 0 ? iva : 0;
  // Si cuesta lo mismo que antes (y con el mismo IVA), no hace falta apuntar el cambio.
  const igual = anterior.cuota === cuota && (cuota === 0 || anterior.iva === pct);
  const tramos = igual ? antes : [...antes, { desde, cuota, iva: pct }];
  return conCuotas(c, tramos, c.dia);
}

/**
 * El cobro mensual con otros precios o con otro día de cobro: las cuotas ya
 * apuntadas pasan a valer lo nuevo y a vencer el día nuevo (lo pagado se
 * queda; si no llega, falta la diferencia). Un mes con su propio importe
 * (que no se cobra, o se cobra otra cantidad) se queda como está. Un mes que
 * deja de cobrarse y tenía algo pagado se queda en lo pagado, para que no
 * salga como deuda.
 */
export function conCuotas(c: Cobro, tramos: TramoCuota[], dia: number): Cobro {
  let res: Cobro = { ...c, tramos: tramos.slice().sort((a, b) => a.desde.localeCompare(b.desde)), dia };
  for (const p of c.plazos) {
    const m = mesDeCuota(p.id);
    if (!m) continue;
    const antes = cuotaEn(c, m);
    const cuota = cuotaEn(res, m);
    const propio = antes > 0 && p.importe !== antes;
    const importe = cuota > 0 ? (propio ? p.importe : cuota) : Math.min(p.importe, cobradoDe(p));
    const iva = cuota > 0 && !propio ? ivaEn(res, m) : p.iva;
    res = conPlazo(res, { ...p, importe, iva, fecha: fechaCuota(m, dia) });
  }
  return res;
}

/** ¿Ese mes tiene un importe distinto de su cuota (o no se cobra)? */
export function mesConImportePropio(c: Cobro, p: Plazo): boolean {
  const m = mesDeCuota(p.id);
  if (!c.mensual || !m) return false;
  const cuota = cuotaEn(c, m);
  return cuota > 0 && p.importe !== cuota;
}

/**
 * La cuota de un mes con otro importe: 0 = ese mes no se cobra; con el de la
 * cuota vuelve a ser un mes normal. Nunca baja de lo que ya se ha cobrado.
 */
export function conImporteDelMes(c: Cobro, mes: Mes, importe: number): Cobro {
  if (!c.mensual || cuotaEn(c, mes) <= 0) return c;
  const p = plazosDe(c, mes).find((x) => x.id === idCuota(mes)) ?? cuotaVacia(c, mes);
  return conPlazo(c, { ...p, importe: Math.max(Math.round(importe), cobradoDe(p)) });
}

/**
 * Un pago apuntado en la cuota de un mes que no era, pasado a la de otro
 * mes. Si el mes al que va estaba como «no se cobra», vuelve a cobrarse. El
 * mes de donde sale, si ya no tiene cuota (por ejemplo, porque se cambió el
 * primer mes), se queda en lo que le quede pagado. null si no cabe: el mes al
 * que va no tiene cuota o no le falta tanto.
 */
export function moverPago(c: Cobro, desde: Plazo, indice: number, mes: Mes): Cobro | null {
  const pago = desde.pagos[indice];
  const mesOrigen = mesDeCuota(desde.id);
  if (!c.mensual || !pago || !mesOrigen || mesOrigen === mes || cuotaEn(c, mes) <= 0) return null;
  const pagos = desde.pagos.filter((_, i) => i !== indice);
  const importeOrigen = cuotaEn(c, mesOrigen) > 0 ? desde.importe : Math.min(desde.importe, sumaPagos(pagos));
  const res = conPlazo(c, { ...desde, pagos, importe: importeOrigen });
  const destino = plazosDe(res, mes).find((p) => p.id === idCuota(mes)) ?? cuotaVacia(res, mes);
  const importe = noSeCobra(destino) ? cuotaEn(c, mes) : destino.importe;
  if (cobradoDe(destino) + pago.importe > importe) return null;
  return conPlazo(res, { ...destino, importe, pagos: [...destino.pagos, pago].sort((a, b) => a.fecha.localeCompare(b.fecha)) });
}

/** Un mes del año de un cobro mensual: su cuota, o null si ese mes no tiene (aún no había empezado, o ya no se cobraba). */
export interface CasillaMes {
  mes: Mes;
  plazo: Plazo | null;
}

/** Los doce meses de un año de un cobro mensual. */
export function cuotasDelAnio(c: Cobro, anio: number): CasillaMes[] {
  const porMes = new Map(plazosDe(c, `${anio}-12`).map((p) => [mesDeCuota(p.id), p]));
  return Array.from({ length: 12 }, (_, i) => {
    const mes = `${anio}-${String(i + 1).padStart(2, '0')}`;
    return { mes, plazo: porMes.get(mes) ?? null };
  });
}

/** Años que se pueden ver de un cobro mensual: desde que empezó hasta el que viene (o hasta que dejó de cobrarse). */
export function aniosDeCuotas(c: Cobro, hoy: FechaISO): number[] {
  const anioHoy = Number(hoy.slice(0, 4));
  const meses = [...c.tramos.map((t) => t.desde), ...c.plazos.map((p) => mesDeCuota(p.id)).filter((m): m is Mes => !!m)];
  if (!meses.length) return [anioHoy];
  const primero = Number(meses.reduce((a, b) => (b < a ? b : a)).slice(0, 4));
  const sigue = cuotaFinal(c) > 0;
  const ultimo = sigue ? anioHoy + 1 : Math.max(anioHoy, Number(meses.reduce((a, b) => (b > a ? b : a)).slice(0, 4)));
  const res: number[] = [];
  for (let a = Math.min(primero, anioHoy); a <= ultimo; a++) res.push(a);
  return res;
}

// ---------- Plazos de un cobro ----------

/**
 * Los plazos de un cobro, por fecha. En los mensuales, una cuota por cada mes
 * con precio, hasta `horizonte`. Lo cobrado de meses que ya no tocan (se
 * cambió el primer mes o se dejó de cobrar) también sale, para que no se pierda.
 */
export function plazosDe(c: Cobro, horizonte: Mes): Plazo[] {
  if (!c.mensual) return c.plazos.slice().sort(porFecha);
  const guardados = new Map(c.plazos.map((p) => [p.id, p]));
  const res: Plazo[] = [];
  const inicio = tramosOrdenados(c)[0]?.desde;
  if (inicio) {
    for (let m = inicio; m <= horizonte; m = sumarMeses(m, 1)) {
      if (cuotaEn(c, m) <= 0) continue;
      const id = idCuota(m);
      res.push(guardados.get(id) ?? cuotaVacia(c, m));
      guardados.delete(id);
    }
  }
  for (const p of guardados.values()) if (p.pagos.length > 0 && (mesDeCuota(p.id) ?? '') <= horizonte) res.push(p);
  return res.sort(porFecha);
}

/**
 * El cobro con ese plazo cambiado. En los mensuales, una cuota que se queda
 * como sin tocar no se guarda (se vuelve a calcular).
 */
export function conPlazo(c: Cobro, p: Plazo): Cobro {
  const otros = c.plazos.filter((x) => x.id !== p.id);
  const mes = c.mensual ? mesDeCuota(p.id) : null;
  if (mes) {
    const vacia = cuotaVacia(c, mes);
    if (p.pagos.length === 0 && !p.facturado && p.importe === vacia.importe && p.iva === vacia.iva && p.fecha === vacia.fecha) return { ...c, plazos: otros };
  }
  return { ...c, plazos: [...otros, p].sort(porFecha) };
}

/**
 * Un cobro cambiado tal y como se veía (lo de «al entregar» con la fecha de
 * la entrega del proyecto) de vuelta a como se guarda: esas fechas no se
 * guardan, salen de la entrega.
 */
export function comoGuardado(guardado: Cobro, cambiado: Cobro): Cobro {
  if (guardado.mensual) return cambiado;
  const antes = new Map(guardado.plazos.map((p) => [p.id, p]));
  const plazos = cambiado.plazos.map((p) => {
    const a = antes.get(p.id);
    return a && p.alEntregar ? { ...p, fecha: a.fecha } : p;
  });
  return { ...cambiado, plazos: plazos.sort(porFecha) };
}

/** Marca un plazo como cobrado entero: apunta un pago con lo que faltaba. */
export function marcarCobrado(c: Cobro, p: Plazo, fecha: FechaISO, metodo: MetodoPago | null = null): Cobro {
  const falta = pendienteDe(p);
  if (!falta) return c;
  return conPlazo(c, { ...p, pagos: [...p.pagos, { fecha, importe: falta, metodo }] });
}

/** Lo contrario: el plazo vuelve a estar sin cobrar. */
export const desmarcarCobrado = (c: Cobro, p: Plazo): Cobro => conPlazo(c, { ...p, pagos: [] });

/**
 * El cobro sin ningún pago ni factura marcada (para empezar de cero en las
 * pruebas). Se queda todo lo demás: la cuota, el precio, los plazos y los
 * meses que no se cobran.
 */
export function sinPagos(c: Cobro): Cobro {
  const limpios = c.plazos.map((p) => ({ ...p, pagos: [], facturado: false }));
  if (!c.mensual) return { ...c, plazos: limpios };
  let res: Cobro = { ...c, plazos: [] };
  for (const p of limpios) {
    const mes = mesDeCuota(p.id);
    // Un mes que ya no tiene cuota solo estaba guardado por lo cobrado.
    if (mes && cuotaEn(c, mes) > 0) res = conPlazo(res, p);
  }
  return res;
}

/** Lo que se toca en «Así quedará» al crear o cambiar un cobro. */
export type Marca = 'cobrado' | 'pendiente' | 'nada';

/**
 * El cobro con lo marcado en «Así quedará»: meses o plazos que ya estaban
 * cobrados y, en las cuotas, meses que no se cobran. Lo cobrado se apunta con
 * la fecha en que tocaba (o con la de hoy, si aún no tocaba): es cuando suele
 * haber llegado, y luego se puede cambiar. Las claves son el mes (cuotas) o
 * la posición del plazo. Lo que ya tiene pagos no se toca.
 */
export function conMarcas(c: Cobro, marcas: ReadonlyMap<string, Marca>, hoy: FechaISO, metodo: MetodoPago | null = null): Cobro {
  if (marcas.size === 0) return c;
  const llego = (p: Plazo) => (p.fecha < hoy ? p.fecha : hoy);
  if (!c.mensual) {
    return {
      ...c,
      plazos: c.plazos.map((p, i) =>
        marcas.get(String(i)) === 'cobrado' && p.pagos.length === 0 && p.importe > 0 ? { ...p, pagos: [{ fecha: llego(p), importe: p.importe, metodo }] } : p,
      ),
    };
  }
  let res = c;
  for (const [mes, marca] of marcas) {
    if (!/^\d{4}-\d{2}$/.test(mes)) continue;
    const cuota = cuotaEn(res, mes);
    if (cuota <= 0) continue;
    const p = plazosDe(res, mes).find((x) => x.id === idCuota(mes));
    if (!p || p.pagos.length > 0) continue;
    const importe = p.importe > 0 ? p.importe : cuota;
    res = conPlazo(
      res,
      marca === 'cobrado'
        ? { ...p, importe, pagos: [{ fecha: llego(p), importe, metodo }] }
        : marca === 'nada'
          ? { ...p, importe: 0, facturado: false }
          : { ...p, importe },
    );
  }
  return res;
}

/** Hasta dónde se reparte un pago en un cobro mensual: dos años por delante. */
const MESES_ADELANTO = 24;

/**
 * Apunta un pago en el cobro, repartido entre los plazos que faltan por fecha
 * (el primero que vence, primero). En los mensuales puede adelantar cuotas.
 * Devuelve lo que sobra si es más de lo que se debe.
 */
export function registrarPago(c: Cobro, importe: number, fecha: FechaISO, metodo: MetodoPago | null): { cobro: Cobro; sobra: number } {
  let resto = Math.max(0, Math.round(importe));
  let res = c;
  const inicio = tramosOrdenados(c)[0]?.desde ?? mesDeFecha(fecha);
  const desde = mesDeFecha(fecha) > inicio ? mesDeFecha(fecha) : inicio;
  for (const p of plazosDe(c, sumarMeses(desde, MESES_ADELANTO))) {
    if (!resto) break;
    const falta = pendienteDe(p);
    if (!falta) continue;
    const parte = Math.min(falta, resto);
    res = conPlazo(res, { ...p, pagos: [...p.pagos, { fecha, importe: parte, metodo }] });
    resto -= parte;
  }
  return { cobro: res, sobra: resto };
}

/**
 * Cambia el total de unos plazos sin tocar lo cobrado: la diferencia va al
 * último plazo que falta por cobrar (o se quita de los últimos, sin bajar de
 * lo que ya se ha cobrado de cada uno). Si se ha cobrado más que el nuevo
 * total, devuelve cuánto de más.
 */
export function ajustarTotal(plazos: Plazo[], total: number): { plazos: Plazo[]; deMas: number } {
  const ps = plazos.slice().sort(porFecha);
  let dif = total - sumaImportes(ps);
  if (dif > 0) {
    const i = ps.map((p) => !estaCobrado(p)).lastIndexOf(true);
    const j = i >= 0 ? i : ps.length - 1;
    if (j >= 0) ps[j] = { ...ps[j], importe: ps[j].importe + dif };
    return { plazos: ps, deMas: 0 };
  }
  for (let i = ps.length - 1; i >= 0 && dif < 0; i--) {
    const quitar = Math.min(-dif, pendienteDe(ps[i]));
    if (quitar) {
      ps[i] = { ...ps[i], importe: ps[i].importe - quitar };
      dif += quitar;
    }
  }
  return { plazos: ps, deMas: Math.max(0, -dif) };
}

// ---------- Resúmenes ----------

export interface ResumenCobro {
  /** Lo acordado hasta ahora (en los mensuales, hasta este mes). */
  total: number;
  cobrado: number;
  pendiente: number;
  /** Lo que tendría que haber llegado ya y no ha llegado. */
  retrasado: number;
  /** Lo que se ha pagado de más. */
  deMas: number;
  /** El siguiente plazo sin cobrar (en los mensuales, también el del mes que viene). */
  siguiente: Plazo | null;
  /** El siguiente sin cobrar que aún no ha vencido (lo retrasado ya se ve aparte). */
  proximo: Plazo | null;
  /** Ya está todo cobrado y no queda nada por venir. */
  terminado: boolean;
}

export function resumenCobro(c: Cobro, hoy: FechaISO): ResumenCobro {
  const mes = mesDeFecha(hoy);
  const ps = plazosDe(c, mes);
  const total = sumaImportes(ps);
  const cobrado = ps.reduce((n, p) => n + Math.min(p.importe, cobradoDe(p)), 0);
  const deMas = ps.reduce((n, p) => n + Math.max(0, cobradoDe(p) - p.importe), 0);
  const pendiente = ps.reduce((n, p) => n + pendienteDe(p), 0);
  const retrasado = ps.filter((p) => p.fecha < hoy).reduce((n, p) => n + pendienteDe(p), 0);
  const sinCobrar = (c.mensual ? plazosDe(c, sumarMeses(mes, 12)) : ps).filter((p) => !estaCobrado(p));
  const siguiente = sinCobrar[0] ?? null;
  const proximo = sinCobrar.find((p) => p.fecha >= hoy) ?? null;
  const porVenir = c.mensual && tramosOrdenados(c).some((t) => t.cuota > 0 && t.desde > mes);
  const sigue = c.mensual && (cuotaEn(c, mes) > 0 || porVenir);
  return { total, cobrado, pendiente, retrasado, deMas, siguiente, proximo, terminado: !sigue && pendiente === 0 };
}

/** Un plazo con su cobro, para las listas («Con retraso», «Este mes»…). */
export interface ItemPlazo {
  cobro: Cobro;
  plazo: Plazo;
  /** Posición del plazo en el cobro (1, 2…) y cuántos hay; en los mensuales, 0. */
  n: number;
  de: number;
}

/** Todos los plazos de todos los cobros hasta `horizonte`, por fecha. */
export function todosLosPlazos(cobros: Cobro[], horizonte: Mes): ItemPlazo[] {
  const res: ItemPlazo[] = [];
  for (const cobro of cobros) {
    const ps = plazosDe(cobro, horizonte);
    ps.forEach((plazo, i) => res.push({ cobro, plazo, n: cobro.mensual ? 0 : i + 1, de: cobro.mensual ? 0 : ps.length }));
  }
  return res.sort((a, b) => porFecha(a.plazo, b.plazo) || a.cobro.id.localeCompare(b.cobro.id));
}

export interface MesCobros {
  mes: Mes;
  /**
   * Lo cobrado de lo que vence ese mes, llegara cuando llegara: la cuota de
   * noviembre pagada en diciembre cuenta en noviembre (así cada mes dice si
   * está cobrado, como el panel del mes y las fichas).
   */
  cobrado: number;
  /** Lo que vence ese mes y aún no ha llegado. */
  pendiente: number;
  /** Lo que vence ese mes, cobrado o no. */
  previsto: number;
}

/** Mes a mes, de `desde` a `hasta`: lo cobrado, lo que falta y lo previsto. */
export function porMeses(cobros: Cobro[], desde: Mes, hasta: Mes): MesCobros[] {
  const meses = new Map<Mes, MesCobros>();
  for (let m = desde; m <= hasta; m = sumarMeses(m, 1)) meses.set(m, { mes: m, cobrado: 0, pendiente: 0, previsto: 0 });
  for (const c of cobros) {
    for (const p of plazosDe(c, hasta)) {
      const delMes = meses.get(mesDeFecha(p.fecha));
      if (!delMes) continue;
      delMes.previsto += p.importe;
      delMes.pendiente += pendienteDe(p);
      delMes.cobrado += Math.min(cobradoDe(p), p.importe);
    }
  }
  return [...meses.values()];
}

/** Cifras de arriba de Cobros. */
export interface Totales {
  /** Todo lo que falta por cobrar (en los mensuales, hasta este mes). */
  porCobrar: number;
  retrasado: number;
  /** Lo cobrado de lo que vence este mes (como en el gráfico y en el panel del mes). */
  cobradoMes: number;
  /** Lo que vence de hoy a fin de mes y aún no ha llegado. */
  faltaMes: number;
}

export function totales(cobros: Cobro[], hoy: FechaISO): Totales {
  const mes = mesDeFecha(hoy);
  const t: Totales = { porCobrar: 0, retrasado: 0, cobradoMes: 0, faltaMes: 0 };
  for (const c of cobros) {
    for (const p of plazosDe(c, mes)) {
      const falta = pendienteDe(p);
      t.porCobrar += falta;
      if (p.fecha < hoy) t.retrasado += falta;
      else if (mesDeFecha(p.fecha) === mes) t.faltaMes += falta;
      if (mesDeFecha(p.fecha) === mes) t.cobradoMes += Math.min(cobradoDe(p), p.importe);
    }
  }
  return t;
}

/** Plazos que ya han vencido (o vencen hoy) y siguen sin factura. */
export function sinFactura(cobros: Cobro[], hoy: FechaISO): ItemPlazo[] {
  return todosLosPlazos(cobros, mesDeFecha(hoy)).filter((i) => !i.plazo.facturado && i.plazo.fecha <= hoy && i.plazo.importe > 0);
}

/** «Plazo 2 de 3», «Cuota de diciembre», «Pago único». */
export function nombrePlazo(i: Pick<ItemPlazo, 'plazo' | 'n' | 'de'>, nombreMes: (m: Mes) => string): string {
  const mes = mesDeCuota(i.plazo.id);
  if (i.de === 0 && mes) return `Cuota de ${nombreMes(mes)}`;
  if (i.de <= 1) return i.plazo.alEntregar ? 'Al entregar' : 'Pago único';
  return `Plazo ${i.n} de ${i.de}${i.plazo.alEntregar ? ' · al entregar' : ''}`;
}

// ---------- Clientes ----------

/** Un cliente de cualquiera de las dos partes (o de las dos, si están enlazados). */
export interface ClienteCobro {
  /** «redes-<id>» o «web-<id>». */
  clave: string;
  nombre: string;
  color: string;
  sector: string;
  activo: boolean;
  /** Su ficha en redes y en web, si la tiene. */
  redesId: Id | null;
  webId: Id | null;
}

export const claveCliente = (parte: ParteCliente, id: Id) => `${parte}-${id}`;

export function deClave(clave: string): { parte: ParteCliente; id: Id } | null {
  const m = /^(redes|web)-(.+)$/.exec(clave);
  return m ? { parte: m[1] as ParteCliente, id: m[2] } : null;
}

/**
 * Todos los clientes, de redes y de web. Un cliente web enlazado con uno de
 * redes es el mismo: sale una vez, con el nombre de redes.
 */
export function clientesDeCobros(clientes: Cliente[], clientesWeb: ClienteWeb[]): ClienteCobro[] {
  const redes = new Map(clientes.map((c) => [c.id, c]));
  const res = new Map<string, ClienteCobro>();
  for (const c of clientes) {
    res.set(claveCliente('redes', c.id), {
      clave: claveCliente('redes', c.id),
      nombre: c.nombreComercial,
      color: c.color,
      sector: c.sector,
      activo: c.activo,
      redesId: c.id,
      webId: null,
    });
  }
  for (const w of clientesWeb) {
    const enlazado = w.clienteRedesId ? res.get(claveCliente('redes', w.clienteRedesId)) : undefined;
    if (enlazado && redes.has(w.clienteRedesId!) && !enlazado.webId) {
      res.set(enlazado.clave, { ...enlazado, webId: w.id, activo: enlazado.activo || w.activo });
      continue;
    }
    res.set(claveCliente('web', w.id), {
      clave: claveCliente('web', w.id),
      nombre: w.nombre,
      color: w.color,
      sector: w.sector,
      activo: w.activo,
      redesId: null,
      webId: w.id,
    });
  }
  return [...res.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Cómo se le cobra normalmente al cliente de un cobro (su IVA y cómo suele pagar), si se ha dicho. */
export function condicionesDe(c: Pick<Cobro, 'parte' | 'clienteId'>, lista: ClienteCobro[], condiciones: CondicionesCobro[]): CondicionesCobro | null {
  const clave = claveDeCobro(c, lista);
  return condiciones.find((x) => x.id === clave) ?? null;
}

/** A qué cliente de la lista pertenece un cobro. */
export function claveDeCobro(c: Pick<Cobro, 'parte' | 'clienteId'>, lista: ClienteCobro[]): string {
  const propio = claveCliente(c.parte, c.clienteId);
  if (c.parte === 'web') return lista.find((x) => x.webId === c.clienteId)?.clave ?? propio;
  return propio;
}

// ---------- Cuotas de los planes de redes ----------

/** Id fijo de la cuota del plan de un cliente de redes. */
export const idCuotaPlan = (clienteId: Id) => `plan-${clienteId}`;
export const idCobroProyecto = (proyectoId: Id) => `proyecto-${proyectoId}`;
export const idCobroPack = (packId: Id) => `pack-${packId}`;

/** Lo que tendría que pagar al mes un cliente según su plan (0 si no tiene, no tiene precio o está archivado). */
export function cuotaSegunPlan(cliente: Cliente, plan: Plan | undefined): number {
  return cliente.activo && plan?.precio ? plan.precio : 0;
}

/** Cómo está el cliente ahora (lo que se apunta al decidir su cuota). */
export const vistoDe = (cliente: Cliente, plan: Plan | undefined): PlanVisto => ({
  planId: plan ? plan.id : null,
  precio: plan?.precio ?? null,
  activo: cliente.activo,
});

const mismoVisto = (a: PlanVisto | null, b: PlanVisto) => !!a && a.planId === b.planId && a.precio === b.precio && a.activo === b.activo;

/**
 * Un cliente de redes cuya cuota no está al día con su plan: no tiene cuota y
 * su plan tiene precio, o algo ha cambiado (el precio del plan, el plan, lo
 * ha archivado…) desde la última vez que se decidió.
 */
export interface CambioCuota {
  cliente: Cliente;
  plan: Plan | undefined;
  cobro: Cobro | null;
  /** Lo que paga ahora (la última cuota programada, con su IVA). */
  actual: number;
  /** El IVA de lo que paga ahora, en %. */
  ivaActual: number;
  /** Lo que tocaría según su plan, sin IVA (los precios de los planes van sin IVA). */
  nueva: number;
  /** Lo que se apunta al decidir, para no volver a preguntar. */
  visto: PlanVisto;
}

/**
 * Una cuota de plan vacía: solo recuerda lo que se decidió (no cobrarle) y no
 * tiene nada que enseñar (ni cuotas ni nada cobrado).
 */
export const esMarcador = (c: Cobro) => c.origen === 'plan' && c.mensual && !c.tramos.some((t) => t.cuota > 0) && !c.plazos.some((p) => p.pagos.length > 0);

/** La cuota del plan de cada cliente de redes (si por lo que fuera hay dos, la que tiene algo). */
function cuotasDePlan(cobros: Cobro[]): Map<Id, Cobro> {
  const res = new Map<Id, Cobro>();
  for (const c of cobros) {
    if (c.origen !== 'plan') continue;
    const otra = res.get(c.clienteId);
    if (!otra || (esMarcador(otra) && !esMarcador(c))) res.set(c.clienteId, c);
  }
  return res;
}

/** La cuota del plan de un cliente de redes (también la vacía), si tiene. */
export const cuotaDePlan = (cobros: Cobro[], clienteId: Id): Cobro | null => cuotasDePlan(cobros).get(clienteId) ?? null;

/**
 * Los cobros mensuales que se le hicieron a mano a un cliente de redes y aún
 * se cobran: si se le añade la cuota del plan, se sumarían. Uno de ellos
 * puede pasar a ser su cuota (ver `adoptarCuota`).
 */
export function mensualesPropios(cobros: Cobro[], clienteId: Id): Cobro[] {
  return cobros.filter((x) => x.parte === 'redes' && x.clienteId === clienteId && x.origen === 'manual' && x.mensual && cuotaFinal(x) > 0);
}

/** El cliente tal y como quedaría con otro plan: lo que habría que decidir de su cuota. */
export function cambioDePlan(cliente: Cliente, plan: Plan | undefined, cobros: Cobro[]): CambioCuota {
  const nuevo = { ...cliente, planId: plan ? plan.id : null };
  const cobro = cuotaDePlan(cobros, cliente.id);
  return {
    cliente: nuevo,
    plan,
    cobro,
    actual: cobro ? cuotaFinal(cobro) : 0,
    ivaActual: cobro ? ivaFinal(cobro) : 0,
    nueva: cuotaSegunPlan(nuevo, plan),
    visto: vistoDe(nuevo, plan),
  };
}

export function cuotasPorRevisar(clientes: Cliente[], planes: Plan[], cobros: Cobro[]): CambioCuota[] {
  const porId = new Map(planes.map((p) => [p.id, p]));
  const cuotas = cuotasDePlan(cobros);
  const res: CambioCuota[] = [];
  for (const cliente of clientes) {
    const plan = cliente.planId ? porId.get(cliente.planId) : undefined;
    const visto = vistoDe(cliente, plan);
    const nueva = cuotaSegunPlan(cliente, plan);
    const cobro = cuotas.get(cliente.id) ?? null;
    if (!cobro) {
      if (nueva > 0) res.push({ cliente, plan, cobro, actual: 0, ivaActual: 0, nueva, visto });
    } else if (!mismoVisto(cobro.planVisto, visto)) {
      res.push({ cliente, plan, cobro, actual: cuotaFinal(cobro), ivaActual: ivaFinal(cobro), nueva, visto });
    }
  }
  return res;
}

/**
 * Lo que se decide para cada cliente: dejarle lo que paga, pasarle a lo de su
 * plan desde un mes (con ese IVA encima), ponerle otro precio (con IVA, si
 * lleva) desde un mes, o dejar de cobrarle desde un mes.
 */
export type DecisionCuota =
  | { tipo: 'mantener' }
  | { tipo: 'cambiar'; desde: Mes; iva: number }
  | { tipo: 'otro'; desde: Mes; cuota: number; iva: number }
  | { tipo: 'nada'; desde: Mes };

/** Lo que pagaría al mes con lo decidido (con IVA). `actual`: lo que paga ahora (si se adopta un cobro suyo, el de ese cobro). */
export function cuotaDecidida(cambio: CambioCuota, d: DecisionCuota, actual = cambio.actual): number {
  if (d.tipo === 'mantener') return actual;
  if (d.tipo === 'nada') return 0;
  return d.tipo === 'otro' ? d.cuota : conIva(cambio.nueva, d.iva);
}

/** Un cobro mensual hecho a mano que pasa a ser la cuota del plan: se queda con todo lo suyo (precios y lo cobrado). */
export const adoptarCuota = (c: Cobro): Cobro => ({ ...c, origen: 'plan', refId: null });

/** ¿Con lo nuevo pagaría lo mismo que ahora? (otro plan con el mismo precio, ya no se le cobraba…) */
export const pagaLoMismo = (c: CambioCuota) => !!c.cobro && c.actual === conIva(c.nueva, c.ivaActual);

export function cuotaNueva(cliente: Cliente): Cobro {
  const t = ahora();
  return {
    id: idCuotaPlan(cliente.id),
    parte: 'redes',
    clienteId: cliente.id,
    origen: 'plan',
    refId: null,
    concepto: '',
    mensual: true,
    plazos: [],
    tramos: [],
    dia: 1,
    planVisto: null,
    notas: '',
    creadoEn: t,
    actualizadoEn: t,
  };
}

/**
 * La cuota del cliente después de decidir. Se apunta lo visto para no volver
 * a preguntar. Con `adoptado`, ese cobro mensual suyo pasa a ser la cuota (y
 * la vacía que hubiera sobra: hay que borrarla).
 */
export function aplicarDecision(cambio: CambioCuota, decision: DecisionCuota, adoptado: Cobro | null = null): Cobro {
  let c = adoptado ? adoptarCuota(adoptado) : (cambio.cobro ?? cuotaNueva(cambio.cliente));
  if (decision.tipo === 'nada') c = cambiarCuota(c, decision.desde, 0, 0);
  else if (decision.tipo !== 'mantener') c = cambiarCuota(c, decision.desde, cuotaDecidida(cambio, decision), decision.iva);
  return { ...c, planVisto: cambio.visto };
}

// ---------- Cobros de la parte web ----------

export interface DatosProyecto {
  nombre: string;
  estado: EstadoProyecto;
  /** Fecha de la entrega, si tiene. */
  entrega: FechaISO | null;
}

/**
 * Los cobros tal y como cuentan: los plazos «al entregar» toman la fecha de
 * la entrega del proyecto, y lo de los proyectos que aún son propuesta va
 * aparte (es un presupuesto: no se debe hasta que lo aceptan).
 */
export function resolverCobros(cobros: Cobro[], proyecto: (id: Id) => DatosProyecto | undefined): { vivos: Cobro[]; presupuestos: Cobro[] } {
  const vivos: Cobro[] = [];
  const presupuestos: Cobro[] = [];
  for (const c of cobros) {
    // Las cuotas vacías solo recuerdan una decisión: no se enseñan.
    if (esMarcador(c)) continue;
    const p = c.origen === 'proyecto' && c.refId ? proyecto(c.refId) : undefined;
    if (!p) {
      vivos.push(c);
      continue;
    }
    const conFechas = p.entrega && c.plazos.some((x) => x.alEntregar)
      ? { ...c, plazos: c.plazos.map((x) => (x.alEntregar ? { ...x, fecha: p.entrega! } : x)) }
      : c;
    (p.estado === 'propuesta' ? presupuestos : vivos).push(conFechas);
  }
  return { vivos, presupuestos };
}

/**
 * Al aceptar una propuesta, lo que tocaba cobrar antes (la señal, el primer
 * plazo) pasa a hoy: no se ha retrasado, es que no estaba aceptado.
 */
export function alAceptarProyecto(c: Cobro, hoy: FechaISO): Cobro {
  if (!c.plazos.some((p) => !p.alEntregar && p.fecha < hoy && !estaCobrado(p))) return c;
  return { ...c, plazos: c.plazos.map((p) => (!p.alEntregar && p.fecha < hoy && !estaCobrado(p) ? { ...p, fecha: hoy } : p)).sort(porFecha) };
}

/**
 * Al entregar un proyecto que no tiene fecha de entrega, lo de «al entregar»
 * pasa a hoy (si estaba previsto para más adelante).
 */
export function alEntregarProyecto(c: Cobro, hoy: FechaISO): Cobro {
  if (!c.plazos.some((p) => p.alEntregar && p.fecha > hoy && !estaCobrado(p))) return c;
  return { ...c, plazos: c.plazos.map((p) => (p.alEntregar && p.fecha > hoy && !estaCobrado(p) ? { ...p, fecha: hoy } : p)).sort(porFecha) };
}

/** Plazos de un cobro nuevo de un proyecto o un pack (o de uno suelto). */
export function cobroPuntual(datos: Pick<Cobro, 'id' | 'parte' | 'clienteId' | 'origen' | 'refId' | 'concepto'>, plazos: Plazo[]): Cobro {
  const t = ahora();
  return { ...datos, mensual: false, plazos, tramos: [], dia: 1, planVisto: null, notas: '', creadoEn: t, actualizadoEn: t };
}

/** Un cobro que sale de un proyecto o un pack que se borra: si ya se ha cobrado algo, se queda como suelto. */
export function alBorrarOrigen(c: Cobro, nombre: string): Cobro | null {
  if (!c.plazos.some((p) => p.pagos.length > 0)) return null;
  return { ...c, origen: 'manual', refId: null, concepto: c.concepto || nombre };
}

/** ¿Hay algo cobrado? (para avisar antes de borrar) */
export const tienePagos = (c: Cobro) => c.plazos.some((p) => p.pagos.length > 0);


// ---------- IVA de cada trimestre ----------

export interface Trimestre {
  anio: number;
  /** 1 a 4. */
  n: number;
}

export function trimestreDe(f: FechaISO): Trimestre {
  return { anio: Number(f.slice(0, 4)), n: Math.floor((Number(f.slice(5, 7)) - 1) / 3) + 1 };
}

export const trimestreAnterior = (t: Trimestre): Trimestre => (t.n === 1 ? { anio: t.anio - 1, n: 4 } : { anio: t.anio, n: t.n - 1 });

/** Primer y último mes de un trimestre. */
export function mesesTrimestre(t: Trimestre): { desde: Mes; hasta: Mes } {
  const primero = (t.n - 1) * 3 + 1;
  const m = (x: number) => `${t.anio}-${String(x).padStart(2, '0')}`;
  return { desde: m(primero), hasta: m(primero + 2) };
}

/**
 * Hasta cuándo se puede pagar el IVA de un trimestre (modelo 303): hasta el
 * 20 del mes siguiente, y el del cuarto, hasta el 30 de enero. Si ese día cae
 * en sábado o domingo, el plazo acaba el lunes.
 */
export function limiteTrimestre(t: Trimestre): FechaISO {
  let f = t.n === 4 ? `${t.anio + 1}-01-30` : `${t.anio}-${String(t.n * 3 + 1).padStart(2, '0')}-20`;
  while (diaSemana(f) >= 5) f = sumarDias(f, 1);
  return f;
}

export interface IvaTrimestre {
  /** El IVA que toca pagar a Hacienda. */
  iva: number;
  /** Lo vuestro: lo que va sin IVA de esos mismos cobros. */
  base: number;
  /** Del IVA, lo de plazos que aún no tienen la factura marcada (solo al facturar). */
  sinFactura: number;
  /** Del IVA, lo que los clientes aún no han pagado: se paga igual a Hacienda, así que hay que adelantarlo. */
  sinCobrar: number;
  /** Cuántos plazos o cuotas con IVA cuentan. */
  plazos: number;
}

/**
 * El IVA de un trimestre, como se declara:
 * - Lo normal: cada plazo o cuota cuenta en su fecha (cuando se puede
 *   cobrar), se haya cobrado o no. Lo que se cobró antes de esa fecha (un
 *   adelanto) cuenta cuando se cobró.
 * - Con criterio de caja: cuenta lo que se cobra, cuando se cobra; lo que el
 *   31 de diciembre del año siguiente aún no se ha cobrado, cuenta ese día.
 * Los presupuestos sin aceptar solo cuentan por lo que ya se haya cobrado.
 * Solo cuenta lo que lleva IVA, y lo pagado de más no cuenta.
 */
export function ivaDelTrimestre(cobros: Cobro[], t: Trimestre, criterioCaja: boolean, presupuestos: Cobro[] = []): IvaTrimestre {
  const { desde, hasta } = mesesTrimestre(t);
  const res: IvaTrimestre = { iva: 0, base: 0, sinFactura: 0, sinCobrar: 0, plazos: 0 };
  const dentro = (f: FechaISO) => {
    const m = mesDeFecha(f);
    return m >= desde && m <= hasta;
  };
  // Los pagos pueden adelantar cuotas hasta dos años.
  const horizonte = sumarMeses(hasta, MESES_ADELANTO);
  const contar = (p: Plazo, presupuesto: boolean) => {
    if (p.iva <= 0 || p.importe <= 0) return;
    const cubierto = cubiertoPorPagos(p);
    const ivas = ivaDePagos(p);
    const ivaPlazo = ivaDentro(p.importe, p.iva);
    const ivaCobrado = ivas.reduce((n, x) => n + x, 0);
    let iva = 0;
    let total = 0;
    // Lo que se cobra antes de que cuente lo demás (con caja, hasta el tope; si no, antes de su fecha).
    const tope = criterioCaja ? `${Number(p.fecha.slice(0, 4)) + 1}-12-31` : p.fecha;
    let ivaAntes = 0;
    let totalAntes = 0;
    p.pagos.forEach((x, i) => {
      const cuentaAlCobrar = presupuesto || (criterioCaja ? x.fecha <= tope : x.fecha < tope);
      if (!cuentaAlCobrar) return;
      ivaAntes += ivas[i];
      totalAntes += cubierto[i];
      if (dentro(x.fecha)) {
        iva += ivas[i];
        total += cubierto[i];
      }
    });
    // El resto cuenta de golpe: en su fecha o, con caja, el último día.
    if (!presupuesto && dentro(tope) && totalAntes < p.importe) {
      iva += ivaPlazo - ivaAntes;
      total += p.importe - totalAntes;
      res.sinCobrar += ivaPlazo - ivaCobrado;
    }
    if (total <= 0) return;
    res.iva += iva;
    res.base += total - iva;
    if (!criterioCaja && !p.facturado) res.sinFactura += iva;
    res.plazos++;
  };
  for (const c of cobros) for (const p of plazosDe(c, horizonte)) contar(p, false);
  for (const c of presupuestos) for (const p of plazosDe(c, horizonte)) contar(p, true);
  return res;
}
