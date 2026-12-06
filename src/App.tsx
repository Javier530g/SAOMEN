import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { Icono, type NombreIcono } from './componentes/Icono';
import { TrabajoProvider } from './estado/Trabajo';
import { MemoriaNavegacion } from './estado/Navegacion';
import { useSesion } from './estado/Acceso';
import { FichaPieza } from './pantallas/FichaPieza';
import { FichaEvento } from './pantallas/FichaEvento';
import { MoverPieza } from './componentes/MoverPieza';
import { GrabacionHecha } from './componentes/GrabacionHecha';
import { Isotipo } from './componentes/Isotipo';
import { PantallaHoy } from './pantallas/Hoy';
import { PantallaCalendario } from './pantallas/Calendario';
import { PantallaClientes } from './pantallas/Clientes';
import { PantallaClienteMes } from './pantallas/ClienteMes';
import { PantallaPlanes } from './pantallas/Planes';
import { PantallaAjustes } from './pantallas/Ajustes';

const NAV: { a: string; texto: string; icono: NombreIcono }[] = [
  { a: '/', texto: 'Hoy', icono: 'hoy' },
  { a: '/calendario', texto: 'Calendario', icono: 'calendario' },
  { a: '/clientes', texto: 'Clientes', icono: 'clientes' },
  { a: '/planes', texto: 'Planes', icono: 'planes' },
  { a: '/ajustes', texto: 'Ajustes', icono: 'ajustes' },
];

export default function App() {
  return (
    <TrabajoProvider>
      <MemoriaNavegacion />
      <div className="app">
        <nav className="nav" aria-label="Principal">
          <div className="nav-marca">
            <span className="marca">
              <Isotipo />
            </span>
            <span className="marca-sub">Planificador</span>
          </div>
          {NAV.map((n) => (
            <NavLink key={n.a} to={n.a} end={n.a === '/'} className="nav-enlace">
              <Icono nombre={n.icono} tam={22} />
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

/** Sin cobertura: se sigue trabajando con la copia del dispositivo y se avisa de lo pendiente. */
function BandaConexion() {
  const { conexion } = useSesion();
  if (!conexion || conexion.enLinea) return null;
  const n = conexion.pendientes;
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
