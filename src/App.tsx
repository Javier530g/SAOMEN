import { useRef, type CSSProperties, type MouseEvent } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Icono, type NombreIcono } from './componentes/Icono';
import { TrabajoProvider } from './estado/Trabajo';
import { MemoriaNavegacion } from './estado/Navegacion';
import { AvisoDePantallaNueva, conTransicion } from './estado/transiciones';
import { useSaltoAlCambiar } from './componentes/animaciones';
import { useSesion } from './estado/Acceso';
import { FichaPieza } from './pantallas/FichaPieza';
import { FichaEvento } from './pantallas/FichaEvento';
import { MoverPieza } from './componentes/MoverPieza';
import { GrabacionHecha } from './componentes/GrabacionHecha';
import { useAviso } from './componentes/Avisos';
import { Isotipo } from './componentes/Isotipo';
import { PantallaHoy } from './pantallas/Hoy';
import { PantallaCalendario } from './pantallas/Calendario';
import { PantallaClientes } from './pantallas/Clientes';
import { PantallaClienteMes } from './pantallas/ClienteMes';
import { PantallaPlanes } from './pantallas/Planes';
import { PantallaAjustes } from './pantallas/Ajustes';
import { PantallaNotas } from './pantallas/Notas';
import { useHilos } from './estado/notasLeidas';
import { useZona, type Zona } from './estado/Zona';
import { SelectorZona } from './componentes/SelectorZona';
import { EstadoWebProvider } from './web/EstadoWeb';
import { BandaCronometro } from './web/Cronometro';
import { ApuntarTiempo } from './web/ApuntarTiempo';
import { FichaFechaWeb } from './web/FichaFechaWeb';
import { PantallaResumenWeb } from './web/Resumen';
import { PantallaCalendarioWeb } from './web/CalendarioWeb';
import { PantallaProyectos } from './web/Proyectos';
import { PantallaProyecto } from './web/Proyecto';
import { PantallaClientesWeb } from './web/ClientesWeb';
import { PantallaClienteWeb } from './web/ClienteWeb';
import { PantallaTiempo } from './web/Tiempo';
import { EstadoCobrosProvider } from './cobros/EstadoCobros';
import { PantallaCobros } from './cobros/Resumen';
import { PantallaClientesCobros, PantallaClienteCobros } from './cobros/Clientes';
import { PantallaCobro } from './cobros/Cobro';
import { PantallaPagos } from './cobros/Pagos';
import { AbrirNotificacion } from './notificaciones/AbrirNotificacion';

type Pestana = { a: string; texto: string; icono: NombreIcono };

/** Pestañas de cada parte. Notas y Ajustes son comunes y van en el mismo sitio. */
const NAV: Record<Zona, Pestana[]> = {
  redes: [
    { a: '/', texto: 'Hoy', icono: 'hoy' },
    { a: '/calendario', texto: 'Calendario', icono: 'calendario' },
    { a: '/clientes', texto: 'Clientes', icono: 'clientes' },
    { a: '/planes', texto: 'Planes', icono: 'planes' },
    { a: '/notas', texto: 'Notas', icono: 'notas' },
    { a: '/ajustes', texto: 'Ajustes', icono: 'ajustes' },
  ],
  web: [
    { a: '/web', texto: 'Resumen', icono: 'hoy' },
    { a: '/web/calendario', texto: 'Calendario', icono: 'calendario' },
    { a: '/web/proyectos', texto: 'Proyectos', icono: 'navegador' },
    { a: '/web/clientes', texto: 'Clientes', icono: 'clientes' },
    { a: '/notas', texto: 'Notas', icono: 'notas' },
    { a: '/ajustes', texto: 'Ajustes', icono: 'ajustes' },
  ],
  cobros: [
    { a: '/cobros', texto: 'Resumen', icono: 'hoy' },
    { a: '/cobros/clientes', texto: 'Clientes', icono: 'clientes' },
    { a: '/cobros/pagos', texto: 'Pagos', icono: 'euro' },
    { a: '/notas', texto: 'Notas', icono: 'notas' },
    { a: '/ajustes', texto: 'Ajustes', icono: 'ajustes' },
  ],
};

/** Las primeras pestañas solo se marcan en su ruta exacta (las demás, también en sus subpáginas). */
const EXACTA = new Set(['/', '/web', '/cobros']);

/** La pestaña en la que se está (-1 si ninguna). */
function pestanaDe(nav: Pestana[], ruta: string) {
  return nav.findIndex((n) => (EXACTA.has(n.a) ? ruta === n.a : ruta === n.a || ruta.startsWith(`${n.a}/`)));
}

