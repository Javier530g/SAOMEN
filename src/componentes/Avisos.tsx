import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

type TipoAviso = 'ok' | 'error';
interface Aviso {
  id: number;
  texto: string;
  tipo: TipoAviso;
  deshacer?: () => void;
}

type Mostrar = (texto: string, tipo?: TipoAviso, deshacer?: () => void) => void;
const Contexto = createContext<Mostrar>(() => {});

/** Mensajes breves en la parte inferior ("Pieza eliminada · Deshacer"). */
export function AvisosProvider({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const mostrar = useCallback<Mostrar>((texto, tipo = 'ok', deshacer) => {
    const id = Date.now() + Math.random();
    setAvisos((a) => [...a.slice(-2), { id, texto, tipo, deshacer }]);
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), deshacer ? 6000 : 3000);
  }, []);
  return (
    <Contexto.Provider value={mostrar}>
      {children}
      <div className="avisos" role="status" aria-live="polite">
        {avisos.map((a) => (
          <div key={a.id} className={`aviso aviso-${a.tipo}`}>
            <span>{a.texto}</span>
            {a.deshacer && (
              <button
                className="aviso-accion"
                onClick={() => {
                  a.deshacer!();
                  setAvisos((x) => x.filter((y) => y.id !== a.id));
                }}
              >
                Deshacer
              </button>
            )}
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}

export const useAviso = () => useContext(Contexto);
