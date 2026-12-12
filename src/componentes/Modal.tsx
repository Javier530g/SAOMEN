import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icono } from './Icono';

/** Ventanas abiertas, de abajo arriba: Escape cierra solo la de encima. */
const abiertas: symbol[] = [];

/**
 * Ventana modal. En móvil sube desde abajo (hoja inferior) y en escritorio
 * aparece centrada. Con `lateral` se muestra como panel a la derecha en
 * pantallas grandes (lo usa la ficha de pieza). Con `completa` ocupa toda la
 * pantalla (pasos para elegir cliente y día al añadir).
 */
export function Modal({
  abierto,
  titulo,
  onCerrar,
  children,
  pie,
  lateral = false,
  ancho,
  cabecera,
  completa = false,
  onAtras,
  clase = '',
}: {
  abierto: boolean;
  titulo: ReactNode;
  onCerrar: () => void;
  children: ReactNode;
  pie?: ReactNode;
  lateral?: boolean;
  ancho?: number;
  cabecera?: ReactNode;
  completa?: boolean;
  /** Muestra una flecha para volver al paso anterior. */
  onAtras?: () => void;
  /** Clase extra para la ventana (p. ej. el aviso rojo de borrar todo). */
  clase?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Antes de cerrar se suelta el campo en el que se escribe, para que lo que
  // tenga a medias (la rueda de la hora en el iPhone) llegue a guardarse.
  // En las fichas nuevas solo toca el borrador: cerrar sigue sin crear nada.
  const cerrar = () => {
    const activo = document.activeElement;
    if (activo instanceof HTMLElement && ref.current?.contains(activo)) activo.blur();
    onCerrar();
  };
  const alCerrar = useRef(cerrar);
  useEffect(() => {
    alCerrar.current = cerrar;
  });
  useEffect(() => {
    if (!abierto) return;
    const yo = Symbol();
    abiertas.push(yo);
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && abiertas[abiertas.length - 1] === yo) alCerrar.current();
    };
    document.addEventListener('keydown', tecla);
    document.body.classList.add('sin-scroll');
    return () => {
      abiertas.splice(abiertas.indexOf(yo), 1);
      document.removeEventListener('keydown', tecla);
      if (abiertas.length === 0) document.body.classList.remove('sin-scroll');
    };
  }, [abierto]);

  if (!abierto) return null;
  return createPortal(
    <div
      className={`modal-fondo ${lateral ? 'modal-fondo-lateral' : ''} ${completa ? 'modal-fondo-completa' : ''}`}
      onMouseDown={(e) => e.target === e.currentTarget && cerrar()}
    >
      <div
        ref={ref}
        className={`modal ${lateral ? 'modal-lateral' : ''} ${completa ? 'modal-completa' : ''} ${clase}`}
        role="dialog"
        aria-modal="true"
        style={ancho ? { maxWidth: ancho } : undefined}
      >
        <header className={`modal-cabecera ${onAtras ? 'con-atras' : ''}`}>
          {onAtras && (
            <button className="boton-icono" onClick={onAtras} aria-label="Volver">
              <Icono nombre="volver" />
            </button>
          )}
          <div className="modal-titulo">{titulo}</div>
          {cabecera}
          <button className="boton-icono" onClick={cerrar} aria-label="Cerrar">
            <Icono nombre="cerrar" />
          </button>
        </header>
        <div className="modal-cuerpo">{children}</div>
        {pie && <footer className="modal-pie">{pie}</footer>}
      </div>
    </div>,
    document.body,
  );
}

// ---------- Confirmación ----------

interface OpcionesConfirmar {
  titulo: string;
  mensaje?: ReactNode;
  aceptar?: string;
  peligro?: boolean;
}
type Confirmar = (o: OpcionesConfirmar) => Promise<boolean>;
const ContextoConfirmar = createContext<Confirmar>(async () => false);

export function ConfirmarProvider({ children }: { children: ReactNode }) {
  const [pendiente, setPendiente] = useState<(OpcionesConfirmar & { resolver: (v: boolean) => void }) | null>(null);
  const confirmar = useCallback<Confirmar>(
    (o) => new Promise((resolver) => setPendiente({ ...o, resolver })),
    [],
  );
  const cerrar = (v: boolean) => {
    pendiente?.resolver(v);
    setPendiente(null);
  };
  return (
    <ContextoConfirmar.Provider value={confirmar}>
      {children}
      <Modal
        abierto={!!pendiente}
        titulo={pendiente?.titulo}
        onCerrar={() => cerrar(false)}
        ancho={440}
        pie={
          <>
            <button className="boton" onClick={() => cerrar(false)}>
              Cancelar
            </button>
            <button
              className={`boton ${pendiente?.peligro ? 'boton-peligro' : 'boton-primario'}`}
              onClick={() => cerrar(true)}
              autoFocus
            >
              {pendiente?.aceptar ?? 'Aceptar'}
            </button>
          </>
        }
      >
        {pendiente?.mensaje && <div className="texto-confirmar">{pendiente.mensaje}</div>}
      </Modal>
    </ContextoConfirmar.Provider>
  );
}

export const useConfirmar = () => useContext(ContextoConfirmar);
