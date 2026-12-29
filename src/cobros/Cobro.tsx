import { useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import type { Cobro, FechaISO, Mes, MetodoPago } from '../modelo/tipos';
import { Atras, CON_ATRAS, useIr } from '../estado/Navegacion';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Icono } from '../componentes/Icono';
import { Menu, type OpcionMenu } from '../componentes/Menu';
import { Modal, useConfirmar } from '../componentes/Modal';
import { ExtrasDelCobro } from '../pantallas/Extras';
import { hoyISO, mesActual, mesDeFecha, nombreMes, sumarMeses } from '../logica/fechas';
import {
  cambiarCuota,
  centimosDeTexto,
  cobradoDe,
  comoGuardado,
  cuotaEn,
  cuotaFinal,
  desgloseIva,
  escritoDe,
  idCuota,
  formatoEuros,
  ivaDentro,
  ivaEn,
  ivaFinal,
  modoDe,
  totalEscrito,
  type ModoIva,
  pendienteDe,
  plazosDe,
  registrarPago,
  resumenCobro,
  textoDeCentimos,
  todosLosPlazos,
  type ItemPlazo,
} from '../logica/cobros';
import { Monograma } from '../web/visual';
import { useCambiarPlan, useCobros } from './EstadoCobros';
import { useCondiciones } from './Condiciones';
import { AnilloCobro, ChipsMetodo, colorCliente, conIvaAparte, ETIQUETA_METODO, mesCorto, textoPlazo } from './comunes';
import { ivaDePagos, ivaQueLlega } from '../logica/cuentaIva';
import { HojaPlazo } from './HojaPlazo';
import { EditarCobro } from './EditarCobro';
import { CalendarioCuotas, diaYMes, estadoVisual, LeyendaCuotas, TiraPlazos } from './visual';
import { DibujoMensual } from './dibujos';
import { ayer, ElegirFecha, ElegirIva, ElegirMes, LineaIva, Seccion } from './PiezasCobro';

/** Un cobro: cuánto se ha cobrado, sus plazos o cuotas y apuntar pagos. */
export function PantallaCobro() {
  const { id = '' } = useParams();
  const { datos } = useDatos();
  const c = useCobros();
  const presupuesto = c.presupuestos.find((x) => x.id === id);
  const visto = c.vivos.find((x) => x.id === id) ?? presupuesto;
  const guardado = datos.cobros.find((x) => x.id === id);
  if (!visto || !guardado) return <Navigate to="/cobros" replace />;
  return <DetalleCobro key={id} visto={visto} guardado={guardado} presupuesto={!!presupuesto} />;
}

