import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Icono, type NombreIcono } from './Icono';
import { useClickFuera } from './comunes';

export interface OpcionMenu {
  texto: string;
  icono?: NombreIcono;
  peligro?: boolean;
  alPulsar: () => void;
}

/** Botón "⋮" que despliega acciones secundarias. */
export function Menu({ opciones, etiqueta = 'Más acciones', boton }: { opciones: OpcionMenu[]; etiqueta?: string; boton?: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const cerrar = useCallback(() => setAbierto(false), []);
  useClickFuera(ref, abierto, cerrar);
  return (
    <div className="menu" ref={ref}>
      <button
        type="button"
        className={boton ? 'boton' : 'boton-icono'}
        aria-label={etiqueta}
        aria-expanded={abierto}
        onClick={(e) => {
          e.stopPropagation();
          setAbierto((a) => !a);
        }}
      >
        {boton ?? <Icono nombre="mas_vert" />}
      </button>
      {abierto && (
        <div className="menu-lista" role="menu">
          {opciones.map((o) => (
            <button
              key={o.texto}
              role="menuitem"
              className={`menu-opcion ${o.peligro ? 'menu-peligro' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setAbierto(false);
                o.alPulsar();
              }}
            >
              {o.icono && <Icono nombre={o.icono} tam={18} />}
              {o.texto}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
