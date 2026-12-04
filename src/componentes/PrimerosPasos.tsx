import { Link } from 'react-router-dom';
import { useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { datosDemo } from '../datos/demo';
import { Icono } from './Icono';
import { Vacio } from './comunes';

/** Pantalla vacía cuando todavía no hay clientes activos. */
export function PrimerosPasos({ titulo }: { titulo: string }) {
  const { acciones } = useDatos();
  const { mes } = useTrabajo();
  return (
    <div className="pantalla">
      <header className="cabecera">
        <h1>{titulo}</h1>
      </header>
      <Vacio titulo="Sin clientes todavía">
        <div className="fila-botones">
          <Link to="/clientes" className="boton boton-primario">
            <Icono nombre="clientes" /> Crear cliente
          </Link>
          <button className="boton" onClick={() => acciones.reemplazarTodo(datosDemo(mes))}>
            Ver ejemplo
          </button>
        </div>
      </Vacio>
    </div>
  );
}
