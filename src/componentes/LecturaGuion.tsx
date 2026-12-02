import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Pieza } from '../modelo/tipos';
import { tituloVisible } from '../logica/piezas';
import { Icono } from './Icono';

/** Guion a pantalla completa con letra grande, para leerlo mientras se graba. */
export function LecturaGuion({ pieza, onCerrar }: { pieza: Pieza; onCerrar: () => void }) {
  const [tam, setTam] = useState(28);
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    document.addEventListener('keydown', f);
    document.body.classList.add('sin-scroll');
    return () => {
      document.removeEventListener('keydown', f);
      document.body.classList.remove('sin-scroll');
    };
  }, [onCerrar]);

  return createPortal(
    <div className="lectura" role="dialog" aria-modal="true" aria-label={`Guion: ${tituloVisible(pieza)}`}>
      <header className="lectura-barra">
        <span className="lectura-titulo">{tituloVisible(pieza)}</span>
        <button className="boton-icono" onClick={() => setTam((t) => Math.max(18, t - 4))} aria-label="Letra más pequeña">
          A−
        </button>
        <button className="boton-icono" onClick={() => setTam((t) => Math.min(64, t + 4))} aria-label="Letra más grande">
          A+
        </button>
        <button className="boton-icono" onClick={onCerrar} aria-label="Cerrar">
          <Icono nombre="cerrar" />
        </button>
      </header>
      <div className="lectura-texto" style={{ fontSize: tam }}>
        {pieza.guion.trim() || pieza.contenido || 'Este guion está vacío.'}
      </div>
    </div>,
    document.body,
  );
}