function DetalleCobro({ visto, guardado, presupuesto }: { visto: Cobro; guardado: Cobro; presupuesto: boolean }) {
  const { datos, acciones } = useDatos();
  const c = useCobros();
  const cambiarPlan = useCambiarPlan();
  const ir = useIr();
  const confirmar = useConfirmar();
  const aviso = useAviso();
  const [editando, setEditando] = useState(false);
  const [pagando, setPagando] = useState(false);
  const [cambiandoCuota, setCambiandoCuota] = useState(false);
  const [plazoAbierto, setPlazoAbierto] = useState<string | null>(null);
  const [verTodos, setVerTodos] = useState(false);
  const hoy = hoyISO();
  const mes = mesActual();
  const cliente = c.clienteDe(visto);
  const concepto = c.concepto(visto);
  const r = resumenCobro(visto, hoy);
  const total = presupuesto ? visto.plazos.reduce((n, p) => n + p.importe, 0) : r.total;

  const origen: OpcionMenu[] = [];
  if (visto.origen === 'plan') {
    origen.push({ texto: 'Plan y cuota', icono: 'planes', alPulsar: () => cambiarPlan(visto.clienteId) });
    origen.push({ texto: 'Ver la ficha de redes', icono: 'clientes', alPulsar: () => ir(`/clientes/${visto.clienteId}`) });
    origen.push({ texto: 'Ver los planes', icono: 'planes', alPulsar: () => ir('/planes') });
  } else if (visto.origen === 'proyecto' && visto.refId) {
    origen.push({ texto: 'Ver el proyecto', icono: 'navegador', alPulsar: () => ir(`/web/proyectos/${visto.refId}`) });
  } else if (visto.origen === 'pack') {
    origen.push({ texto: 'Ver la ficha web', icono: 'clientes', alPulsar: () => ir(`/web/clientes/${visto.clienteId}`) });
  }

  async function eliminar() {
    const cobrado = visto.plazos.reduce((n, p) => n + cobradoDe(p), 0);
    const ok = await confirmar({
      titulo: `¿Eliminar «${concepto}»?`,
      mensaje: (
        <>
          Se borrará este cobro{cobrado > 0 && <> y lo que consta como cobrado (<b>{formatoEuros(cobrado)}</b>)</>}. Esta acción no se puede deshacer.
        </>
      ),
      aceptar: 'Eliminar',
      peligro: true,
    });
    if (!ok) return;
    acciones.eliminarCobro(guardado.id);
    aviso('Cobro eliminado');
    ir(cliente ? `/cobros/clientes/${cliente.clave}` : '/cobros');
  }

  const plan = visto.origen === 'plan' ? datos.planes.find((p) => p.id === datos.clientes.find((x) => x.id === visto.clienteId)?.planId) : undefined;
  const ahora = visto.mensual ? cuotaEn(visto, mes) : 0;
  const final = visto.mensual ? cuotaFinal(visto) : 0;
  const cambioPrevisto = visto.mensual ? visto.tramos.find((t) => t.desde > mes) : undefined;
  const tramos = visto.tramos.slice().sort((a, b) => b.desde.localeCompare(a.desde));
  // Desde cuándo se cobra la cuota de ahora (el primer mes del tramo de ahora, si no ha cambiado de precio).
  const inicioCuota = visto.mensual && tramos.length > 0 ? tramos[tramos.length - 1].desde : null;
  const listaPlazos = visto.plazos.map((p) => diaYMes(p.fecha)).join(' · ');
  // El IVA de lo que se enseña arriba: la cuota de ahora (o la que viene), o todos los plazos.
  const desglose = visto.mensual
    ? desgloseIva(ahora || final, ahora ? ivaEn(visto, mes) : ivaFinal(visto))
    : (() => {
        const iva = visto.plazos.reduce((n, p) => n + ivaDentro(p.importe, p.iva), 0);
        return iva > 0 ? `${formatoEuros(total - iva)} + ${formatoEuros(iva)} de IVA` : null;
      })();
  // Todo lo que ha llegado de este cobro, lo último primero.
  const pagos = todosLosPlazos([visto], sumarMeses(mes, 60))
    .flatMap((item) => {
      const ivas = ivaDePagos(item.plazo);
      return item.plazo.pagos.map((pago, k) => ({ item, pago, k, iva: ivas[k] }));
    })
    .sort((a, b) => b.pago.fecha.localeCompare(a.pago.fecha));
  const ivaLlegado = pagos.reduce((n, x) => n + x.iva, 0);

  return (
    <div className="pantalla pantalla-cobro" style={colorCliente(cliente)}>
      <header className="cabecera cabecera-cliente">
        <Atras alternativa={cliente ? `/cobros/clientes/${cliente.clave}` : '/cobros'} />
        <Monograma cliente={cliente} tam={44} />
        <div className="cabecera-cliente-nombre">
          <h1>{concepto}</h1>
          <span className="tenue pequeno">
            {cliente ? (
              <Link to={`/cobros/clientes/${cliente.clave}`} state={CON_ATRAS} className="enlace-redes">
                {cliente.nombre}
              </Link>
            ) : (
              'Cliente borrado'
            )}
          </span>
        </div>
        <div className="cabecera-acciones">
          <button className="boton" onClick={() => setEditando(true)} aria-label="Editar el cobro" title="Editar el cobro">
            <Icono nombre="editar" /> <span className="texto-boton">Editar</span>
          </button>
          {!presupuesto && !r.terminado && (
            <button className="boton boton-primario" onClick={() => setPagando(true)}>
              <Icono nombre="euro" /> <span className="texto-boton">Apuntar pago</span>
            </button>
          )}
          {(origen.length > 0 || visto.origen === 'manual') && (
            <Menu
              opciones={[
                ...origen,
                ...(visto.origen === 'manual' ? [{ texto: 'Eliminar', icono: 'papelera' as const, peligro: true, alPulsar: eliminar }] : []),
              ]}
            />
          )}
        </div>
      </header>

      {presupuesto && (
        <p className="aviso-suave">
          El proyecto aún es una <b>propuesta</b>: esto no cuenta como deuda hasta que lo paséis a «En curso».
        </p>
      )}

      <section className="tarjeta heroe-cobro">
        <div className="heroe-cobro-arriba">
          <AnilloCobro cobrado={presupuesto ? 0 : r.cobrado} total={total} retrasado={presupuesto ? 0 : r.retrasado} tam={92} />
          <div className="heroe-cobro-textos">
            <span className="heroe-cobro-tipo">
              <span className="heroe-cobro-dibujo">
                {visto.mensual ? (
                  <DibujoMensual />
                ) : (
                  // Los pagos de verdad: uno por plazo, del ancho de lo que vale y con su color.
                  <span className="dibujo-puntual" aria-hidden="true">
                    {visto.plazos.map((p) => (
                      <span key={p.id} className={`ec-${presupuesto ? 'pendiente' : estadoVisual(p, hoy)}`} style={{ flexGrow: Math.max(1, p.importe) }} />
                    ))}
                  </span>
                )}
              </span>
              {visto.mensual ? `Cada mes, ${visto.dia === 31 ? 'el último día' : `el día ${visto.dia}`}` : visto.plazos.length === 1 ? 'De una vez' : `En ${visto.plazos.length} pagos`}
            </span>
            {visto.mensual ? (
              <>
                <b className="heroe-cobro-importe">
                  {formatoEuros(ahora || final)} <span>al mes</span>
                </b>
                {(ahora || final) > 0 && <span className="desglose-iva">{desglose ?? 'Sin IVA'}</span>}
                <span className="heroe-cobro-sub">
                  {ahora > 0 ? (inicioCuota ? `Desde ${nombreMes(inicioCuota)}` : 'En marcha') : final > 0 && cambioPrevisto ? `Empieza en ${nombreMes(cambioPrevisto.desde)}` : 'Ya no se cobra'}
                  {cambioPrevisto && ahora > 0 && (
                    <>
                      {' · '}
                      <span className="sin-corte">
                        {cambioPrevisto.cuota
                          ? `desde ${nombreMes(cambioPrevisto.desde, false)}: ${formatoEuros(cambioPrevisto.cuota)}`
                          : `hasta ${nombreMes(sumarMeses(cambioPrevisto.desde, -1))}`}
                      </span>
                    </>
                  )}
                </span>
              </>
            ) : (
              <>
                <b className="heroe-cobro-importe">{formatoEuros(total)}</b>
                {total > 0 && <span className="desglose-iva">{desglose ?? 'Sin IVA'}</span>}
                <span className="heroe-cobro-sub">{visto.plazos.length === 1 ? (visto.plazos[0].alEntregar ? 'Al entregar' : `Es de ${nombreMes(mesDeFecha(visto.plazos[0].fecha), false)}`) : listaPlazos}</span>
              </>
            )}
          </div>
        </div>
        {!presupuesto && (
          <div className="heroe-cobro-datos">
            <span className="dato-cobro ec-cobrado">
              <Icono nombre="check" tam={16} />
              <span>
                <b>{formatoEuros(r.cobrado)}</b>
                <span>{visto.mensual ? 'cobrado hasta hoy' : 'cobrado'}</span>
              </span>
            </span>
            {r.retrasado > 0 ? (
              <span className="dato-cobro ec-retrasado">
                <Icono nombre="alerta" tam={16} />
                <span>
                  <b>{formatoEuros(r.retrasado)}</b>
                  <span>con retraso</span>
                </span>
              </span>
            ) : r.pendiente > 0 ? (
              <span className="dato-cobro">
                <Icono nombre="reloj" tam={16} />
                <span>
                  <b>{formatoEuros(r.pendiente)}</b>
                  <span>{visto.mensual ? 'por cobrar este mes' : 'por cobrar'}</span>
                </span>
              </span>
            ) : (
              <span className="dato-cobro ec-cobrado">
                <Icono nombre="check" tam={16} />
                <span>
                  <b>{r.terminado ? 'Todo cobrado' : 'Al día'}</b>
                  <span>{r.terminado ? 'no queda nada' : 'nada pendiente'}</span>
                </span>
              </span>
            )}
            {r.proximo && (
              <span className="dato-cobro">
                <Icono nombre="calendario" tam={16} />
                <span>
                  <b>{diaYMes(r.proximo.fecha)}</b>
                  <span>siguiente · {formatoEuros(pendienteDe(r.proximo))}</span>
                </span>
              </span>
            )}
          </div>
        )}
      </section>

      {visto.origen === 'plan' && (
        <p className="tenue pequeno nota-cobro">
          Sale de su plan de redes{plan ? <> (<b>{plan.nombre}</b>{plan.precio !== null && <>, {formatoEuros(plan.precio)} + IVA al mes</>})</> : null}. Si cambia el
          precio del plan, os preguntará qué hacer con su cuota.
        </p>
      )}

      {visto.mensual && (
        <section className="seccion-cobros">
          <div className="seccion-cobros-cabecera">
            <h2>Precio</h2>
            <button className="boton boton-suave boton-pequeno" onClick={() => setCambiandoCuota(true)}>
              <Icono nombre="editar" tam={16} /> Cambiar cuota
            </button>
          </div>
          <ul className="lista-tramos linea-tramos tarjeta">
            {tramos.map((t, i) => (
              <li key={t.desde} className={t.desde > mes ? 'futuro' : i === tramos.findIndex((x) => x.desde <= mes) ? 'actual' : 'pasado'}>
                <i className="tramo-punto" aria-hidden="true" />
                <span>
                  Desde {nombreMes(t.desde)}
                  {t.desde > mes ? <em className="tramo-etiqueta">próximo</em> : i === tramos.findIndex((x) => x.desde <= mes) ? <em className="tramo-etiqueta">ahora</em> : null}
                </span>
                <b>
                  {t.cuota ? `${formatoEuros(t.cuota)} al mes` : 'No se cobra'}
                  {t.cuota > 0 && <span className="desglose-iva">{desgloseIva(t.cuota, t.iva) ?? 'Sin IVA'}</span>}
                </b>
              </li>
            ))}
            {tramos.length === 0 && <li className="tenue">Sin cuota</li>}
          </ul>
        </section>
      )}

      {visto.mensual ? (
        visto.tramos.length > 0 && (
          <section className="seccion-cobros">
            <div className="seccion-cobros-cabecera">
              <h2>Mes a mes</h2>
              <LeyendaCuotas />
            </div>
            <div className="tarjeta">
              <CalendarioCuotas cobro={visto} hoy={hoy} onAbrir={(p) => setPlazoAbierto(p.id)} />
            </div>
            <p className="tenue pequeno nota-cobro">Toca un mes para apuntar el pago, cobrar otra cantidad o marcar que ese mes no se cobra.</p>
          </section>
        )
      ) : (
        visto.plazos.length > 0 && (
          <section className="seccion-cobros">
            <h2>{visto.plazos.length === 1 ? 'Pago' : `${visto.plazos.length} plazos`}</h2>
            <div className="tarjeta">
              <TiraPlazos cobro={visto} hoy={hoy} presupuesto={presupuesto} onAbrir={(p) => setPlazoAbierto(p.id)} />
            </div>
          </section>
        )
      )}

      <ExtrasDelCobro cobroId={visto.id} />

      {pagos.length > 0 && (
        <section className="seccion-cobros">
          <div className="seccion-cobros-cabecera">
            <h2>Lo que ha llegado</h2>
            <span className="tenue pequeno">
              {pagos.length === 1 ? '1 pago' : `${pagos.length} pagos`} · {formatoEuros(pagos.reduce((n, x) => n + x.pago.importe, 0))}
              {ivaLlegado > 0 && ` · ${formatoEuros(ivaLlegado)} de IVA`}
            </span>
          </div>
          <ul className="tarjeta lista-pagos-llegados">
            {(verTodos ? pagos : pagos.slice(0, 5)).map((x) => (
              <li key={`${x.item.plazo.id}-${x.k}`}>
                <button className="pago-llegado" onClick={() => setPlazoAbierto(x.item.plazo.id)}>
                  <span className="pago-llegado-dia">
                    <b>{x.pago.fecha.slice(8, 10).replace(/^0/, '')}</b>
                    <span>{mesCorto(mesDeFecha(x.pago.fecha))}</span>
                  </span>
                  <span className="pago-llegado-check" aria-hidden="true">
                    <Icono nombre="check" tam={16} />
                  </span>
                  <span className="pago-llegado-textos">
                    <b>{textoPlazo(x.item)}</b>
                    <span className="tenue">
                      Llegó el {diaYMes(x.pago.fecha)}
                      {x.pago.metodo ? ` · ${ETIQUETA_METODO[x.pago.metodo]}` : ''}
                    </span>
                  </span>
                  <span className="pago-llegado-importe">
                    <b>+{formatoEuros(x.pago.importe)}</b>
                    {x.iva > 0 && (
                      <span className="pago-iva pago-iva-neutro">
                        <i className="linea-iva-punto linea-iva-punto-iva" />
                        {formatoEuros(x.iva)} IVA
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {pagos.length > 5 && (
            <button className="boton boton-suave boton-pequeno ver-mas-pagos" onClick={() => setVerTodos(!verTodos)}>
              {verTodos ? 'Ver menos' : `Ver todos (${pagos.length})`}
            </button>
          )}
        </section>
      )}

      {visto.notas && (
        <section className="seccion-cobros">
          <h2>Notas</h2>
          <p className="tarjeta notas-cobro">{visto.notas}</p>
        </section>
      )}

      {editando && <EditarCobro cobro={guardado} onCerrar={() => setEditando(false)} />}
      {pagando && <ApuntarPago cobro={visto} guardado={guardado} onCerrar={() => setPagando(false)} />}
      {cambiandoCuota && <CambiarCuota cobro={guardado} onCerrar={() => setCambiandoCuota(false)} />}
      {plazoAbierto && <HojaPlazo cobroId={guardado.id} plazoId={plazoAbierto} presupuesto={presupuesto} onCerrar={() => setPlazoAbierto(null)} />}
    </div>
  );
}

// ---------- Apuntar un pago ----------

/**
 * Un pago que ha llegado: se reparte solo entre lo que falta, empezando por
 * lo más antiguo (en las cuotas puede adelantar meses).
 */
function ApuntarPago({ cobro, guardado, onCerrar }: { cobro: Cobro; guardado: Cobro; onCerrar: () => void }) {
  const { acciones } = useDatos();
  const aviso = useAviso();
  const c = useCobros();
  const cond = useCondiciones();
  const hoy = hoyISO();
  const r = resumenCobro(cobro, hoy);
  const sugerido = r.retrasado || (r.siguiente ? pendienteDe(r.siguiente) : r.pendiente);
  const [importe, setImporte] = useState(textoDeCentimos(sugerido || null));
  const [fecha, setFecha] = useState<FechaISO>(hoy);
  // Cómo suele pagar este cliente (si se ha dicho).
  const [metodo, setMetodo] = useState<MetodoPago | null>(() => cond.metodoDe(c.claveDe(cobro)));

  const centimos = centimosDeTexto(importe);
  const resultado = centimos && centimos > 0 ? registrarPago(cobro, centimos, fecha, metodo) : null;
  // Dónde va a parar: cada plazo que recibe algo, con lo que recibe.
  const reparto = useMemo(() => {
    if (!resultado) return [];
    const antes = new Map(todosLosPlazos([cobro], sumarMeses(mesActual(), 60)).map((i) => [i.plazo.id, i]));
    const res: { item: ItemPlazo; suma: number; importe: number }[] = [];
    for (const p of resultado.cobro.plazos) {
      const item = antes.get(p.id);
      const suma = cobradoDe(p) - (item ? cobradoDe(item.plazo) : 0);
      if (item && suma > 0) res.push({ item, suma, importe: p.importe });
    }
    return res;
  }, [resultado, cobro]);

  const error =
    centimos === null
      ? importe.trim()
        ? 'Escribe el importe en euros, por ejemplo 300 o 300,50.'
        : 'Escribe cuánto ha llegado.'
      : centimos <= 0
        ? 'El importe tiene que ser más de 0 €.'
        : resultado && resultado.sobra > 0
          ? `Son ${formatoEuros(resultado.sobra)} más de lo que ${cobro.mensual ? 'cubren las cuotas de los próximos dos años' : `falta por cobrar (${formatoEuros(r.pendiente)})`}.`
          : null;

  function guardar() {
    if (error || !resultado) return;
    acciones.guardarCobro(comoGuardado(guardado, resultado.cobro));
    onCerrar();
    aviso(conIvaAparte(`Apuntado: ${formatoEuros(centimos!)}`, ivaQueLlega(cobro, resultado.cobro)), 'ok', () => acciones.guardarCobro(guardado));
  }

  return (
    <Modal
      abierto
      titulo="Apuntar un pago"
      onCerrar={onCerrar}
      ancho={520}
      pie={
        <>
          {error && <span className="pie-error">{error}</span>}
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" onClick={guardar} disabled={!!error}>
            Apuntar
          </button>
        </>
      }
    >
      <form
        className="paso-crear-campos"
        onSubmit={(e) => {
          e.preventDefault();
          guardar();
        }}
      >
        <Seccion icono="euro" titulo="¿Cuánto ha llegado?">
          <div className="entrada-euros entrada-euros-enorme">
            <input id="importe-pago" aria-label="Cuánto ha llegado" inputMode="decimal" value={importe} onChange={(e) => setImporte(e.target.value)} autoFocus />
            <span>€</span>
          </div>
        </Seccion>
        <Seccion icono="calendario" titulo="¿Qué día llegó?">
          <ElegirFecha
            valor={fecha}
            onCambiar={setFecha}
            max={hoy}
            rapidas={[
              ['Hoy', hoy],
              ['Ayer', ayer(hoy)],
            ]}
          />
        </Seccion>
        <Seccion icono="cartera" titulo="¿Cómo? (si queréis apuntarlo)">
          <ChipsMetodo valor={metodo} onCambiar={setMetodo} />
        </Seccion>
        {reparto.length > 0 && !error && (
          <Seccion icono="cuadricula" titulo="Se apunta en">
            <div className="tira-plazos-pasos reparto-pago-fichas">
              {reparto.map(({ item, suma, importe }) => {
                const completo = suma + cobradoDe(item.plazo) >= importe;
                return (
                  <span key={item.plazo.id} className={`paso-plazo ${completo ? 'ec-cobrado' : 'ec-parcial'}`}>
                    <span className="paso-plazo-cabeza">
                      <span className="paso-plazo-icono">
                        <Icono nombre={completo ? 'check' : 'reloj'} tam={13} />
                      </span>
                      {textoPlazo(item)}
                    </span>
                    <b>+{formatoEuros(suma)}</b>
                    <span className="paso-plazo-cuando">{completo ? 'Queda cobrado' : `De ${formatoEuros(importe)}: faltarán ${formatoEuros(importe - suma - cobradoDe(item.plazo))}`}</span>
                  </span>
                );
              })}
            </div>
          </Seccion>
        )}
      </form>
    </Modal>
  );
}

// ---------- Cambiar la cuota ----------

/** Otra cuota desde un mes (o dejar de cobrar). Lo de antes de ese mes no se toca. */
function CambiarCuota({ cobro, onCerrar }: { cobro: Cobro; onCerrar: () => void }) {
  const { acciones } = useDatos();
  const aviso = useAviso();
  const c = useCobros();
  const cond = useCondiciones();
  const mes = mesActual();
  const pagadoEsteMes = plazosDe(cobro, mes).some((p) => p.id === idCuota(mes) && cobradoDe(p) > 0);
  const [desde, setDesde] = useState<Mes>(pagadoEsteMes ? sumarMeses(mes, 1) : mes);
  // Lo nuevo, con el IVA de siempre de este cliente.
  const ivaNuevo = cond.ivaDe(c.claveDe(cobro));
  // Se escribe con el IVA de ahora (lo de antes del IVA, sin IVA); se puede cambiar.
  const fin = cuotaFinal(cobro);
  const modoAhora = fin > 0 ? modoDe(fin, ivaFinal(cobro)) : ivaNuevo;
  const [iva, setIva] = useState<ModoIva>(modoAhora);
  const [cuota, setCuota] = useState(textoDeCentimos(fin ? escritoDe(fin, modoAhora) : null));
  const meses = useMemo(() => {
    const res: Mes[] = [];
    const inicio = sumarMeses(mes, -12);
    for (let m = inicio; m <= sumarMeses(mes, 24); m = sumarMeses(m, 1)) res.push(m);
    return res;
  }, [mes]);
  const escrito = centimosDeTexto(cuota);
  // Lo que pagará al mes, con el IVA.
  const centimos = escrito === null ? null : totalEscrito(escrito, iva);
  const error = centimos === null ? 'Escribe la cuota en euros (0 para dejar de cobrar).' : null;

  function guardar() {
    if (centimos === null) return;
    acciones.guardarCobro(cambiarCuota(cobro, desde, centimos, iva.pct));
    onCerrar();
    aviso(centimos ? `Desde ${nombreMes(desde, false)}: ${formatoEuros(centimos)} al mes` : `Desde ${nombreMes(desde, false)} no se cobra`, 'ok', () =>
      acciones.guardarCobro(cobro),
    );
  }

  return (
    <Modal
      abierto
      titulo="Cambiar la cuota"
      onCerrar={onCerrar}
      ancho={520}
      pie={
        <>
          {error && cuota.trim() && <span className="pie-error">{error}</span>}
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" onClick={guardar} disabled={!!error}>
            Guardar
          </button>
        </>
      }
    >
      <form
        className="paso-crear-campos"
        onSubmit={(e) => {
          e.preventDefault();
          guardar();
        }}
      >
        <div className="antes-despues-cuota" aria-hidden="true">
          <span className="antes-despues-una">
            <span>Ahora</span>
            <b>{cuotaFinal(cobro) ? formatoEuros(cuotaFinal(cobro)) : 'No se cobra'}</b>
            {fin > 0 && <small>{ivaFinal(cobro) > 0 ? 'con IVA' : 'sin IVA'}</small>}
          </span>
          <Icono nombre="der" tam={20} />
          <span className={`antes-despues-una despues ${centimos === 0 ? 'baja' : ''}`}>
            <span>Desde {nombreMes(desde, false)}</span>
            <b>{centimos === null ? '—' : centimos === 0 ? 'No se cobra' : formatoEuros(centimos)}</b>
            {!!centimos && <small>{iva.pct > 0 ? 'con IVA' : 'sin IVA'}</small>}
          </span>
        </div>
        <Seccion icono="euro" titulo="¿Cuánto al mes?">
          <div className="entrada-euros entrada-euros-enorme">
            <input id="nueva-cuota" aria-label="Cuota al mes" inputMode="decimal" value={cuota} onChange={(e) => setCuota(e.target.value)} autoFocus />
            <span>€ al mes</span>
          </div>
          {escrito !== 0 && (
            <>
              <ElegirIva valor={iva} onCambiar={setIva} />
              <LineaIva total={centimos} pct={iva.pct} sufijo=" al mes" />
            </>
          )}
        </Seccion>
        <Seccion icono="calendario" titulo="¿Desde qué mes?">
          <ElegirMes valor={desde} onCambiar={setDesde} min={meses[0]} max={meses[meses.length - 1]} />
        </Seccion>
        <p className="nota-paso">
          {centimos === 0
            ? `Desde ${nombreMes(desde)} deja de cobrarse. Lo cobrado se queda.`
            : `Los meses de antes no cambian. Si alguna cuota desde ${nombreMes(desde)} ya está pagada con el precio de antes, quedará la diferencia por cobrar.`}
        </p>
        <button type="button" className="boton boton-suave boton-pequeno anadir-nota" onClick={() => setCuota('0')}>
          Dejar de cobrar
        </button>
      </form>
    </Modal>
  );
}
