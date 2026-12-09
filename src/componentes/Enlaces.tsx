import { createContext, useContext, useState, type MouseEvent, type ReactNode } from 'react';
import { dominio, enlacesDe, partirEnlaces } from '../logica/enlaces';
import { Icono } from './Icono';
import { Modal } from './Modal';

/**
 * Enlaces de las notas: se ven en azul y, al pulsarlos, primero se pregunta
 * si abrirlos (así no se abre nada sin querer al tocar un mensaje). La ventana
 * vive aquí arriba, fuera de los mensajes, para que sus clics no lleguen a la
 * burbuja que hay debajo.
 */
const ContextoEnlace = createContext<(url: string) => void>(() => {});

export function EnlacesProvider({ children }: { children: ReactNode }) {
  const [url, setUrl] = useState<string | null>(null);
  const cerrar = () => setUrl(null);
  return (
    <ContextoEnlace.Provider value={setUrl}>
      {children}
      <Modal
        abierto={!!url}
        titulo="¿Abrir el enlace?"
        onCerrar={cerrar}
        ancho={440}
        pie={
          <>
            <button className="boton" onClick={cerrar}>
              Cancelar
            </button>
            {/* Un enlace de verdad (no window.open): el iPhone lo abre sin bloquearlo.
                Se cierra un instante después: si el enlace desaparece en el mismo
                clic, el navegador ya no lo abre. */}
            <a className="boton boton-primario" href={url ?? undefined} target="_blank" rel="noopener noreferrer" onClick={() => setTimeout(cerrar)}>
              <Icono nombre="externo" tam={17} /> Abrir
            </a>
          </>
        }
      >
        {url && (
          <div className="enlace-confirmar">
            <b>{dominio(url)}</b>
            <span>{url}</span>
          </div>
        )}
      </Modal>
    </ContextoEnlace.Provider>
  );
}

const usePedirEnlace = () => useContext(ContextoEnlace);

/** Un enlace que, al pulsarlo, pregunta antes de abrirse. */
function Enlace({ url, children, className = 'enlace' }: { url: string; children: ReactNode; className?: string }) {
  const pedir = usePedirEnlace();
  return (
    <a
      className={className}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation(); // que no se elija la burbuja ni se abra la tarjeta
        pedir(url);
      }}
    >
      {children}
    </a>
  );
}

/** Texto con sus enlaces en azul y que se pueden pulsar. */
export function TextoConEnlaces({ texto }: { texto: string }) {
  return (
    <>
      {partirEnlaces(texto).map((t, i) =>
        t.url ? (
          <Enlace key={i} url={t.url}>
            {t.texto}
          </Enlace>
        ) : (
          t.texto
        ),
      )}
    </>
  );
}

/** Debajo de un cuadro de texto: los enlaces que tiene, para abrirlos. */
export function EnlacesDelTexto({ texto }: { texto: string }) {
  const urls = enlacesDe(texto);
  if (!urls.length) return null;
  return (
    <div className="enlaces-del-texto">
      {urls.map((u) => (
        <Enlace key={u} url={u} className="enlace-ficha">
          <Icono nombre="externo" tam={14} />
          {dominio(u)}
        </Enlace>
      ))}
    </div>
  );
}
