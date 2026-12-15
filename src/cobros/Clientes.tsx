import { useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Atras, CON_ATRAS, useIr, usePorSesion } from '../estado/Navegacion';
import { useDatos } from '../estado/DatosProvider';
import { Icono } from '../componentes/Icono';
import { Vacio } from '../componentes/comunes';
import { hoyISO, mesActual, sumarMeses } from '../logica/fechas';
import { normalizar } from '../logica/util';
import {
  cuotaEn,
  estaCobrado,
  formatoEuros,
  pendienteDe,
  resumenCobro,
  todosLosPlazos,
  type ClienteCobro,
  type ResumenCobro,
} from '../logica/cobros';
import type { Cobro } from '../modelo/tipos';
import { diaConMes } from '../web/comunesWeb';
import { Monograma } from '../web/visual';
import { useCobros } from './EstadoCobros';
import { colorCliente, FilaPlazo, TarjetaCobro, useMarcarPlazo } from './comunes';
import { FormularioCobro } from './Formularios';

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
  const [nuevo, setNuevo] = useState(false);
  const hoy = hoyISO();
  const q = normalizar(busca.trim());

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
          {visibles.map((x) => (
            <button key={x.cliente.clave} className="tarjeta tarjeta-cliente-cobro" style={colorCliente(x.cliente)} onClick={() => ir(`/cobros/clientes/${x.cliente.clave}`)}>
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
                  <span className="tenue">{x.retrasado ? `${formatoEuros(x.retrasado)} con retraso` : x.pendiente ? 'por cobrar' : x.cobros.length ? 'nada pendiente' : 'sin cobros'}</span>
                </span>
              </span>
              <span className="datos-cliente-web">
                {x.cuota > 0 && (
                  <span>
                    <Icono nombre="calendario" tam={16} /> <b>{formatoEuros(x.cuota)}</b> al mes
                  </span>
                )}
                {x.siguiente && (
                  <span>
                    <Icono nombre="euro" tam={16} /> Siguiente: <b>{formatoEuros(x.siguiente.importe)}</b> · {x.siguiente.fecha === hoy ? 'hoy' : diaConMes(x.siguiente.fecha).toLowerCase()}
                  </span>
                )}
                {x.cobros.length === 0 && <span className="tenue">Sin nada que cobrar</span>}
              </span>
            </button>
          ))}
        </div>
      )}

      {nuevo && <FormularioCobro onCerrar={() => setNuevo(false)} onCreado={(id) => ir(`/cobros/${id}`)} />}
    </div>
  );
}

/** Los cobros de un cliente. */
export function PantallaClienteCobros() {
  const { clave = '' } = useParams();
  const cuentas = useCuentas();
  const cuenta = cuentas.find((x) => x.cliente.clave === clave);
  if (!cuenta) return <Navigate to="/cobros/clientes" replace />;
  return <ClienteCobros key={clave} cuenta={cuenta} />;
}

