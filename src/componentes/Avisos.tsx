import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

type TipoAviso = 'ok' | 'error';
/** Botón del aviso: una función es «Deshacer»; si no, texto y acción propios. */
export type AccionAviso = (() => void) | { texto: string; alPulsar: () => void };
interface Aviso {
  id: number;
  texto: string;
  tipo: TipoAviso;
  accion?: { texto: string; alPulsar: () => void };
}

type Mostrar = (texto: string, tipo?: TipoAviso, accion?: AccionAviso) => void;
const Contexto = createContext<Mostrar>(() => {});

/** Mensajes breves en la parte inferior ("Pieza eliminada · Deshacer"). */
export function AvisosProvider({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const mostrar = useCallback<Mostrar>((texto, tipo = 'ok', a) => {
    const id = Date.now() + Math.random();
    const accion = typeof a === 'function' ? { texto: 'Deshacer', alPulsar: a } : a;
    setAvisos((x) => [...x.slice(-2), { id, texto, tipo, accion }]);
    // Con «Deshacer» se queda más rato, para que dé tiempo a pulsarlo.
    setTimeout(() => setAvisos((x) => x.filter((y) => y.id !== id)), accion ? 8000 : 3000);
  }, []);
  return (
    <Contexto.Provider value={mostrar}>
      {children}
      <div className="avisos" role="status" aria-live="polite">
        {avisos.map((a) => (
          <div key={a.id} className={`aviso aviso-${a.tipo}`}>
            <span>{a.texto}</span>
            {a.accion && (
              <button
                className="aviso-accion"
                onClick={() => {
                  a.accion!.alPulsar();
                  setAvisos((x) => x.filter((y) => y.id !== a.id));
                }}
              >
                {a.accion.texto}
              </button>
            )}
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}

export const useAviso = () => useContext(Contexto);
