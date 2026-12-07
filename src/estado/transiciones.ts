import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Animación al cambiar de pantalla (pestañas, entrar en un cliente, abrir una
 * nota, volver…). Usa las View Transitions del navegador: hace una foto de la
 * pantalla de antes, cambia la página y desliza la nueva encima. Como solo se
 * mueven fotos, nada de la página real se descoloca mientras tanto (botones
 * flotantes, ventanas…). La barra de abajo y la zona de la hora no se mueven
 * (los estilos están en base.css, «Cambio de pantalla»).
 *
 * Donde no hay View Transitions o se ha pedido menos movimiento en el sistema,
 * la página cambia sin más.
 */

/** Hacia dónde va el cambio: la pantalla nueva entra por la derecha o por la izquierda. */
export type Sentido = 'adelante' | 'atras';

interface Transicion {
  finished: Promise<void>;
}
type DocumentoConTransiciones = Document & {
  startViewTransition?: (cambiar: () => Promise<void>) => Transicion;
};

/** Lo más que se espera a que React pinte la pantalla nueva antes de animarla. */
const ESPERA_MAX_MS = 400;

/** Columna de la píldora de la barra de abajo (la pestaña activa), o null. */
function columnaPildora(): number | null {
  const v = document.querySelector<HTMLElement>('.nav-indicador')?.style.getPropertyValue('--i');
  return v ? Number(v) : null;
}

/** Cambios de pantalla esperando a estar pintados. */
const pendientes = new Set<() => void>();
let ultima = 0;

export function conTransicion(cambiar: () => void, sentido: Sentido) {
  const doc = document as DocumentoConTransiciones;
  if (!doc.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    cambiar();
    return;
  }
  const raiz = document.documentElement;
  const esta = ++ultima;
  raiz.dataset.transicion = sentido;
  const columnaAntes = columnaPildora();
  const quitar = () => {
    if (esta === ultima) delete raiz.dataset.transicion;
  };
  try {
    const t = doc.startViewTransition(
      () =>
        new Promise<void>((listo) => {
          const terminar = () => {
            clearTimeout(reloj);
            pendientes.delete(terminar);
            // Cuántas columnas se mueve la píldora (base.css, pildora-viaja).
            const columnaDespues = columnaPildora();
            const salto = columnaAntes !== null && columnaDespues !== null ? columnaAntes - columnaDespues : 0;
            raiz.style.setProperty('--salto', String(salto));
            listo();
          };
          const reloj = setTimeout(terminar, ESPERA_MAX_MS);
          pendientes.add(terminar);
          cambiar();
        }),
    );
    t.finished.then(quitar, quitar);
  } catch {
    quitar();
    cambiar();
  }
}

/**
 * Avisa de que la pantalla nueva ya está en la página, para que empiece la
 * animación. Va una sola vez, dentro del router y después de MemoriaNavegacion
 * (así la foto de la pantalla nueva ya tiene su scroll).
 */
export function AvisoDePantallaNueva() {
  const { key } = useLocation();
  useLayoutEffect(() => {
    [...pendientes].forEach((terminar) => terminar());
  }, [key]);
  return null;
}
