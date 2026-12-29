import { useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Atras, CON_ATRAS, useIr, usePorSesion } from '../estado/Navegacion';
import { useDatos } from '../estado/DatosProvider';
import { Icono } from '../componentes/Icono';
import { Modal } from '../componentes/Modal';
import { useEsMovil } from '../componentes/useMedia';
import { hoyISO, mesActual, nombreMes, sumarMeses } from '../logica/fechas';
import { normalizar } from '../logica/util';
import {
  cuotaDePlan,
  cuotaEn,
  cuotaFinal,
  estaCobrado,
  formatoEuros,
  pendienteDe,
  plazosDe,
  resumenCobro,
  todosLosPlazos,
  type ClienteCobro,
  type ResumenCobro,
} from '../logica/cobros';
import type { Cobro } from '../modelo/tipos';
import { diaConMes } from '../web/comunesWeb';
import { Monograma } from '../web/visual';
import { useCambiarPlan, useCobros } from './EstadoCobros';
import { EditarCondiciones, textoIvaCorto, useCondiciones } from './Condiciones';
import { DibujoIvaDentro, DibujoMasIva, DibujoSinIva } from './dibujosIva';
import { ETIQUETA_METODO } from './comunes';
import { AnilloCobro, colorCliente } from './comunes';
import { HojaPlazo } from './HojaPlazo';
import { EditarCobro } from './EditarCobro';
import { CrearCobro, TiposCobro, type TipoNuevo } from './CrearCobro';
import { BarraPlazos, CalendarioCuotas, LeyendaCuotas, RachaMeses, TiraPlazos } from './visual';

interface CuentaCliente {
  cliente: ClienteCobro;
  cobros: { cobro: Cobro; resumen: ResumenCobro }[];
  pendiente: number;
  retrasado: number;
  /** Lo que paga al mes ahora (cuotas). */
  cuota: number;
  /** El siguiente plazo sin cobrar. */
  siguiente: { importe: number; fecha: string } | null;
}

/** Lo de cada cliente: sus cobros, lo que debe, lo retrasado, su cuota y lo siguiente. */
function useCuentas(): CuentaCliente[] {
  const c = useCobros();
  return useMemo(() => {
    const hoy = hoyISO();
    const mes = mesActual();
    const porCliente = new Map<string, Cobro[]>();
    for (const x of c.vivos) porCliente.set(c.claveDe(x), [...(porCliente.get(c.claveDe(x)) ?? []), x]);
    return c.clientes.map((cliente) => {
      const suyos = (porCliente.get(cliente.clave) ?? []).map((cobro) => ({ cobro, resumen: resumenCobro(cobro, hoy) }));
      // Lo siguiente que toca (lo retrasado ya se ve aparte).
      const pendientes = todosLosPlazos(
        suyos.map((s) => s.cobro),
        sumarMeses(mes, 12),
      ).filter((i) => !estaCobrado(i.plazo) && i.plazo.fecha >= hoy);
      return {
        cliente,
        cobros: suyos,
        pendiente: suyos.reduce((n, s) => n + s.resumen.pendiente, 0),
        retrasado: suyos.reduce((n, s) => n + s.resumen.retrasado, 0),
        cuota: suyos.filter((s) => s.cobro.mensual).reduce((n, s) => n + cuotaEn(s.cobro, mes), 0),
        siguiente: pendientes[0] ? { importe: pendienteDe(pendientes[0].plazo), fecha: pendientes[0].plazo.fecha } : null,
      };
    });
  }, [c]);
}