export default function App() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const zona = useZona();
  const NAV_ZONA = NAV[zona];
  const actual = pestanaDe(NAV_ZONA, pathname);

  // Al cambiar de pestaña, la pantalla nueva entra deslizándose desde el lado
  // de la pestaña tocada. En la misma pestaña se deja como siempre (vuelve arriba).
  const alPulsarPestana = (e: MouseEvent, i: number) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || pathname === NAV_ZONA[i].a) return;
    e.preventDefault();
    conTransicion(() => navigate(NAV_ZONA[i].a), i > actual ? 'adelante' : 'atras');
  };

  return (
    <TrabajoProvider>
      <EstadoWebProvider>
        <EstadoCobrosProvider>
          <MemoriaNavegacion />
          <AvisoDePantallaNueva />
          <AbrirNotificacion />
          <div className="app">
            <nav className="nav" aria-label="Principal" style={{ '--pestanas': NAV_ZONA.length } as CSSProperties}>
              {/* Móvil: la píldora detrás del icono de la pestaña activa, que se desliza al cambiar. */}
              {actual >= 0 && <span className="nav-indicador" aria-hidden="true" style={{ '--i': actual } as CSSProperties} />}
              <div className="nav-marca">
                <span className="marca">
                  <Isotipo />
                </span>
                <SelectorZona />
              </div>
              {NAV_ZONA.map((n, i) => (
                <NavLink key={n.a} to={n.a} end={EXACTA.has(n.a)} className="nav-enlace" onClick={(e) => alPulsarPestana(e, i)}>
                  <span className="nav-icono">
                    <Icono nombre={n.icono} tam={22} />
                    {n.a === '/notas' && <NotasNuevas />}
                  </span>
                  <span>{n.texto}</span>
                </NavLink>
              ))}
            </nav>
            <main className="contenido">
              <BandaConexion />
              <BandaCronometro />
              <Routes>
                <Route path="/" element={<PantallaHoy />} />
                <Route path="/calendario" element={<PantallaCalendario />} />
                <Route path="/clientes" element={<PantallaClientes />} />
                <Route path="/clientes/:id" element={<PantallaClienteMes />} />
                <Route path="/planes" element={<PantallaPlanes />} />
                <Route path="/notas" element={<PantallaNotas />} />
                <Route path="/notas/:id" element={<PantallaNotas />} />
                <Route path="/ajustes" element={<PantallaAjustes />} />
                <Route path="/web" element={<PantallaResumenWeb />} />
                <Route path="/web/calendario" element={<PantallaCalendarioWeb />} />
                <Route path="/web/proyectos" element={<PantallaProyectos />} />
                <Route path="/web/proyectos/:id" element={<PantallaProyecto />} />
                <Route path="/web/clientes" element={<PantallaClientesWeb />} />
                <Route path="/web/clientes/:id" element={<PantallaClienteWeb />} />
                <Route path="/web/tiempo" element={<PantallaTiempo />} />
                <Route path="/cobros" element={<PantallaCobros />} />
                <Route path="/cobros/meses" element={<Navigate to="/cobros" replace />} />
                <Route path="/cobros/clientes" element={<PantallaClientesCobros />} />
                <Route path="/cobros/clientes/:clave" element={<PantallaClienteCobros />} />
                <Route path="/cobros/pagos" element={<PantallaPagos />} />
                <Route path="/cobros/:id" element={<PantallaCobro />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </main>
            <FichaPieza />
            <FichaEvento />
            <MoverPieza />
            <GrabacionHecha />
            <FichaFechaWeb />
            <ApuntarTiempo />
          </div>
        </EstadoCobrosProvider>
      </EstadoWebProvider>
    </TrabajoProvider>
  );
}

/**
 * Aviso cuando lo que se hace no llega a Supabase: sin cobertura (se envía
 * solo al volver), con la sesión caducada o si Supabase rechaza los cambios.
 */
function BandaConexion() {
  const { conexion, volverAEntrar, sincronizarAhora } = useSesion();
  const aviso = useAviso();
  if (!conexion) return null;
  const { enLinea, pendientes: n, fallo } = conexion;
  const cambios = n === 1 ? '1 cambio' : `${n} cambios`;
  if (!enLinea) {
    return (
      <div className="banda-conexion" role="status">
        <Icono nombre="alerta" tam={16} />
        <span>
          <b>Sin conexión.</b>{' '}
          {n
            ? `${n === 1 ? '1 cambio se enviará' : `${n} cambios se enviarán`} en cuanto vuelva la red.`
            : 'Puedes seguir trabajando: se guarda en este dispositivo.'}
        </span>
      </div>
    );
  }
  if (!fallo) return null;
  const reintentar = () =>
    sincronizarAhora?.().then(
      () => aviso('Sincronizado'),
      (e: unknown) => aviso(e instanceof Error ? e.message : 'No se ha podido sincronizar', 'error'),
    );
  return (
    <div className="banda-conexion banda-conexion-fallo" role="alert">
      <Icono nombre="alerta" tam={16} />
      <span>
        {fallo.tipo === 'sesion' ? (
          <>
            <b>La sesión ha caducado.</b> {n ? `${cambios} sin guardar en la nube: ` : ''}vuelve a entrar para que el resto vea lo que haces.
          </>
        ) : fallo.tipo === 'permiso' ? (
          <>
            <b>Esta cuenta no puede guardar en el equipo.</b> {n ? `${cambios} sin guardar en la nube. ` : ''}Revisa que su email esté en la lista de acceso.
          </>
        ) : (
          <>
            <b>{n ? `${cambios} no se han podido guardar en la nube.` : 'No se ha podido sincronizar.'}</b> Se reintenta solo.
          </>
        )}
      </span>
      {fallo.tipo === 'sesion' && volverAEntrar ? (
        <button className="boton boton-pequeno" onClick={volverAEntrar}>
          Volver a entrar
        </button>
      ) : fallo.tipo === 'otro' && sincronizarAhora ? (
        <button className="boton boton-pequeno" onClick={reintentar}>
          Reintentar
        </button>
      ) : null}
    </div>
  );
}

/** Cuántas notas tienen mensajes nuevos de los demás. */
function NotasNuevas() {
  const { nuevos } = useHilos();
  const insignia = useRef<HTMLSpanElement>(null);
  useSaltoAlCambiar(insignia, nuevos);
  if (!nuevos) return null;
  return (
    <span ref={insignia} className="nav-insignia" aria-label={`${nuevos} ${nuevos === 1 ? 'nota con mensajes nuevos' : 'notas con mensajes nuevos'}`}>
      {nuevos}
    </span>
  );
}
