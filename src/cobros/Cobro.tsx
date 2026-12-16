import { useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import type { Cobro, FechaISO, Mes, MetodoPago } from '../modelo/tipos';
import { Atras, CON_ATRAS, useIr } from '../estado/Navegacion';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Icono } from '../componentes/Icono';
import { Menu, type OpcionMenu } from '../componentes/Menu';
import { Modal, useConfirmar } from '../componentes/Modal';
import { Campo } from '../componentes/comunes';
import { hoyISO, mesActual, nombreMes, nombreMesCapital, sumarMeses } from '../logica/fechas';
import {
  cambiarCuota,
  centimosDeTexto,
  cobradoDe,
  comoGuardado,
  cuotaEn,
  cuotaFinal,
  idCuota,
  formatoEuros,
  pendienteDe,
  plazosDe,
  registrarPago,
  resumenCobro,
  textoDeCentimos,
  todosLosPlazos,
  type ItemPlazo,
} from '../logica/cobros';
import { Monograma } from '../web/visual';
import { useCobros } from './EstadoCobros';
import { AnilloCobro, ChipsMetodo, colorCliente, textoPlazo } from './comunes';
import { HojaPlazo } from './HojaPlazo';
import { EditarCobro } from './NuevoCobro';
import { CalendarioCuotas, LeyendaCuotas, TiraPlazos } from './visual';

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
  const [editando, setEditando] = useState(false);
  const [pagando, setPagando] = useState(false);
  const [cambiandoCuota, setCambiandoCuota] = useState(false);
  const [plazoAbierto, setPlazoAbierto] = useState<string | null>(null);
  const hoy = hoyISO();
  const mes = mesActual();
  const cliente = c.clienteDe(visto);
  const concepto = c.concepto(visto);
  const r = resumenCobro(visto, hoy);
  const total = presupuesto ? visto.plazos.reduce((n, p) => n + p.importe, 0) : r.total;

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
    acciones.guardarCobro(comoGuardado(guardado, resultado.cobro));
    onCerrar();
    aviso(`Apuntado: ${formatoEuros(centimos!)}`, 'ok', () => acciones.guardarCobro(guardado));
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
