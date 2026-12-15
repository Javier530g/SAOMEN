import { useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import type { Cobro, FechaISO, Mes, MetodoPago, Pago } from '../modelo/tipos';
import { METODOS_PAGO } from '../modelo/tipos';
import { Atras, CON_ATRAS, useIr } from '../estado/Navegacion';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Icono } from '../componentes/Icono';
import { Menu, type OpcionMenu } from '../componentes/Menu';
import { Modal, useConfirmar } from '../componentes/Modal';
import { Campo } from '../componentes/comunes';
import { fechaLarga, hoyISO, mesActual, nombreMes, nombreMesCapital, sumarMeses } from '../logica/fechas';
import {
  cambiarCuota,
  centimosDeTexto,
  cobradoDe,
  conPlazo,
  cuotaEn,
  cuotaFinal,
  idCuota,
  formatoEuros,
  pendienteDe,
  plazosDe,
  registrarPago,
  resumenCobro,
  sumaPagos,
  textoDeCentimos,
  todosLosPlazos,
  type ItemPlazo,
} from '../logica/cobros';
import { diaConMes } from '../web/comunesWeb';
import { Monograma } from '../web/visual';
import { useCobros } from './EstadoCobros';
import { AnilloCobro, colorCliente, ETIQUETA_METODO, FilaPlazo, textoPlazo, useMarcarPlazo } from './comunes';
import { FormularioCobro } from './Formularios';

