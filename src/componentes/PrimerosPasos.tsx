import { Link } from 'react-router-dom';
import { Atras, CON_ATRAS } from '../estado/Navegacion';
import { Icono } from './Icono';
import { Vacio } from './comunes';
import { SelectorZona } from './SelectorZona';

/** Pantalla vacía cuando todavía no hay clientes activos. */
export function PrimerosPasos({ titulo }: { titulo: string }) {
  return (
    <div className="pantalla">
      <header className="cabecera">
        <Atras />
        <h1>{titulo}</h1>
        {titulo === 'Hoy' && <SelectorZona className="solo-movil" />}
      </header>
      <Vacio titulo="Sin clientes todavía">
        <Link to="/clientes" state={CON_ATRAS} className="boton boton-primario">
          <Icono nombre="clientes" /> Crear cliente
        </Link>
      </Vacio>
    </div>
  );
}
