import { useState } from 'react';
import type { Cobro, FechaISO, MetodoPago, Pago, Plazo } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useIr } from '../estado/Navegacion';
import { useAviso } from '../componentes/Avisos';
import { Icono } from '../componentes/Icono';
import { Modal } from '../componentes/Modal';
import { fechaLarga, hoyISO, mesActual, mesDeFecha, nombreMes, nombreMesCapital, sumarMeses } from '../logica/fechas';
import {
  centimosDeTexto,
  desgloseIva,
  cobradoDe,
  conPlazo,
  cuotaEn,
  formatoEuros,
  mesDeCuota,
  moverPago,
  noSeCobra,
  pendienteDe,
  plazosDe,
  sumaPagos,
  textoDeCentimos,
  todosLosPlazos,
  type ClienteCobro,
} from '../logica/cobros';
import { diaConMes } from '../web/comunesWeb';
import { Monograma } from '../web/visual';
import { useCobros } from './EstadoCobros';
import { ChipsMetodo, colorCliente, conIvaAparte, ETIQUETA_METODO, textoPlazo } from './comunes';
import { diaYMes, estadoVisual } from './visual';
import { ivaDePagos, ivaQueLlega } from '../logica/cuentaIva';
import { useCondiciones } from './Condiciones';

/**
 * Un plazo o la cuota de un mes, en grande, con lo que se suele hacer a un
 * toque: marcarlo cobrado o, en una cuota, que ese mes no se cobra (o
 * volver a cobrarlo). Esos botones guardan al momento, con «Deshacer». Lo
 * demás (pagos sueltos, otro importe, la factura) se guarda con «Guardar»;
 * cerrar no guarda nada.
 */
export function HojaPlazo({
  cobroId,
  plazoId,
  presupuesto = false,
  conEnlace = false,
  onCerrar,
}: {
  cobroId: string;
  plazoId: string;
  presupuesto?: boolean;
  /** Fuera de la página del cobro: enseña de qué cobro es y lleva a él. */
  conEnlace?: boolean;
  onCerrar: () => void;
}) {
  const { datos } = useDatos();
  const c = useCobros();
  const cond = useCondiciones();
  const guardado = datos.cobros.find((x) => x.id === cobroId);
  const visto = c.vivos.find((x) => x.id === cobroId) ?? c.presupuestos.find((x) => x.id === cobroId) ?? guardado;
  const mes = mesDeCuota(plazoId);
  const item = visto ? todosLosPlazos([visto], mes ?? mesActual()).find((i) => i.plazo.id === plazoId) : undefined;
  const base = guardado ? (guardado.mensual && mes ? plazosDe(guardado, mes) : guardado.plazos).find((p) => p.id === plazoId) : undefined;
  if (!guardado || !visto || !item || !base) return null;
  return (
    <Hoja
      key={`${cobroId}-${plazoId}`}
      guardado={guardado}
      base={base}
      visto={item.plazo}
      titulo={textoPlazo(item)}
      concepto={c.concepto(visto)}
      cliente={c.clienteDe(visto)}
      presupuesto={presupuesto}
      conEnlace={conEnlace}
      metodoHabitual={cond.metodoDe(c.claveDe(guardado))}
      onCerrar={onCerrar}
    />
  );
}