/** Cuántas cuotas se ven de entrada en un cobro mensual (las demás, con «Ver todas»). */
const CUOTAS_A_LA_VISTA = 8;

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
  const ir = useIr();
  const confirmar = useConfirmar();
  const aviso = useAviso();
  const marcar = useMarcarPlazo();
  const [editando, setEditando] = useState(false);
  const [pagando, setPagando] = useState(false);
  const [cambiandoCuota, setCambiandoCuota] = useState(false);
  const [plazoAbierto, setPlazoAbierto] = useState<ItemPlazo | null>(null);
  const [verTodas, setVerTodas] = useState(false);
  const hoy = hoyISO();
  const mes = mesActual();
  const cliente = c.clienteDe(visto);
  const concepto = c.concepto(visto);
  const r = resumenCobro(visto, hoy);
  const total = presupuesto ? visto.plazos.reduce((n, p) => n + p.importe, 0) : r.total;

  // En los mensuales se ven también las cuotas de los dos meses que vienen; las más nuevas, arriba.
  const items = useMemo(() => {
    const todos = todosLosPlazos([visto], visto.mensual ? sumarMeses(mes, 2) : mes);
    return visto.mensual ? todos.reverse() : todos;
  }, [visto, mes]);
  const aLaVista = visto.mensual && !verTodas ? items.slice(0, CUOTAS_A_LA_VISTA) : items;

  const origen: OpcionMenu[] = [];
  if (visto.origen === 'plan') {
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
          {!presupuesto && !r.terminado && (
            <button className="boton boton-primario" onClick={() => setPagando(true)}>
              <Icono nombre="euro" /> <span className="texto-boton">Apuntar pago</span>
            </button>
          )}
          <Menu
            opciones={[
              { texto: visto.mensual ? 'Editar cuota' : 'Editar precio y plazos', icono: 'editar', alPulsar: () => setEditando(true) },
              ...origen,
              ...(visto.origen === 'manual' ? [{ texto: 'Eliminar', icono: 'papelera' as const, peligro: true, alPulsar: eliminar }] : []),
            ]}
          />
        </div>
      </header>

      {presupuesto && (
        <p className="aviso-suave">
          El proyecto aún es una <b>propuesta</b>: esto no cuenta como deuda hasta que lo paséis a «En curso».
        </p>
      )}

      <section className="tarjeta panel-cobro">
        <AnilloCobro cobrado={presupuesto ? 0 : r.cobrado} total={total} retrasado={presupuesto ? 0 : r.retrasado} />
        <div className="panel-cobro-cifras">
          {visto.mensual ? (
            <>
              <b>
                {formatoEuros(ahora || final)} <span className="tenue">al mes</span>
              </b>
              <span className="tenue">
                {ahora > 0 ? `Se cobra el día ${visto.dia}` : final > 0 && cambioPrevisto ? `Empieza en ${nombreMes(cambioPrevisto.desde)}` : 'Ya no se cobra'}
                {cambioPrevisto && ahora > 0 && (
                  <>
                    {' · '}
                    <span className="sin-corte">
                      desde {nombreMes(cambioPrevisto.desde, false)}: {cambioPrevisto.cuota ? formatoEuros(cambioPrevisto.cuota) : 'no se cobra'}
                    </span>
                  </>
                )}
              </span>
            </>
          ) : (
            <>
              <b>{formatoEuros(total)}</b>
              <span className="tenue">
                {visto.plazos.length === 1 ? 'en un pago' : `en ${visto.plazos.length} plazos`}
              </span>
            </>
          )}
          {!presupuesto && (
            <span className="panel-cobro-estado">
              <span className="ok-texto">
                {formatoEuros(r.cobrado)} cobrado{visto.mensual ? ' hasta ahora' : ''}
              </span>
              {r.retrasado > 0 ? (
                <span className="peligro-texto">{formatoEuros(r.retrasado)} con retraso</span>
              ) : r.pendiente > 0 ? (
                <span>Faltan {formatoEuros(r.pendiente)}</span>
              ) : (
                r.terminado && (
                  <span className="ok-texto">
                    <Icono nombre="check" tam={14} /> Todo cobrado
                  </span>
                )
              )}
            </span>
          )}
        </div>
      </section>

      {visto.origen === 'plan' && (
        <p className="tenue pequeno nota-cobro">
          Sale de su plan de redes{plan ? <> (<b>{plan.nombre}</b>{plan.precio !== null && <>, {formatoEuros(plan.precio)} al mes</>})</> : null}. Si cambia el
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
          <ul className="lista-tramos tarjeta">
            {tramos.map((t, i) => (
              <li key={t.desde} className={t.desde > mes ? 'futuro' : i === tramos.findIndex((x) => x.desde <= mes) ? 'actual' : 'pasado'}>
                <span>Desde {nombreMes(t.desde)}</span>
                <b>{t.cuota ? `${formatoEuros(t.cuota)} al mes` : 'No se cobra'}</b>
              </li>
            ))}
            {tramos.length === 0 && <li className="tenue">Sin cuota</li>}
          </ul>
        </section>
      )}

      {items.length > 0 && (
        <section className="seccion-cobros">
          <h2>{visto.mensual ? 'Cuotas' : visto.plazos.length === 1 ? 'Pago' : 'Plazos'}</h2>
          <div className="hoy-lista">
            {aLaVista.map((i) => (
              <FilaPlazo
                key={i.plazo.id}
                item={i}
                cliente={cliente}
                concepto={concepto}
                hoy={hoy}
                soloPlazo
                onMarcar={() => (presupuesto ? setPlazoAbierto(i) : marcar(guardado.id, i.plazo.id))}
                onAbrir={() => setPlazoAbierto(i)}
              />
            ))}
          </div>
          {items.length > aLaVista.length && (
            <button className="boton boton-suave boton-pequeno ver-mas-cuotas" onClick={() => setVerTodas(true)}>
              Ver todas las cuotas ({items.length})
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

      {editando && <FormularioCobro cobro={guardado} onCerrar={() => setEditando(false)} />}
      {pagando && <ApuntarPago cobro={visto} onCerrar={() => setPagando(false)} />}
      {cambiandoCuota && <CambiarCuota cobro={guardado} onCerrar={() => setCambiandoCuota(false)} />}
      {plazoAbierto && <FichaPlazo cobro={visto} item={plazoAbierto} presupuesto={presupuesto} onCerrar={() => setPlazoAbierto(null)} />}
    </div>
  );
}

// ---------- Apuntar un pago ----------

function ChipsMetodo({ valor, onCambiar }: { valor: MetodoPago | null; onCambiar: (m: MetodoPago | null) => void }) {
  return (
    <div className="chips-filtro" role="radiogroup" aria-label="Cómo ha pagado">
      {METODOS_PAGO.map((m) => (
        <button key={m} type="button" role="radio" aria-checked={valor === m} className={`chip-filtro ${valor === m ? 'activo' : ''}`} onClick={() => onCambiar(valor === m ? null : m)}>
          {ETIQUETA_METODO[m]}
        </button>
      ))}
    </div>
  );
}

/**
 * Un pago que ha llegado: se reparte solo entre lo que falta, empezando por
 * lo más antiguo (en las cuotas puede adelantar meses).
 */
function ApuntarPago({ cobro, onCerrar }: { cobro: Cobro; onCerrar: () => void }) {
  const { acciones } = useDatos();
  const aviso = useAviso();
  const hoy = hoyISO();
  const r = resumenCobro(cobro, hoy);
  const sugerido = r.retrasado || (r.siguiente ? pendienteDe(r.siguiente) : r.pendiente);
  const [importe, setImporte] = useState(textoDeCentimos(sugerido || null));
  const [fecha, setFecha] = useState<FechaISO>(hoy);
  const [metodo, setMetodo] = useState<MetodoPago | null>(null);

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
    acciones.guardarCobro(resultado.cobro);
    onCerrar();
    aviso(`Apuntado: ${formatoEuros(centimos!)}`, 'ok', () => acciones.guardarCobro(cobro));
  }

  return (
    <Modal
      abierto
      titulo="Apuntar un pago"
      onCerrar={onCerrar}
      ancho={480}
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
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault();
          guardar();
        }}
      >
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="importe-pago">
            Cuánto ha llegado
          </label>
          <div className="entrada-euros">
            <input id="importe-pago" inputMode="decimal" value={importe} onChange={(e) => setImporte(e.target.value)} autoFocus />
            <span>€</span>
          </div>
        </div>
        <Campo etiqueta="Cuándo">
          <input type="date" value={fecha} max={hoy} onChange={(e) => e.target.value && setFecha(e.target.value)} />
        </Campo>
        <div className="campo campo-completo">
          <span className="campo-etiqueta">Cómo (si queréis apuntarlo)</span>
          <ChipsMetodo valor={metodo} onCambiar={setMetodo} />
        </div>
        {reparto.length > 0 && !error && (
          <div className="campo-completo reparto-pago">
            <span className="campo-etiqueta">Se apunta en</span>
            <ul>
              {reparto.map(({ item, suma, importe }) => (
                <li key={item.plazo.id}>
                  <span>{textoPlazo(item)}</span>
                  <b>
                    {formatoEuros(suma)}
                    {suma + cobradoDe(item.plazo) < importe && <span className="tenue"> de {formatoEuros(importe)}</span>}
                  </b>
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>
    </Modal>
  );
}

// ---------- Un plazo ----------

/** Lo cobrado de un plazo (cada pago, con su fecha y cómo), y si tiene factura. Nada se guarda hasta «Guardar». */
function FichaPlazo({ cobro, item, presupuesto, onCerrar }: { cobro: Cobro; item: ItemPlazo; presupuesto: boolean; onCerrar: () => void }) {
  const { acciones } = useDatos();
  const hoy = hoyISO();
  const p = item.plazo;
  const [pagos, setPagos] = useState<Pago[]>(p.pagos);
  const [facturado, setFacturado] = useState(p.facturado);
  const [nuevo, setNuevo] = useState<{ importe: string; fecha: FechaISO; metodo: MetodoPago | null } | null>(null);
  const cobrado = sumaPagos(pagos);
  const falta = Math.max(0, p.importe - cobrado);
  const importeNuevo = nuevo ? centimosDeTexto(nuevo.importe) : null;
  const errorNuevo = !nuevo
    ? null
    : importeNuevo === null || importeNuevo <= 0
      ? 'Escribe un importe.'
      : importeNuevo > falta
        ? `De este plazo solo faltan ${formatoEuros(falta)}. Para más, usa «Apuntar pago».`
        : null;
  const cambiado = pagos !== p.pagos || facturado !== p.facturado;

  function anadir() {
    if (!nuevo || errorNuevo || importeNuevo === null) return;
    setPagos([...pagos, { fecha: nuevo.fecha, importe: importeNuevo, metodo: nuevo.metodo }].sort((a, b) => a.fecha.localeCompare(b.fecha)));
    setNuevo(null);
  }

  function guardar() {
    acciones.guardarCobro(conPlazo(cobro, { ...p, pagos, facturado }));
    onCerrar();
  }

  return (
    <Modal
      abierto
      titulo={textoPlazo(item)}
      onCerrar={onCerrar}
      ancho={480}
      pie={
        <>
          {nuevo && <span className="pie-error">Añade el pago o cancélalo antes de guardar.</span>}
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" onClick={guardar} disabled={!cambiado || !!nuevo}>
            Guardar
          </button>
        </>
      }
    >
      <div className="ficha-plazo">
        <div className="ficha-plazo-cabecera">
          <b>{formatoEuros(p.importe)}</b>
          <span className="tenue">
            {p.alEntregar && !presupuesto ? 'Al entregar · ' : ''}
            {fechaLarga(p.fecha)}
          </span>
          {falta === 0 ? (
            <span className="ok-texto">
              <Icono nombre="check" tam={14} /> Cobrado
            </span>
          ) : cobrado > 0 ? (
            <span>
              Cobrado {formatoEuros(cobrado)} · <b>faltan {formatoEuros(falta)}</b>
            </span>
          ) : (
            <span className={p.fecha < hoy ? 'peligro-texto' : ''}>{p.fecha < hoy ? 'Sin cobrar, con retraso' : 'Sin cobrar'}</span>
          )}
        </div>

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
                <input inputMode="decimal" aria-label="Importe del pago" value={nuevo.importe} onChange={(e) => setNuevo({ ...nuevo, importe: e.target.value })} autoFocus />
                <span>€</span>
              </div>
              <input type="date" aria-label="Fecha del pago" value={nuevo.fecha} max={hoy} onChange={(e) => e.target.value && setNuevo({ ...nuevo, fecha: e.target.value })} />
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
              <Icono nombre="mas" tam={16} /> Añadir pago
            </button>
          )
        )}

        <label className="interruptor ficha-plazo-factura">
          <input type="checkbox" checked={facturado} onChange={(e) => setFacturado(e.target.checked)} />
          <span>
            <Icono nombre="factura" tam={16} /> Factura enviada
          </span>
        </label>
      </div>
    </Modal>
  );
}

// ---------- Cambiar la cuota ----------

/** Otra cuota desde un mes (o dejar de cobrar). Lo de antes de ese mes no se toca. */
function CambiarCuota({ cobro, onCerrar }: { cobro: Cobro; onCerrar: () => void }) {
  const { acciones } = useDatos();
  const aviso = useAviso();
  const mes = mesActual();
  const pagadoEsteMes = plazosDe(cobro, mes).some((p) => p.id === idCuota(mes) && cobradoDe(p) > 0);
  const [desde, setDesde] = useState<Mes>(pagadoEsteMes ? sumarMeses(mes, 1) : mes);
  const [cuota, setCuota] = useState(textoDeCentimos(cuotaFinal(cobro) || null));
  const meses = useMemo(() => {
    const res: Mes[] = [];
    const inicio = sumarMeses(mes, -12);
    for (let m = inicio; m <= sumarMeses(mes, 24); m = sumarMeses(m, 1)) res.push(m);
    return res;
  }, [mes]);
  const centimos = centimosDeTexto(cuota);
  const error = centimos === null ? 'Escribe la cuota en euros (0 para dejar de cobrar).' : null;

  function guardar() {
    if (centimos === null) return;
    acciones.guardarCobro(cambiarCuota(cobro, desde, centimos));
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
      ancho={440}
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
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault();
          guardar();
        }}
      >
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="nueva-cuota">
            Cuota al mes
          </label>
          <div className="entrada-euros">
            <input id="nueva-cuota" inputMode="decimal" value={cuota} onChange={(e) => setCuota(e.target.value)} autoFocus />
            <span>€</span>
          </div>
        </div>
        <Campo etiqueta="Desde">
          <select value={desde} onChange={(e) => setDesde(e.target.value)}>
            {meses.map((m) => (
              <option key={m} value={m}>
                {nombreMesCapital(m)}
              </option>
            ))}
          </select>
        </Campo>
        <p className="tenue pequeno campo-completo">
          {centimos === 0
            ? `Desde ${nombreMes(desde)} deja de cobrarse. Lo cobrado se queda.`
            : `Los meses de antes no cambian. Si alguna cuota desde ${nombreMes(desde)} ya está pagada con el precio de antes, quedará la diferencia por cobrar.`}
        </p>
        <button type="button" className="boton boton-suave boton-pequeno campo-completo" onClick={() => setCuota('0')}>
          Dejar de cobrar
        </button>
      </form>
    </Modal>
  );
}
