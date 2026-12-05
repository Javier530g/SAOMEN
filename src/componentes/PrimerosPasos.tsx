import { Link } from 'react-router-dom';
import { Icono } from './Icono';
import { Vacio } from './comunes';

/** Pantalla vacía cuando todavía no hay clientes activos. */
export function PrimerosPasos({ titulo }: { titulo: string }) {
  return (
    <div className="pantalla">
      <header className="cabecera">
        <h1>{titulo}</h1>
      </header>
      <Vacio titulo="Sin clientes todavía">
        <Link to="/clientes" className="boton boton-primario">
          <Icono nombre="clientes" /> Crear cliente
        </Link>
      </Vacio>
    </div>
  );
}