/** Todos los clientes (de redes y de web) con lo que deben. */
export function PantallaClientesCobros() {
  const ir = useIr();
  const cuentas = useCuentas();
  const [busca, setBusca] = useState('');
  const [archivados, setArchivados] = usePorSesion('cobros:clientes:archivados', false);
  const [nuevo, setNuevo] = useState<ClienteCobro | true | null>(null);
  // En el ordenador, el cliente se abre en un panel a la derecha (la lista no
  // se mueve); en el móvil, en su ficha, a pantalla completa.
  const esMovil = useEsMovil();
  const [panel, setPanel] = useState<string | null>(null);
  const hoy = hoyISO();
  const q = normalizar(busca.trim());
  const enPanel = panel ? cuentas.find((x) => x.cliente.clave === panel) : undefined;

  const visibles = cuentas
    .filter((x) => (archivados ? !x.cliente.activo : x.cliente.activo || x.pendiente > 0))
    .filter((x) => !q || normalizar(x.cliente.nombre).includes(q))
    .sort((a, b) => b.retrasado - a.retrasado || b.pendiente - a.pendiente || a.cliente.nombre.localeCompare(b.cliente.nombre, 'es'));

  return (
    <div className="pantalla">
      <header className="cabecera">
        <Atras />
        <h1>Clientes</h1>
      </header>

      <div className="barra-herramientas barra-clientes">
        <div className="buscador">
          <Icono nombre="buscar" tam={18} />
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente" aria-label="Buscar cliente" />
        </div>
        <button className="boton boton-primario" onClick={() => setNuevo(true)}>
          <Icono nombre="mas" /> <span className="texto-boton">Nuevo cobro</span>
        </button>
        <div className="segmentado">
          <button className={!archivados ? 'activo' : ''} onClick={() => setArchivados(false)}>
            Activos
          </button>
          <button className={archivados ? 'activo' : ''} onClick={() => setArchivados(true)}>
            Archivados
          </button>
        </div>
      </div>

      {visibles.length === 0 ? (
        <p className="tenue centrado">{cuentas.length === 0 ? 'Aún no hay clientes.' : 'No hay clientes que coincidan.'}</p>
      ) : (
        <div className="rejilla-tarjetas">
          {visibles.map((x) => {
            const elegida = !esMovil && panel === x.cliente.clave;
            return (
              <div
                key={x.cliente.clave}
                id={`cliente-cobros-${x.cliente.clave}`}
                className={`tarjeta tarjeta-cliente-cobro ${elegida ? 'elegida' : ''}`}
                style={colorCliente(x.cliente)}
              >
                <button
                  className="tarjeta-cliente-cobro-cabeza"
                  onClick={() => (esMovil ? ir(`/cobros/clientes/${x.cliente.clave}`) : setPanel(x.cliente.clave))}
                >
                  <span className="tarjeta-cliente-web-cabecera">
                    <Monograma cliente={x.cliente} tam={44} />
                    <span className="tarjeta-cliente-web-nombre">
                      <b>{x.cliente.nombre}</b>
                      <span className="partes-cliente">
                        {x.cliente.redesId && <span className="chip-parte">Redes</span>}
                        {x.cliente.webId && <span className="chip-parte chip-parte-web">Web</span>}
                        {!x.cliente.activo && <span className="chip-parte chip-parte-archivado">Archivado</span>}
                      </span>
                    </span>
                    <span className={`tarjeta-cliente-cobro-debe ${x.retrasado ? 'peligro-texto' : x.pendiente ? '' : 'ok-texto'}`}>
                      <b>{x.pendiente ? formatoEuros(x.pendiente) : x.cobros.length ? 'Al día' : '—'}</b>
                      <span className="tenue">
                        {x.retrasado ? `${formatoEuros(x.retrasado)} con retraso` : x.pendiente ? 'por cobrar' : x.cobros.length ? 'nada pendiente' : 'sin cobros'}
                      </span>
                    </span>
                    <Icono nombre="der" tam={18} className="tarjeta-cliente-cobro-flecha" />
                  </span>
                  <span className="datos-cliente-web">
                        {x.cuota > 0 && (
                          <span>
                            <Icono nombre="calendario" tam={16} /> <b>{formatoEuros(x.cuota)}</b> al mes
                          </span>
                        )}
                        {x.siguiente && (
                          <span>
                            <Icono nombre="euro" tam={16} /> Siguiente: <b>{formatoEuros(x.siguiente.importe)}</b> ·{' '}
                            {x.siguiente.fecha === hoy ? 'hoy' : diaConMes(x.siguiente.fecha).toLowerCase()}
                          </span>
                        )}
                        {x.cobros.length === 0 && <span className="tenue">Sin nada que cobrar</span>}
                  </span>
                  <VistaCliente cuenta={x} hoy={hoy} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {enPanel && !esMovil && <PanelCliente cuenta={enPanel} onCerrar={() => setPanel(null)} onNuevo={() => setNuevo(enPanel.cliente)} />}
      {nuevo === true && <CrearCobro onCerrar={() => setNuevo(null)} onCreado={(id) => ir(`/cobros/${id}`)} />}
      {nuevo && nuevo !== true && <CrearCobro cliente={nuevo} onCerrar={() => setNuevo(null)} />}
    </div>
  );
}

/**
 * Un cliente en el panel de la derecha (ordenador): lo que debe, sus cuotas
 * mes a mes y lo que tiene a medias, para tocar y apuntar sin salir de la
 * lista. Abajo, su ficha entera y «Nuevo cobro».
 */
function PanelCliente({ cuenta, onCerrar, onNuevo }: { cuenta: CuentaCliente; onCerrar: () => void; onNuevo: () => void }) {
  const ir = useIr();
  const { cliente } = cuenta;
  return (
    <Modal
      abierto
      lateral
      clase="panel-cliente-cobros"
      onCerrar={onCerrar}
      titulo={
        <span className="panel-cliente-titulo" style={colorCliente(cliente)}>
          <Monograma cliente={cliente} tam={36} />
          <span className="tarjeta-cliente-web-nombre">
            <b>{cliente.nombre}</b>
            <span className="partes-cliente">
              {cliente.redesId && <span className="chip-parte">Redes</span>}
              {cliente.webId && <span className="chip-parte chip-parte-web">Web</span>}
              {!cliente.activo && <span className="chip-parte chip-parte-archivado">Archivado</span>}
            </span>
          </span>
        </span>
      }
      pie={
        <>
          <button className="boton" onClick={onNuevo}>
            <Icono nombre="mas" tam={16} /> Nuevo cobro
          </button>
          <button className="boton boton-primario" onClick={() => (onCerrar(), ir(`/cobros/clientes/${cliente.clave}`))}>
            Ver toda su ficha <Icono nombre="der" tam={16} />
          </button>
        </>
      }
    >
      {cuenta.cobros.length > 0 && <HeroeCliente cuenta={cuenta} />}
      <DetalleCliente cuenta={cuenta} />
    </Modal>
  );
}

/** Sus cuotas mes a mes y lo que tiene a medias (en el panel). */
function DetalleCliente({ cuenta }: { cuenta: CuentaCliente }) {
  const c = useCobros();
  const [abierto, setAbierto] = useState<{ cobroId: string; plazoId: string } | null>(null);
  const [editando, setEditando] = useState<Cobro | null>(null);
  const hoy = hoyISO();
  const mes = mesActual();
  const mensuales = cuenta.cobros.filter((s) => s.cobro.mensual && (cuotaFinal(s.cobro) > 0 || s.resumen.pendiente > 0));
  const enMarcha = cuenta.cobros.filter((s) => !s.cobro.mensual && !s.resumen.terminado);
  const presupuestos = c.presupuestos.filter((p) => c.claveDe(p) === cuenta.cliente.clave).length;

  return (
    <div className="detalle-cliente-cobro">
      {mensuales.map((s) => (
        <div key={s.cobro.id} className="detalle-cliente-bloque">
          <div className="detalle-cliente-bloque-arriba">
            <div className="detalle-cliente-bloque-titulo">
              <b>{c.concepto(s.cobro)}</b>
              <span className="tenue">
                {formatoEuros(cuotaEn(s.cobro, mes) || cuotaFinal(s.cobro))} al mes · {cuandoCuota(s.cobro, mes)}
              </span>
            </div>
            <BotonEditar cobro={s.cobro} concepto={c.concepto(s.cobro)} onEditar={setEditando} />
          </div>
          <CalendarioCuotas cobro={s.cobro} hoy={hoy} onAbrir={(p) => setAbierto({ cobroId: s.cobro.id, plazoId: p.id })} />
        </div>
      ))}
      {mensuales.length > 0 && <LeyendaCuotas />}
      {enMarcha.map((s) => (
        <div key={s.cobro.id} className="detalle-cliente-bloque">
          <div className="detalle-cliente-bloque-arriba">
            <div className="detalle-cliente-bloque-titulo">
              <b>{c.concepto(s.cobro)}</b>
              <span className="tenue">
                {etiquetaCobro(s.cobro)} · {formatoEuros(s.cobro.plazos.reduce((n, p) => n + p.importe, 0))}
              </span>
            </div>
            <BotonEditar cobro={s.cobro} concepto={c.concepto(s.cobro)} onEditar={setEditando} />
          </div>
          <TiraPlazos cobro={s.cobro} hoy={hoy} onAbrir={(p) => setAbierto({ cobroId: s.cobro.id, plazoId: p.id })} />
        </div>
      ))}
      {mensuales.length === 0 && enMarcha.length === 0 && (
        <p className="tenue">
          {cuenta.cobros.length ? 'Todo cobrado: no tiene cuotas ni nada a medias.' : 'Aún no tiene nada que cobrar.'}
          {presupuestos > 0 && ` Tiene ${presupuestos === 1 ? 'un presupuesto' : `${presupuestos} presupuestos`} sin aceptar.`}
        </p>
      )}
      {abierto && <HojaPlazo cobroId={abierto.cobroId} plazoId={abierto.plazoId} conEnlace onCerrar={() => setAbierto(null)} />}
      {editando && <EditarGuardado id={editando.id} onCerrar={() => setEditando(null)} />}
    </div>
  );
}

/** El lápiz de un cobro, para cambiarlo sin entrar en su ficha. */
function BotonEditar({ cobro, concepto, onEditar }: { cobro: Cobro; concepto: string; onEditar: (c: Cobro) => void }) {
  return (
    <button className="boton-icono boton-editar-cobro" onClick={() => onEditar(cobro)} aria-label={`Editar «${concepto}»`} title="Editar">
      <Icono nombre="editar" tam={18} />
    </button>
  );
}

/** Editar un cobro a partir de su id: siempre el guardado (no el que se ve, con las fechas de entrega puestas). */
function EditarGuardado({ id, onCerrar }: { id: string; onCerrar: () => void }) {
  const { datos } = useDatos();
  const cobro = datos.cobros.find((x) => x.id === id);
  return cobro ? <EditarCobro cobro={cobro} onCerrar={onCerrar} /> : null;
}

/** En la tarjeta de un cliente: sus últimos meses (cuotas) o los plazos de lo que tiene a medias. */
function VistaCliente({ cuenta, hoy }: { cuenta: CuentaCliente; hoy: string }) {
  const cobros = cuenta.cobros.map((s) => s.cobro);
  if (cobros.some((x) => x.mensual)) return <RachaMeses cobros={cobros} hoy={hoy} />;
  const aMedias = cuenta.cobros.find((s) => !s.cobro.mensual && !s.resumen.terminado);
  return aMedias ? <BarraPlazos plazos={plazosDe(aMedias.cobro, mesActual())} hoy={hoy} /> : null;
}

/** Los cobros de un cliente. */
export function PantallaClienteCobros() {
  const { clave = '' } = useParams();
  const cuentas = useCuentas();
  const cuenta = cuentas.find((x) => x.cliente.clave === clave);
  if (!cuenta) return <Navigate to="/cobros/clientes" replace />;
  return <ClienteCobros key={clave} cuenta={cuenta} />;
}

/** Lo que debe, con el anillo de lo cobrado, su cuota, lo cobrado este año y lo siguiente. */
function HeroeCliente({ cuenta }: { cuenta: CuentaCliente }) {
  const hoy = hoyISO();
  const anio = hoy.slice(0, 4);
  const cobradoAnio = cuenta.cobros.reduce(
    (n, s) => n + s.cobro.plazos.reduce((m, p) => m + p.pagos.filter((x) => x.fecha.startsWith(anio)).reduce((k, x) => k + x.importe, 0), 0),
    0,
  );
  const total = cuenta.cobros.reduce((n, s) => n + s.resumen.total, 0);
  const cobrado = cuenta.cobros.reduce((n, s) => n + s.resumen.cobrado, 0);
  return (
      <section className={`tarjeta heroe-cliente-cobros ${cuenta.retrasado ? 'con-retraso' : cuenta.pendiente ? '' : 'al-dia'}`}>
        <AnilloCobro cobrado={cobrado} total={total} retrasado={cuenta.retrasado} tam={92} />
        <div className="heroe-cliente-cifras">
          {cuenta.pendiente > 0 ? (
            <>
              <span className="heroe-cliente-etiqueta">Os debe</span>
              <b className={cuenta.retrasado ? 'peligro-texto' : ''}>{formatoEuros(cuenta.pendiente)}</b>
              {cuenta.retrasado > 0 && <span className="peligro-texto heroe-cliente-retraso">{formatoEuros(cuenta.retrasado)} con retraso</span>}
            </>
          ) : (
            <>
              <span className="heroe-cliente-etiqueta">Hasta hoy</span>
              <b className="ok-texto">
                <Icono nombre="check" tam={24} /> Al día
              </b>
            </>
          )}
        </div>
        <div className="heroe-cliente-datos">
          {cuenta.cuota > 0 && (
            <span>
              <Icono nombre="calendario" tam={16} /> <b>{formatoEuros(cuenta.cuota)}</b> al mes
            </span>
          )}
          <span>
            <Icono nombre="check" tam={16} /> <b>{formatoEuros(cobradoAnio)}</b> cobrado en {anio}
          </span>
          {cuenta.siguiente && (
            <span>
              <Icono nombre="euro" tam={16} /> Siguiente: <b>{formatoEuros(cuenta.siguiente.importe)}</b> ·{' '}
              {cuenta.siguiente.fecha === hoy ? 'hoy' : diaConMes(cuenta.siguiente.fecha).toLowerCase()}
            </span>
          )}
        </div>
      </section>
  );
}

/** Icono y nombre de lo que es un cobro. */
const ICONO_ORIGEN = { plan: 'calendario', proyecto: 'navegador', pack: 'bateria', manual: 'euro' } as const;
function etiquetaCobro(cobro: Cobro): string {
  if (cobro.mensual) return cobro.origen === 'plan' ? 'Plan de redes' : 'Cada mes';
  const n = cobro.plazos.length;
  const tipo = cobro.origen === 'proyecto' ? 'Proyecto' : cobro.origen === 'pack' ? 'Pack de horas' : 'Una vez';
  return n > 1 ? `${tipo} · ${n} plazos` : tipo;
}

/** Cuándo se cobra una cuota, en palabras. */
function cuandoCuota(cobro: Cobro, mes: string): string {
  const ahora = cuotaEn(cobro, mes);
  const futuro = cobro.tramos.find((t) => t.desde > mes && t.cuota > 0);
  if (ahora > 0) return cobro.dia >= 31 ? 'el último día de cada mes' : `el día ${cobro.dia} de cada mes`;
  if (futuro) return `empieza en ${nombreMes(futuro.desde)}`;
  return 'ya no se cobra';
}

function ClienteCobros({ cuenta }: { cuenta: CuentaCliente }) {
  const { datos } = useDatos();
  const ir = useIr();
  const c = useCobros();
  const [nuevo, setNuevo] = useState<TipoNuevo | 'elegir' | null>(null);
  const [abierto, setAbierto] = useState<{ cobroId: string; plazoId: string; presupuesto: boolean } | null>(null);
  const [verTerminados, setVerTerminados] = useState(false);
  const [editando, setEditando] = useState<Cobro | null>(null);
  const [condiciones, setCondiciones] = useState(false);
  const cambiarPlan = useCambiarPlan();
  const hoy = hoyISO();
  const mes = mesActual();
  const { cliente } = cuenta;

  const mensuales = cuenta.cobros.filter((s) => s.cobro.mensual);
  const terminados = cuenta.cobros.filter((s) => !s.cobro.mensual && s.resumen.terminado);
  const enMarcha = cuenta.cobros.filter((s) => !s.cobro.mensual && !s.resumen.terminado);
  const presupuestos = c.presupuestos.filter((p) => c.claveDe(p) === cliente.clave);

  const redes = cliente.redesId ? datos.clientes.find((x) => x.id === cliente.redesId) : undefined;
  const plan = redes?.planId ? datos.planes.find((p) => p.id === redes.planId) : undefined;
  const cuotaPlan = redes ? cuotaDePlan(datos.cobros, redes.id) : null;
  const sinPrecio = redes?.activo && plan && plan.precio === null && !cuotaPlan;
  const sinNada = cuenta.cobros.length === 0 && presupuestos.length === 0;

  const abrir = (cobro: Cobro, presupuesto = false) => (p: { id: string }) => setAbierto({ cobroId: cobro.id, plazoId: p.id, presupuesto });

  const tarjetaPlazos = (cobro: Cobro, resumen: ResumenCobro, presupuesto = false) => {
    const totalCobro = cobro.plazos.reduce((n, p) => n + p.importe, 0);
    return (
      <section key={cobro.id} className={`tarjeta tarjeta-plazos ${resumen.retrasado > 0 && !presupuesto ? 'con-retraso' : ''}`}>
        <div className="tarjeta-cuota-arriba">
          <button className="tarjeta-cuota-cabecera" onClick={() => ir(`/cobros/${cobro.id}`)}>
            <span className="tarjeta-cobro-icono">
              <Icono nombre={ICONO_ORIGEN[cobro.origen]} tam={20} />
            </span>
            <span className="tarjeta-cobro-nombre">
              <b>{c.concepto(cobro)}</b>
              <span className="tenue">{presupuesto ? 'Presupuesto: aún es una propuesta' : etiquetaCobro(cobro)}</span>
            </span>
            <span className="tarjeta-cobro-total">
              <b>{formatoEuros(totalCobro)}</b>
              {!presupuesto && (
                <span className={resumen.retrasado ? 'peligro-texto' : resumen.pendiente ? 'tenue' : 'ok-texto'}>
                  {resumen.retrasado ? `${formatoEuros(resumen.retrasado)} con retraso` : resumen.pendiente ? `faltan ${formatoEuros(resumen.pendiente)}` : 'todo cobrado'}
                </span>
              )}
            </span>
          </button>
          <BotonEditar cobro={cobro} concepto={c.concepto(cobro)} onEditar={setEditando} />
        </div>
        <TiraPlazos cobro={cobro} hoy={hoy} presupuesto={presupuesto} onAbrir={abrir(cobro, presupuesto)} />
      </section>
    );
  };

  return (
    <div className="pantalla pantalla-cliente-cobros" style={colorCliente(cliente)}>
      <header className="cabecera cabecera-cliente">
        <Atras alternativa="/cobros/clientes" />
        <Monograma cliente={cliente} tam={46} />
        <div className="cabecera-cliente-nombre">
          <h1>{cliente.nombre}</h1>
          <span className="tenue pequeno enlaces-partes">
            {cliente.redesId && (
              <Link to={`/clientes/${cliente.redesId}`} state={CON_ATRAS} className="enlace-redes">
                Ficha de redes
              </Link>
            )}
            {cliente.webId && (
              <Link to={`/web/clientes/${cliente.webId}`} state={CON_ATRAS} className="enlace-redes">
                Ficha web
              </Link>
            )}
          </span>
        </div>
        <div className="cabecera-acciones">
          <button className="boton boton-primario" onClick={() => setNuevo('elegir')}>
            <Icono nombre="mas" /> <span className="texto-boton">Nuevo cobro</span>
          </button>
        </div>
      </header>

      {!sinNada && <HeroeCliente cuenta={cuenta} />}

      <CondicionesCliente
        cliente={cliente}
        plan={redes ? (plan?.nombre ?? 'Sin plan') : null}
        cuota={cuotaPlan ? cuotaEn(cuotaPlan, mes) || cuotaFinal(cuotaPlan) : 0}
        onCondiciones={() => setCondiciones(true)}
        onPlan={redes ? () => cambiarPlan(redes.id) : undefined}
      />

      {sinPrecio && (
        <p className="aviso-suave">
          Su plan, <b>{plan.nombre}</b>, aún no tiene precio. Ponédselo en <Link to="/planes" state={CON_ATRAS}>Planes</Link>, o ponedle a él su propio precio en{' '}
          <button type="button" className="boton-enlace" onClick={() => cambiarPlan(redes!.id)}>
            Plan y cuota
          </button>
          .
        </p>
      )}

      {mensuales.length > 0 && (
        <section className="seccion-cobros">
          <div className="seccion-cobros-cabecera">
            <h2>Cada mes</h2>
            <LeyendaCuotas />
          </div>
          <div className="lista-cuotas">
            {mensuales.map((s) => (
              <section key={s.cobro.id} className={`tarjeta tarjeta-cuota ${s.resumen.retrasado ? 'con-retraso' : ''}`}>
                <div className="tarjeta-cuota-arriba">
                  <button className="tarjeta-cuota-cabecera" onClick={() => ir(`/cobros/${s.cobro.id}`)}>
                    <span className="tarjeta-cobro-icono">
                      <Icono nombre={ICONO_ORIGEN[s.cobro.origen]} tam={20} />
                    </span>
                    <span className="tarjeta-cobro-nombre">
                      <b>{c.concepto(s.cobro)}</b>
                      <span className="tenue">
                        {etiquetaCobro(s.cobro)} · {cuandoCuota(s.cobro, mes)}
                      </span>
                    </span>
                    <span className="tarjeta-cobro-total">
                      <b>{formatoEuros(cuotaEn(s.cobro, mes) || cuotaFinal(s.cobro))}</b>
                      <span className="tenue">al mes</span>
                    </span>
                  </button>
                  <BotonEditar cobro={s.cobro} concepto={c.concepto(s.cobro)} onEditar={setEditando} />
                </div>
                <CalendarioCuotas cobro={s.cobro} hoy={hoy} onAbrir={abrir(s.cobro)} />
              </section>
            ))}
          </div>
          <p className="tenue pequeno nota-cobro">Toca un mes para apuntar el pago, cobrar otra cantidad o marcar que ese mes no se cobra.</p>
        </section>
      )}

      {enMarcha.length > 0 && (
        <section className="seccion-cobros">
          <h2>Trabajos y pagos sueltos</h2>
          <div className="rejilla-plazos">{enMarcha.map((s) => tarjetaPlazos(s.cobro, s.resumen))}</div>
        </section>
      )}
      {presupuestos.length > 0 && (
        <section className="seccion-cobros">
          <h2>Presupuestos sin aceptar</h2>
          <div className="rejilla-plazos">{presupuestos.map((p) => tarjetaPlazos(p, resumenCobro(p, hoy), true))}</div>
        </section>
      )}
      {terminados.length > 0 && (
        <section className="seccion-cobros">
          <button className="boton boton-suave boton-pequeno" onClick={() => setVerTerminados((v) => !v)}>
            {verTerminados ? 'Ocultar lo ya cobrado' : `Ver lo ya cobrado (${terminados.length})`}
          </button>
          {verTerminados && <div className="rejilla-plazos">{terminados.map((s) => tarjetaPlazos(s.cobro, s.resumen))}</div>}
        </section>
      )}

      {sinNada && !sinPrecio && (
        <section className="tarjeta vacio-cobros-cliente">
          <h2>¿Qué le cobráis a {cliente.nombre}?</h2>
          <p className="tenue">Las cuotas de los planes y los precios de los proyectos y packs salen aquí solos. Para otra cosa, elige cómo se cobra:</p>
          <TiposCobro onElegir={setNuevo} />
        </section>
      )}

      {nuevo && <CrearCobro cliente={cliente} tipo={nuevo === 'elegir' ? undefined : nuevo} onCerrar={() => setNuevo(null)} />}
      {condiciones && <EditarCondiciones cliente={cliente} onCerrar={() => setCondiciones(false)} />}
      {editando && <EditarGuardado id={editando.id} onCerrar={() => setEditando(null)} />}
      {abierto && (
        <HojaPlazo cobroId={abierto.cobroId} plazoId={abierto.plazoId} presupuesto={abierto.presupuesto} onCerrar={() => setAbierto(null)} />
      )}
    </div>
  );
}

/**
 * Cómo se le cobra a un cliente, en tres baldosas: su IVA de siempre, cómo
 * suele pagar y (si es de redes) su plan y lo que paga al mes. Tocando cada
 * una se cambia.
 */
function CondicionesCliente({
  cliente,
  plan,
  cuota,
  onCondiciones,
  onPlan,
}: {
  cliente: ClienteCobro;
  /** El nombre de su plan (null si no es de redes). */
  plan: string | null;
  cuota: number;
  onCondiciones: () => void;
  onPlan?: () => void;
}) {
  const cond = useCondiciones();
  const modo = cond.ivaDe(cliente.clave);
  const propio = cond.de(cliente.clave);
  const metodo = propio?.metodo ?? null;
  const Dibujo = modo.pct <= 0 ? DibujoSinIva : modo.incluido ? DibujoIvaDentro : DibujoMasIva;
  const conPlan = plan !== null && !!onPlan;
  return (
    <section className={`condiciones-cliente ${conPlan ? 'tres' : ''}`} aria-label="Cómo se le cobra">
      <button type="button" className="condicion" onClick={onCondiciones} aria-label={`IVA: ${textoIvaCorto(modo)}. Cambiar`}>
        <span className="condicion-dibujo">
          <Dibujo />
        </span>
        <span className="condicion-texto">
          <span className="condicion-etiqueta">IVA</span>
          <b>{textoIvaCorto(modo)}</b>
          <span className="tenue pequeno">
            {modo.pct > 0 ? `${modo.pct}\u00a0% · ` : ''}
            {propio?.iva ? 'el suyo' : 'como todos'}
          </span>
        </span>
        <span className="condicion-lapiz" aria-hidden="true">
          <Icono nombre="lapiz" tam={13} />
        </span>
      </button>
      <button type="button" className="condicion" onClick={onCondiciones} aria-label={`Suele pagar: ${metodo ? ETIQUETA_METODO[metodo] : 'sin decir'}. Cambiar`}>
        <span className="condicion-dibujo condicion-icono">
          <Icono nombre="cartera" tam={20} />
        </span>
        <span className="condicion-texto">
          <span className="condicion-etiqueta">Suele pagar</span>
          <b>{metodo ? ETIQUETA_METODO[metodo] : 'Sin decir'}</b>
          <span className="tenue pequeno">{metodo ? 'se pone solo' : 'toca para elegir'}</span>
        </span>
        <span className="condicion-lapiz" aria-hidden="true">
          <Icono nombre="lapiz" tam={13} />
        </span>
      </button>
      {conPlan && (
        <button type="button" className="condicion" onClick={onPlan} aria-label={`Plan: ${plan}. Cambiar el plan o la cuota`}>
          <span className="condicion-dibujo condicion-icono">
            <Icono nombre="planes" tam={20} />
          </span>
          <span className="condicion-texto">
            <span className="condicion-etiqueta">Plan</span>
            <b>{plan}</b>
            <span className="tenue pequeno">{cuota > 0 ? `${formatoEuros(cuota)} al mes` : 'sin cuota'}</span>
          </span>
          <span className="condicion-lapiz" aria-hidden="true">
            <Icono nombre="lapiz" tam={13} />
          </span>
        </button>
      )}
    </section>
  );
}
