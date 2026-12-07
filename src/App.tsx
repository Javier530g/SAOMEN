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

const NAV: { a: string; texto: string; icono: NombreIcono }[] = [
  { a: '/', texto: 'Hoy', icono: 'hoy' },
  { a: '/calendario', texto: 'Calendario', icono: 'calendario' },
  { a: '/clientes', texto: 'Clientes', icono: 'clientes' },
  { a: '/planes', texto: 'Planes', icono: 'planes' },
  { a: '/notas', texto: 'Notas', icono: 'notas' },
  { a: '/ajustes', texto: 'Ajustes', icono: 'ajustes' },
];

/** La pestaña en la que se está (-1 si ninguna). */
function pestanaDe(ruta: string) {
  return NAV.findIndex((n) => (n.a === '/' ? ruta === '/' : ruta === n.a || ruta.startsWith(`${n.a}/`)));
}

export default function App() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const actual = pestanaDe(pathname);

  // Al cambiar de pestaña, la pantalla nueva entra deslizándose desde el lado
  // de la pestaña tocada. En la misma pestaña se deja como siempre (vuelve arriba).
  const alPulsarPestana = (e: MouseEvent, i: number) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || pathname === NAV[i].a) return;
    e.preventDefault();
    conTransicion(() => navigate(NAV[i].a), i > actual ? 'adelante' : 'atras');
  };

  return (
    <TrabajoProvider>
      <MemoriaNavegacion />
      <AvisoDePantallaNueva />
      <div className="app">
        <nav className="nav" aria-label="Principal">
          {/* Móvil: la píldora detrás del icono de la pestaña activa, que se desliza al cambiar. */}
          {actual >= 0 && <span className="nav-indicador" aria-hidden="true" style={{ '--i': actual } as CSSProperties} />}
          <div className="nav-marca">
            <span className="marca">
              <Isotipo />
            </span>
            <span className="marca-sub">Planificador</span>
          </div>
          {NAV.map((n) => (
            <NavLink key={n.a} to={n.a} end={n.a === '/'} className="nav-enlace" onClick={(e) => alPulsarPestana(e, NAV.indexOf(n))}>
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
          <Routes>
            <Route path="/" element={<PantallaHoy />} />
            <Route path="/calendario" element={<PantallaCalendario />} />
            <Route path="/clientes" element={<PantallaClientes />} />
            <Route path="/clientes/:id" element={<PantallaClienteMes />} />
            <Route path="/planes" element={<PantallaPlanes />} />
            <Route path="/notas" element={<PantallaNotas />} />
            <Route path="/notas/:id" element={<PantallaNotas />} />
            <Route path="/ajustes" element={<PantallaAjustes />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <FichaPieza />
        <FichaEvento />
        <MoverPieza />
        <GrabacionHecha />
      </div>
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