function Hoja({
  guardado,
  base,
  visto,
  titulo,
  concepto,
  cliente,
  presupuesto,
  conEnlace,
  metodoHabitual,
  onCerrar,
}: {
  guardado: Cobro;
  /** El plazo tal y como está guardado (es el que se cambia). */
  base: Plazo;
  /** El plazo tal y como se ve (lo de «al entregar», con la fecha de la entrega). */
  visto: Plazo;
  titulo: string;
  concepto: string;
  cliente: ClienteCobro | undefined;
  presupuesto: boolean;
  conEnlace: boolean;
  /** Cómo suele pagar el cliente: se pone al apuntar un pago. */
  metodoHabitual: MetodoPago | null;
  onCerrar: () => void;
}) {
  const { acciones } = useDatos();
  const ir = useIr();
  const aviso = useAviso();
  const hoy = hoyISO();
  // Solo las cuotas de un mes que se cobra pueden no cobrarse o tener otro importe.
  const mesCuota = guardado.mensual ? mesDeCuota(base.id) : null;
  const cuota = mesCuota ? cuotaEn(guardado, mesCuota) : 0;
  const mes = cuota > 0 ? mesCuota : null;
  const saltado = !!mes && base.importe === 0 && base.pagos.length === 0;

  const [pagos, setPagos] = useState<Pago[]>(base.pagos);
  // Cuándo tocaba cobrarlo (de qué mes es). En un cobro de una vez con un solo
  // pago del mismo día, van juntos: si se cambia el día del pago, cambia también.
  const [fecha, setFecha] = useState(base.fecha);
  const [facturado, setFacturado] = useState(base.facturado);
  const [otro, setOtro] = useState<string | null>(mes && !saltado && base.importe !== cuota ? textoDeCentimos(base.importe) : null);
  const [nuevo, setNuevo] = useState<{ importe: string; fecha: FechaISO; metodo: MetodoPago | null } | null>(null);
  /** El pago que se está cambiando (su posición) y cómo va quedando. */
  const [cambiando, setCambiando] = useState<{ i: number; importe: string; fecha: FechaISO; metodo: MetodoPago | null; mes: string } | null>(null);

  const cobrado = sumaPagos(pagos);
  const otroImporte = otro === null ? null : centimosDeTexto(otro);
  // Lo que vale el plazo con lo que se está cambiando (lo que se guardaría).
  // Un mes que ya no tiene cuota (se cambió el primer mes) vale lo que tenga pagado.
  const importe = otro !== null ? (otroImporte ?? base.importe) : mes ? (saltado ? 0 : cuota) : mesCuota ? Math.min(base.importe, cobrado) : base.importe;
  const falta = Math.max(0, importe - cobrado);
  const actual: Plazo = { ...visto, fecha: fecha !== base.fecha ? fecha : visto.fecha, importe, pagos };
  const enlazada = !mesCuota && !base.alEntregar && pagos.length === 1 && pagos[0].fecha === fecha;
  const e = estadoVisual(actual, hoy);
  const nada = e === 'nada';

  const errorOtro =
    otro === null
      ? null
      : otroImporte === null
        ? 'Escribe el importe de este mes.'
        : otroImporte < cobrado
          ? `Ya se han cobrado ${formatoEuros(cobrado)}: no puede ser menos.`
          : otroImporte === 0
            ? 'Para no cobrarlo, usa «No se cobra este mes».'
            : null;
  const importeNuevo = nuevo ? centimosDeTexto(nuevo.importe) : null;
  const errorNuevo = !nuevo
    ? null
    : importeNuevo === null || importeNuevo <= 0
      ? 'Escribe un importe.'
      : importeNuevo > falta
        ? `Solo faltan ${formatoEuros(falta)}.`
        : null;
  const importeCambiando = cambiando ? centimosDeTexto(cambiando.importe) : null;
  const maxCambiando = cambiando ? importe - (cobrado - pagos[cambiando.i].importe) : 0;
  const errorCambiando = !cambiando
    ? null
    : importeCambiando === null || importeCambiando <= 0
      ? 'Escribe un importe.'
      : importeCambiando > maxCambiando
        ? `No puede pasar de ${formatoEuros(maxCambiando)}.`
        : null;
  const cambiado = pagos !== base.pagos || facturado !== base.facturado || importe !== base.importe || fecha !== base.fecha;

  // Meses a los que se puede pasar un pago (cuotas): los que tienen cuota y les falta al menos lo que es.
  const conCambios = (): Cobro => conPlazo(guardado, { ...base, fecha, pagos, facturado, importe });
  const mesesDestino = (i: number): { mes: string; texto: string }[] => {
    if (!guardado.mensual || !mesCuota) return [];
    const cobro = conCambios();
    const pago = pagos[i];
    return plazosDe(cobro, sumarMeses(mesActual(), 12))
      .map((p) => ({ p, m: mesDeCuota(p.id) }))
      .filter(({ p, m }) => m && m !== mesCuota && cuotaEn(cobro, m) > 0 && (noSeCobra(p) ? cuotaEn(cobro, m) : pendienteDe(p)) >= pago.importe)
      .map(({ p, m }) => ({ mes: m!, texto: `${nombreMesCapital(m!)} · ${noSeCobra(p) ? 'estaba como «no se cobra»' : cobradoDe(p) > 0 ? `faltan ${formatoEuros(pendienteDe(p))}` : 'sin cobrar'}` }));
  };

  /** Los botones grandes: guardan al momento (con lo que se haya cambiado) y se puede deshacer. */
  const guardarCon = (p: Partial<Plazo>, texto: string | ((nuevo: Cobro) => string)) => {
    const nuevo = conPlazo(guardado, { ...base, fecha, pagos, facturado, importe, ...p });
    acciones.guardarCobro(nuevo);
    onCerrar();
    aviso(typeof texto === 'string' ? texto : texto(nuevo), 'ok', () => acciones.guardarCobro(guardado));
  };
  /** Cobrado lo que falta, con el día en que llegó (y cuánto de eso es IVA). */
  const cobradoEl = (dia: FechaISO) =>
    guardarCon({ pagos: [...pagos, { fecha: dia, importe: falta, metodo: metodoHabitual }] }, (nuevo) =>
      conIvaAparte(`Cobrado: ${formatoEuros(falta)}${dia !== hoy ? ` · llegó el ${diaYMes(dia)}` : ''}`, ivaQueLlega(guardado, nuevo)),
    );
  const ivasPagos = ivaDePagos({ ...actual, pagos });

  function guardar() {
    if (errorOtro || nuevo || cambiando || !cambiado) return;
    acciones.guardarCobro(conPlazo(guardado, { ...base, fecha, pagos, facturado, importe }));
    onCerrar();
  }

  /** Pasa el pago a la cuota de otro mes: se guarda al momento (con lo que se haya cambiado aquí) y se puede deshacer. */
  function pasarDeMes(i: number, aMes: string) {
    const res = moverPago(conCambios(), { ...base, fecha, pagos, facturado, importe }, i, aMes);
    if (!res) return;
    acciones.guardarCobro(res);
    onCerrar();
    aviso(`Pago pasado a ${nombreMes(aMes, false)}`, 'ok', () => acciones.guardarCobro(guardado));
  }

  function aplicarCambio() {
    if (!cambiando || errorCambiando || importeCambiando === null) return;
    const i = cambiando.i;
    const pago: Pago = { fecha: cambiando.fecha, importe: importeCambiando, metodo: cambiando.metodo };
    setPagos(pagos.map((x, j) => (j === i ? pago : x)).sort((a, b) => a.fecha.localeCompare(b.fecha)));
    if (enlazada) setFecha(cambiando.fecha);
    setCambiando(null);
  }

  function anadir() {
    if (!nuevo || errorNuevo || importeNuevo === null) return;
    setPagos([...pagos, { fecha: nuevo.fecha, importe: importeNuevo, metodo: nuevo.metodo }].sort((a, b) => a.fecha.localeCompare(b.fecha)));
    setNuevo(null);
  }

  const nombreDelMes = mes ? nombreMes(mes, false) : '';
  const estadoTexto = nada
    ? 'Este mes no se cobra'
    : e === 'cobrado'
      ? 'Cobrado'
      : e === 'parcial'
        ? `Cobrado ${formatoEuros(cobrado)} · faltan ${formatoEuros(falta)}`
        : e === 'retrasado'
          ? 'Sin cobrar, con retraso'
          : e === 'hoy'
            ? 'Se cobra hoy'
            : 'Por cobrar';

  return (
    <Modal
      abierto
      titulo={titulo}
      onCerrar={onCerrar}
      ancho={460}
      pie={
        <>
          {(errorOtro || nuevo || cambiando) && (
            <span className="pie-error">{nuevo ? 'Añade el pago o cancélalo antes de guardar.' : cambiando ? 'Termina de cambiar el pago antes de guardar.' : errorOtro}</span>
          )}
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" onClick={guardar} disabled={!cambiado || !!nuevo || !!cambiando || !!errorOtro}>
            Guardar
          </button>
        </>
      }
    >
      <div className="hoja-plazo" style={colorCliente(cliente)}>
        {conEnlace && (
          <button className="hoja-plazo-cobro" onClick={() => (onCerrar(), ir(`/cobros/${guardado.id}`))}>
            <Monograma cliente={cliente} tam={32} />
            <span>
              <b>{cliente?.nombre ?? 'Cliente borrado'}</b>
              <span className="tenue">{concepto}</span>
            </span>
            <span className="hoja-plazo-ver">
              Ver todo <Icono nombre="der" tam={14} />
            </span>
          </button>
        )}

        <div className={`hoja-plazo-heroe ec-${presupuesto ? 'pendiente' : e}`}>
          <span className="hoja-plazo-icono">
            <Icono nombre={nada ? 'cerrar' : e === 'cobrado' ? 'check' : e === 'retrasado' ? 'alerta' : 'euro'} tam={26} />
          </span>
          <b>{nada ? formatoEuros(cuota) : formatoEuros(importe)}</b>
          {!nada && actual.iva > 0 && <span className="desglose-iva">{desgloseIva(importe, actual.iva)}</span>}
          <span className="hoja-plazo-estado">{presupuesto ? 'Presupuesto: aún es una propuesta' : estadoTexto}</span>
          <span className="tenue hoja-plazo-fecha">
            <Icono nombre="calendario" tam={14} />
            {visto.alEntregar && !presupuesto ? 'Al entregar · ' : ''}
            {e === 'cobrado' ? 'Era del' : actual.fecha < hoy ? 'Tocaba el' : 'Toca el'} {fechaLarga(actual.fecha).toLowerCase()}
          </span>
        </div>

        {!presupuesto && (
          <div className="hoja-plazo-acciones">
            {nada ? (
              mes && <button className="boton boton-primario boton-grande" onClick={() => guardarCon({ importe: cuota }, `${nombreDelMes}: vuelve a cobrarse`)}>
                <Icono nombre="sincronizar" /> Volver a cobrarlo
              </button>
            ) : (
              falta > 0 && (
                <>
                  {actual.fecha < hoy ? (
                    <div className="llegada-pago" role="group" aria-label="¿Cuándo llegó el dinero?">
                      <span className="llegada-pago-pregunta">
                        <Icono nombre="check" tam={16} /> Cobrado{cobrado > 0 ? ` (faltan ${formatoEuros(falta)})` : ''}: ¿cuándo llegó?
                      </span>
                      <div className="llegada-pago-botones">
                        <button className="boton boton-primario boton-grande boton-cobrado" disabled={!!errorOtro || !!nuevo || !!cambiando} onClick={() => cobradoEl(hoy)}>
                          Hoy
                        </button>
                        <button className="boton boton-grande boton-cobrado-suave" disabled={!!errorOtro || !!nuevo || !!cambiando} onClick={() => cobradoEl(actual.fecha)}>
                          El {diaYMes(actual.fecha)}
                          <small>cuando tocaba</small>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button className="boton boton-primario boton-grande boton-cobrado" disabled={!!errorOtro || !!nuevo || !!cambiando} onClick={() => cobradoEl(hoy)}>
                      <Icono nombre="check" /> Cobrado{cobrado > 0 ? ` (faltan ${formatoEuros(falta)})` : ''}
                    </button>
                  )}
                  {mes && pagos.length === 0 && !nuevo && !cambiando && (
                    <button className="boton boton-grande" onClick={() => guardarCon({ importe: 0, facturado: false }, `${nombreDelMes}: no se cobra`)}>
                      <Icono nombre="cerrar" /> No se cobra este mes
                    </button>
                  )}
                </>
              )
            )}
          </div>
        )}

        {nada ? (
          <p className="tenue pequeno">
            {mes ? `La cuota normal es de ${formatoEuros(cuota)}. Este mes no cuenta como deuda ni sale en «Con retraso».` : 'Este mes ya no tiene cuota.'}
          </p>
        ) : (
          <>
            <h3 className="ficha-plazo-titulo">Pagos</h3>
            {pagos.length === 0 && !nuevo && <p className="tenue pequeno">Aún no ha llegado nada.</p>}
            {pagos.length > 0 && (
              <ul className="lista-pagos">
                {pagos.map((x, i) =>
                  cambiando?.i === i ? (
                    <li key={`${x.fecha}-${i}`} className="nuevo-pago cambiar-pago">
                      <div className="nuevo-pago-fila">
                        <div className="entrada-euros">
                          <input
                            inputMode="decimal"
                            aria-label="Importe del pago"
                            value={cambiando.importe}
                            onChange={(ev) => setCambiando({ ...cambiando, importe: ev.target.value })}
                            autoFocus
                          />
                          <span>€</span>
                        </div>
                        <input
                          type="date"
                          aria-label="Fecha del pago"
                          value={cambiando.fecha}
                          max={hoy}
                          onChange={(ev) => ev.target.value && setCambiando({ ...cambiando, fecha: ev.target.value })}
                        />
                      </div>
                      <ChipsMetodo valor={cambiando.metodo} onCambiar={(metodo) => setCambiando({ ...cambiando, metodo })} />
                      {errorCambiando && <span className="peligro-texto pequeno">{errorCambiando}</span>}
                      {enlazada && mesDeFecha(cambiando.fecha) !== mesDeFecha(fecha) && (
                        <span className="aviso-suave pequeno">
                          <Icono nombre="calendario" tam={14} /> El cobro pasa también a {nombreMes(mesDeFecha(cambiando.fecha), false)}: contará en ese mes.
                        </span>
                      )}
                      {mesCuota && (
                        <PasarDeMes
                          mesActualDelPago={mesCuota}
                          opciones={mesesDestino(i)}
                          valor={cambiando.mes}
                          onCambiar={(m) => setCambiando({ ...cambiando, mes: m })}
                        />
                      )}
                      <div className="nuevo-pago-botones">
                        <button
                          className="boton boton-pequeno boton-peligro-suave"
                          onClick={() => (setPagos(pagos.filter((_, j) => j !== i)), setCambiando(null))}
                        >
                          <Icono nombre="papelera" tam={16} /> Quitar
                        </button>
                        <span className="nuevo-pago-hueco" />
                        <button className="boton boton-pequeno" onClick={() => setCambiando(null)}>
                          Cancelar
                        </button>
                        {mesCuota && cambiando.mes !== mesCuota ? (
                          <button className="boton boton-primario boton-pequeno" onClick={() => pasarDeMes(i, cambiando.mes)}>
                            Pasar a {nombreMes(cambiando.mes, false)}
                          </button>
                        ) : (
                          <button className="boton boton-primario boton-pequeno" onClick={aplicarCambio} disabled={!!errorCambiando}>
                            Listo
                          </button>
                        )}
                      </div>
                    </li>
                  ) : (
                    <li key={`${x.fecha}-${i}`}>
                      <button
                        className="fila-pago"
                        disabled={!!cambiando || !!nuevo}
                        onClick={() => setCambiando({ i, importe: textoDeCentimos(x.importe), fecha: x.fecha, metodo: x.metodo, mes: mesCuota ?? '' })}
                        aria-label={`Cambiar el pago de ${formatoEuros(x.importe)}`}
                      >
                        <span className="fila-pago-icono">
                          <Icono nombre="check" tam={14} />
                        </span>
                        <span className="fila-pago-textos">
                          <b>{formatoEuros(x.importe)}</b>
                          <span className="tenue pequeno">
                            Llegó el {diaConMes(x.fecha).toLowerCase()}
                            {x.metodo && ` · ${ETIQUETA_METODO[x.metodo]}`}
                          </span>
                          {ivasPagos[i] > 0 && (
                            <span className="fila-pago-iva">
                              <i className="linea-iva-punto linea-iva-punto-base" /> {formatoEuros(x.importe - ivasPagos[i])} vuestro
                              <i className="linea-iva-punto linea-iva-punto-iva" /> {formatoEuros(ivasPagos[i])} IVA
                            </span>
                          )}
                        </span>
                        <span className="fila-pago-cambiar">
                          <Icono nombre="editar" tam={15} /> Cambiar
                        </span>
                      </button>
                    </li>
                  ),
                )}
              </ul>
            )}

            {cambiando ? null : nuevo ? (
              <div className="nuevo-pago">
                <div className="nuevo-pago-fila">
                  <div className="entrada-euros">
                    <input inputMode="decimal" aria-label="Importe del pago" value={nuevo.importe} onChange={(ev) => setNuevo({ ...nuevo, importe: ev.target.value })} autoFocus />
                    <span>€</span>
                  </div>
                  <input type="date" aria-label="Fecha del pago" value={nuevo.fecha} max={hoy} onChange={(ev) => ev.target.value && setNuevo({ ...nuevo, fecha: ev.target.value })} />
                </div>
                <ChipsMetodo valor={nuevo.metodo} onCambiar={(metodo) => setNuevo({ ...nuevo, metodo })} />
                {errorNuevo && nuevo.importe.trim() && <span className="peligro-texto pequeno">{errorNuevo}</span>}
                <div className="nuevo-pago-botones">
                  <button className="boton boton-pequeno" onClick={() => setNuevo(null)}>
                    Cancelar
                  </button>
                  <button className="boton boton-primario boton-pequeno" onClick={anadir} disabled={!!errorNuevo}>
                    Añadir pago
                  </button>
                </div>
              </div>
            ) : (
              falta > 0 &&
              !presupuesto && (
                <button className="boton boton-suave boton-pequeno" onClick={() => setNuevo({ importe: textoDeCentimos(falta), fecha: hoy, metodo: metodoHabitual })}>
                  <Icono nombre="mas" tam={16} /> Apuntar otra cantidad u otra fecha
                </button>
              )
            )}

            {mes && !presupuesto && (
              <div className="hoja-plazo-otro">
                {otro === null ? (
                  <button className="boton boton-suave boton-pequeno" onClick={() => setOtro(textoDeCentimos(importe || cuota))}>
                    <Icono nombre="editar" tam={16} /> Este mes, otro importe
                  </button>
                ) : (
                  <div className="campo">
                    <label className="campo-etiqueta" htmlFor="importe-mes">
                      Importe de {nombreDelMes}
                      {base.iva > 0 ? ', con IVA' : ''} <span className="tenue">(la cuota normal es {formatoEuros(cuota)})</span>
                    </label>
                    <div className="hoja-plazo-otro-fila">
                      <div className="entrada-euros">
                        <input id="importe-mes" inputMode="decimal" value={otro} onChange={(ev) => setOtro(ev.target.value)} autoFocus />
                        <span>€</span>
                      </div>
                      <button className="boton boton-pequeno" onClick={() => setOtro(null)}>
                        Cuota normal
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <label className="interruptor ficha-plazo-factura">
              <input type="checkbox" checked={facturado} onChange={(ev) => setFacturado(ev.target.checked)} />
              <span>
                <Icono nombre="factura" tam={16} /> Factura enviada
              </span>
            </label>
          </>
        )}
      </div>
    </Modal>
  );
}

/**
 * Para un pago apuntado en la cuota que no era: a qué mes pasa. Solo salen
 * los meses en los que cabe.
 */
function PasarDeMes({
  mesActualDelPago,
  opciones,
  valor,
  onCambiar,
}: {
  mesActualDelPago: string;
  opciones: { mes: string; texto: string }[];
  valor: string;
  onCambiar: (m: string) => void;
}) {
  if (opciones.length === 0) return null;
  return (
    <label className="campo pasar-de-mes">
      <span className="campo-etiqueta">¿De qué mes es este pago?</span>
      <select value={valor} onChange={(e) => onCambiar(e.target.value)}>
        <option value={mesActualDelPago}>{nombreMesCapital(mesActualDelPago)} (donde está ahora)</option>
        {opciones.map((o) => (
          <option key={o.mes} value={o.mes}>
            {o.texto}
          </option>
        ))}
      </select>
    </label>
  );
}
