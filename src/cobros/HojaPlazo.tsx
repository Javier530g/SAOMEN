import { useState } from 'react';
import type { Cobro, FechaISO, MetodoPago, Pago, Plazo } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useIr } from '../estado/Navegacion';
import { useAviso } from '../componentes/Avisos';
import { Icono } from '../componentes/Icono';
import { Modal } from '../componentes/Modal';
import { fechaLarga, hoyISO, mesActual, nombreMes } from '../logica/fechas';
import {
  centimosDeTexto,
  conPlazo,
  cuotaEn,
  formatoEuros,
  mesDeCuota,
  plazosDe,
  sumaPagos,
  textoDeCentimos,
  todosLosPlazos,
  type ClienteCobro,
} from '../logica/cobros';
import { diaConMes } from '../web/comunesWeb';
import { Monograma } from '../web/visual';
import { useCobros } from './EstadoCobros';
import { ChipsMetodo, colorCliente, ETIQUETA_METODO, textoPlazo } from './comunes';
import { estadoVisual } from './visual';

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
  const [facturado, setFacturado] = useState(base.facturado);
  const [otro, setOtro] = useState<string | null>(mes && !saltado && base.importe !== cuota ? textoDeCentimos(base.importe) : null);
  const [nuevo, setNuevo] = useState<{ importe: string; fecha: FechaISO; metodo: MetodoPago | null } | null>(null);

  const cobrado = sumaPagos(pagos);
  const otroImporte = otro === null ? null : centimosDeTexto(otro);
  // Lo que vale el plazo con lo que se está cambiando (lo que se guardaría).
  const importe = otro !== null ? (otroImporte ?? base.importe) : !mes ? base.importe : saltado ? 0 : cuota;
  const falta = Math.max(0, importe - cobrado);
  const actual: Plazo = { ...visto, importe, pagos };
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
  const cambiado = pagos !== base.pagos || facturado !== base.facturado || importe !== base.importe;

  /** Los botones grandes: guardan al momento (con lo que se haya cambiado) y se puede deshacer. */
  const guardarCon = (p: Partial<Plazo>, texto: string) => {
    acciones.guardarCobro(conPlazo(guardado, { ...base, pagos, facturado, importe, ...p }));
    onCerrar();
    aviso(texto, 'ok', () => acciones.guardarCobro(guardado));
  };

  function guardar() {
    if (errorOtro || nuevo || !cambiado) return;
    acciones.guardarCobro(conPlazo(guardado, { ...base, pagos, facturado, importe }));
    onCerrar();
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
          {(errorOtro || nuevo) && <span className="pie-error">{nuevo ? 'Añade el pago o cancélalo antes de guardar.' : errorOtro}</span>}
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" onClick={guardar} disabled={!cambiado || !!nuevo || !!errorOtro}>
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
          <span className="hoja-plazo-estado">{presupuesto ? 'Presupuesto: aún es una propuesta' : estadoTexto}</span>
          <span className="tenue hoja-plazo-fecha">
            {visto.alEntregar && !presupuesto ? 'Al entregar · ' : ''}
            {fechaLarga(visto.fecha)}
          </span>
        </div>

        {!presupuesto && (
          <div className="hoja-plazo-acciones">
            {nada ? (
              <button className="boton boton-primario boton-grande" onClick={() => guardarCon({ importe: cuota }, `${nombreDelMes}: vuelve a cobrarse`)}>
                <Icono nombre="sincronizar" /> Volver a cobrarlo
              </button>
            ) : (
              falta > 0 && (
                <>
                  <button
                    className="boton boton-primario boton-grande boton-cobrado"
                    disabled={!!errorOtro || !!nuevo}
                    onClick={() => guardarCon({ pagos: [...pagos, { fecha: hoy, importe: falta, metodo: null }] }, `Cobrado: ${formatoEuros(falta)}`)}
                  >
                    <Icono nombre="check" /> Cobrado{cobrado > 0 ? ` (faltan ${formatoEuros(falta)})` : ''}
                  </button>
                  {mes && pagos.length === 0 && !nuevo && (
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
            La cuota normal es de {formatoEuros(cuota)}. Este mes no cuenta como deuda ni sale en «Con retraso».
          </p>
        ) : (
          <>
            <h3 className="ficha-plazo-titulo">Pagos</h3>
            {pagos.length === 0 && !nuevo && <p className="tenue pequeno">Aún no ha llegado nada.</p>}
            {pagos.length > 0 && (
              <ul className="lista-pagos">
                {pagos.map((x, i) => (
                  <li key={`${x.fecha}-${i}`} className="fila-pago">
                    <span className="fila-pago-icono">
                      <Icono nombre="check" tam={14} />
                    </span>
                    <span className="fila-pago-textos">
                      <b>{formatoEuros(x.importe)}</b>
                      <span className="tenue pequeno">
                        {diaConMes(x.fecha)}
                        {x.metodo && ` · ${ETIQUETA_METODO[x.metodo]}`}
                      </span>
                    </span>
                    <button className="boton-icono" aria-label={`Quitar el pago de ${formatoEuros(x.importe)}`} onClick={() => setPagos(pagos.filter((_, j) => j !== i))}>
                      <Icono nombre="papelera" tam={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {nuevo ? (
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
                <button className="boton boton-suave boton-pequeno" onClick={() => setNuevo({ importe: textoDeCentimos(falta), fecha: hoy, metodo: null })}>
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
                      Importe de {nombreDelMes} <span className="tenue">(la cuota normal es {formatoEuros(cuota)})</span>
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
