import { useState } from 'react';
import type { Id, MiembroEquipo } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { Campo } from './comunes';

/**
 * Responsables (Ajustes → Equipo). Si el equipo está vacío, no se muestra
 * nada de esto en la app.
 */

/** Chips para elegir quién se encarga. Volver a pulsar el elegido lo quita. */
export function CampoResponsable({
  valor,
  onCambiar,
  etiqueta = 'Responsable',
}: {
  valor: Id | null;
  onCambiar: (id: Id | null) => void;
  etiqueta?: string;
}) {
  const { datos } = useDatos();
  const equipo = datos.ajustes.equipo;
  if (equipo.length === 0) return null;
  return (
    <Campo etiqueta={etiqueta} ancho="completo">
      <div className="chips-filtro" role="radiogroup" aria-label={etiqueta}>
        {equipo.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={valor === m.id}
            className={`chip-filtro ${valor === m.id ? 'activo' : ''}`}
            onClick={() => onCambiar(valor === m.id ? null : m.id)}
          >
            <Inicial miembro={m} /> {m.nombre}
          </button>
        ))}
      </div>
    </Campo>
  );
}

/** Círculo con la inicial; el nombre completo va en el tooltip. */
export function Inicial({ miembro }: { miembro: MiembroEquipo }) {
  return (
    <span className="inicial" title={miembro.nombre} aria-label={miembro.nombre}>
      {miembro.nombre.charAt(0).toUpperCase()}
    </span>
  );
}

const CLAVE_YO = 'saomen:yo';

/**
 * A quién se está mirando en este dispositivo (null = a todo el equipo).
 * Se recuerda en el navegador: cada una elige su nombre una vez.
 */
export function useFiltroPersona(): [Id | null, (id: Id | null) => void] {
  const { datos } = useDatos();
  const [yo, setYoEstado] = useState<Id | null>(() => localStorage.getItem(CLAVE_YO));
  const setYo = (id: Id | null) => {
    if (id) localStorage.setItem(CLAVE_YO, id);
    else localStorage.removeItem(CLAVE_YO);
    setYoEstado(id);
  };
  // Si esa persona ya no está en el equipo, se vuelve a ver todo.
  const valido = yo && datos.ajustes.equipo.some((m) => m.id === yo) ? yo : null;
  return [valido, setYo];
}
