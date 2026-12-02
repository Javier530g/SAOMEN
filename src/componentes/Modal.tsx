import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icono } from './Icono';

/**
 * Ventana modal. En móvil sube desde abajo (hoja inferior) y en escritorio
 * aparece centrada. Con `lateral` se muestra como panel a la derecha en
 * pantallas grandes (lo usa la ficha de pieza).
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
}: {
  abierto: boolean;
  titulo: ReactNode;
  onCerrar: () => void;
  children: ReactNode;
  pie?: ReactNode;
  lateral?: boolean;
  ancho?: number;
  cabecera?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar();
    };
    document.addEventListener('keydown', tecla);
    document.body.classList.add('sin-scroll');
    return () => {
      document.removeEventListener('keydown', tecla);
      document.body.classList.remove('sin-scroll');
    };
  }, [abierto, onCerrar]);

  if (!abierto) return null;
  return createPortal(
    <div className={`modal-fondo ${lateral ? 'modal-fondo-lateral' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div
        ref={ref}
        className={`modal ${lateral ? 'modal-lateral' : ''}`}
        role="dialog"
        aria-modal="true"
        style={ancho ? { maxWidth: ancho } : undefined}
      >
        <header className="modal-cabecera">
          <div className="modal-titulo">{titulo}</div>
          {cabecera}
          <button className="boton-icono" onClick={onCerrar} aria-label="Cerrar">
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
