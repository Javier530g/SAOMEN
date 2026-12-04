import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { Icono, type NombreIcono } from './componentes/Icono';
import { TrabajoProvider } from './estado/Trabajo';
import { FichaPieza } from './pantallas/FichaPieza';
import { FichaEvento } from './pantallas/FichaEvento';
import { MoverPieza } from './componentes/MoverPieza';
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
      </div>
    </TrabajoProvider>
  );
}