function ClienteCobros({ cuenta }: { cuenta: CuentaCliente }) {
  const { datos } = useDatos();
  const ir = useIr();
  const c = useCobros();
  const marcar = useMarcarPlazo();
  const [nuevo, setNuevo] = useState(false);
  const [verTerminados, setVerTerminados] = useState(false);
  const hoy = hoyISO();
  const { cliente } = cuenta;
  const anio = hoy.slice(0, 4);

  const cobradoAnio = cuenta.cobros.reduce(
    (n, s) => n + s.cobro.plazos.reduce((m, p) => m + p.pagos.filter((x) => x.fecha.startsWith(anio)).reduce((k, x) => k + x.importe, 0), 0),
    0,
  );
  const mensuales = cuenta.cobros.filter((s) => s.cobro.mensual);
  const terminados = cuenta.cobros.filter((s) => !s.cobro.mensual && s.resumen.terminado);
  const enMarcha = cuenta.cobros.filter((s) => !s.cobro.mensual && !s.resumen.terminado);
  const presupuestos = c.presupuestos.filter((p) => c.claveDe(p) === cliente.clave);
  const pendientes = todosLosPlazos(
    cuenta.cobros.map((s) => s.cobro),
    sumarMeses(mesActual(), 1),
  ).filter((i) => !estaCobrado(i.plazo));

  const redes = cliente.redesId ? datos.clientes.find((x) => x.id === cliente.redesId) : undefined;
  const plan = redes?.planId ? datos.planes.find((p) => p.id === redes.planId) : undefined;
  const sinPrecio = redes?.activo && plan && plan.precio === null && mensuales.length === 0;

  const tarjeta = (s: { cobro: Cobro; resumen: ResumenCobro }, presupuesto = false) => (
    <TarjetaCobro
      key={s.cobro.id}
      cobro={s.cobro}
      concepto={c.concepto(s.cobro)}
      resumen={s.resumen}
      hoy={hoy}
      presupuesto={presupuesto}
      onAbrir={() => ir(`/cobros/${s.cobro.id}`)}
    />
  );

  return (
    <div className="pantalla" style={colorCliente(cliente)}>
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
          <button className="boton boton-primario" onClick={() => setNuevo(true)}>
            <Icono nombre="mas" /> <span className="texto-boton">Nuevo cobro</span>
          </button>
        </div>
      </header>

      <div className="cifras-cliente-cobros">
        <span className={cuenta.retrasado ? 'peligro-texto' : ''}>
          <b>{formatoEuros(cuenta.pendiente)}</b>
          <span className="tenue">{cuenta.retrasado ? `por cobrar · ${formatoEuros(cuenta.retrasado)} con retraso` : 'por cobrar'}</span>
        </span>
        <span>
          <b>{formatoEuros(cuenta.cuota)}</b>
          <span className="tenue">al mes</span>
        </span>
        <span className="ok-texto">
          <b>{formatoEuros(cobradoAnio)}</b>
          <span className="tenue">cobrado en {anio}</span>
        </span>
      </div>

      {sinPrecio && (
        <p className="aviso-suave">
          Su plan, <b>{plan.nombre}</b>, no tiene precio. <Link to="/planes" state={CON_ATRAS}>Ponle precio en Planes</Link> y se le añadirá la cuota.
        </p>
      )}

      {pendientes.length > 0 && (
        <section className="hoy-seccion">
          <h2>
            Por cobrar <span className="hoy-cuenta">{pendientes.length}</span>
          </h2>
          <div className="hoy-lista">
            {pendientes.map((i) => (
              <FilaPlazo
                key={`${i.cobro.id}-${i.plazo.id}`}
                item={i}
                cliente={cliente}
                concepto={c.concepto(i.cobro)}
                hoy={hoy}
                mostrarCliente={false}
                onMarcar={() => marcar(i.cobro.id, i.plazo.id)}
                onAbrir={() => ir(`/cobros/${i.cobro.id}`)}
              />
            ))}
          </div>
        </section>
      )}

      {cuenta.cobros.length === 0 && presupuestos.length === 0 && !sinPrecio && (
        <Vacio titulo="Sin nada que cobrar" icono="planes">
          <p className="tenue">Las cuotas de los planes y los precios de los proyectos y packs salen aquí solos. Para otra cosa, añade un cobro.</p>
        </Vacio>
      )}

      {mensuales.length > 0 && (
        <section className="seccion-cobros">
          <h2>Cada mes</h2>
          <div className="rejilla-tarjetas">{mensuales.map((s) => tarjeta(s))}</div>
        </section>
      )}
      {enMarcha.length > 0 && (
        <section className="seccion-cobros">
          <h2>Proyectos y otros cobros</h2>
          <div className="rejilla-tarjetas">{enMarcha.map((s) => tarjeta(s))}</div>
        </section>
      )}
      {presupuestos.length > 0 && (
        <section className="seccion-cobros">
          <h2>Presupuestos sin aceptar</h2>
          <div className="rejilla-tarjetas">{presupuestos.map((p) => tarjeta({ cobro: p, resumen: resumenCobro(p, hoy) }, true))}</div>
        </section>
      )}
      {terminados.length > 0 && (
        <section className="seccion-cobros">
          <button className="boton boton-suave boton-pequeno" onClick={() => setVerTerminados((v) => !v)}>
            {verTerminados ? 'Ocultar lo ya cobrado' : `Ver lo ya cobrado (${terminados.length})`}
          </button>
          {verTerminados && <div className="rejilla-tarjetas">{terminados.map((s) => tarjeta(s))}</div>}
        </section>
      )}

      {nuevo && <FormularioCobro cliente={cliente} onCerrar={() => setNuevo(false)} onCreado={(id) => ir(`/cobros/${id}`)} />}
    </div>
  );
}
