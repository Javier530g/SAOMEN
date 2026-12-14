import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import type { Mes } from '../modelo/tipos';
import { Icono } from '../componentes/Icono';
import { useTrabajo } from './Trabajo';
import { conTransicion } from './transiciones';

/**
 * Navegación entre páginas, siempre igual:
 *
 * - Al entrar en una página desde otra (un aviso de Hoy, una tarjeta de
 *   cliente…) se usa `useIr()`. Esa página muestra arriba la flecha
 *   `<Atras />`, que vuelve exactamente a donde se estaba.
 * - Las pestañas de la barra (Hoy, Calendario, Clientes…) son el punto de
 *   partida: ahí no hay flecha.
 * - Al volver (con la flecha o con el «atrás» del móvil) cada página recupera
 *   su scroll y el mes que tenía. Al entrar en una página nueva se empieza
 *   arriba del todo.
 */

interface EstadoNavegacion {
  /** Se llegó desde otra página de la app: hay a dónde volver. */
  atras?: boolean;
  /** Mes en el que se abre la página. Se aplica junto con el cambio de página. */
  mes?: Mes;
  /** Día que se elige al llegar (el calendario web en el móvil). */
  dia?: string;
}

interface Recuerdo {
  y: number;
  mes: Mes;
}

const CLAVE = 'saomen:sesion:navegacion';
const MAX_RECUERDOS = 50;

function leerRecuerdos(): Map<string, Recuerdo> {
  try {
    return new Map(JSON.parse(sessionStorage.getItem(CLAVE) ?? '[]') as [string, Recuerdo][]);
  } catch {
    return new Map();
  }
}
const recuerdos = leerRecuerdos();
function recordar(clave: string, r: Recuerdo) {
  recuerdos.delete(clave);
  recuerdos.set(clave, r);
  while (recuerdos.size > MAX_RECUERDOS) recuerdos.delete(recuerdos.keys().next().value!);
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify([...recuerdos]));
  } catch {
    // Sin sessionStorage solo se pierde el recuerdo al recargar.
  }
}

/** Lleva el scroll a `y`; si la página aún se está pintando y no llega, lo reintenta un momento. */
function desplazarA(y: number) {
  window.scrollTo(0, y);
  if (y === 0) return;
  let intentos = 0;
  const reintentar = () => {
    if (Math.abs(window.scrollY - y) < 2 || ++intentos > 30) return;
    window.scrollTo(0, y);
    requestAnimationFrame(reintentar);
  };
  requestAnimationFrame(reintentar);
}

/**
 * Apunta el scroll y el mes de cada página mientras se está en ella y los
 * recupera al volver. Va una sola vez, dentro del router y de TrabajoProvider.
 */
export function MemoriaNavegacion() {
  const location = useLocation();
  const tipo = useNavigationType();
  const { mes, setMes } = useTrabajo();
  const actual = useRef({ clave: location.key, y: window.scrollY, mes });

  useEffect(() => {
    // El navegador no debe poner el scroll por su cuenta: lo hace esta memoria.
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    const alDesplazar = () => (actual.current.y = window.scrollY);
    window.addEventListener('scroll', alDesplazar, { passive: true });
    return () => window.removeEventListener('scroll', alDesplazar);
  }, []);

  // El mes que se ve en la página actual (cambia con el selector de mes).
  useEffect(() => {
    if (actual.current.clave === location.key) actual.current.mes = mes;
  }, [mes, location.key]);

  useLayoutEffect(() => {
    const previa = actual.current;
    if (previa.clave === location.key) return;
    recordar(previa.clave, { y: previa.y, mes: previa.mes });
    const vuelta = tipo === 'POP' ? recuerdos.get(location.key) : undefined;
    const nuevoMes = vuelta?.mes ?? (location.state as EstadoNavegacion | null)?.mes ?? mes;
    actual.current = { clave: location.key, y: vuelta?.y ?? 0, mes: nuevoMes };
    if (nuevoMes !== mes) setMes(nuevoMes);
    desplazarA(vuelta?.y ?? 0);
    // Solo al cambiar de página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  return null;
}

/**
 * Ir a otra página de la app dejando la flecha para volver. Con `mes`, la
 * página se abre en ese mes. El mes no se cambia aquí sino al llegar
 * (MemoriaNavegacion): el router cambia de página en una transición y, si
 * el mes cambiara antes, la página de la que se sale se recordaría con el
 * mes nuevo.
 */
export function useIr() {
  const navigate = useNavigate();
  return useCallback(
    (ruta: string, mes?: Mes, dia?: string) =>
      conTransicion(() => navigate(ruta, { state: { atras: true, mes, dia } satisfies EstadoNavegacion }), 'adelante'),
    [navigate],
  );
}

/** Día con el que se llegó a la página (ver `useIr`), si lo hay. */
export function useDiaDeLlegada(): string | undefined {
  return (useLocation().state as EstadoNavegacion | null)?.dia;
}

/** Estado para un `<Link>`: la página de destino muestra la flecha para volver. */
export const CON_ATRAS: EstadoNavegacion = { atras: true };

/**
 * Flecha para volver a donde se estaba. Si se llegó a la página directamente
 * (enlace, recarga sin historial…) lleva a `alternativa`; sin ella no se
 * muestra (las pestañas principales no la necesitan). Al bajar por la página
 * y dejar de verse, aparece una flecha flotante arriba a la izquierda.
 */
export function Atras({ alternativa }: { alternativa?: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const ref = useRef<HTMLButtonElement>(null);
  const [fuera, setFuera] = useState(false);
  const puedeVolver = (location.state as EstadoNavegacion | null)?.atras === true && window.history.length > 1;
  const visible = puedeVolver || !!alternativa;

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    // En pantallas anchas la barra de arriba (56 px) también la tapa.
    const barra = window.matchMedia('(min-width: 720px)').matches ? 56 : 0;
    const io = new IntersectionObserver(([e]) => setFuera(!e.isIntersecting), { rootMargin: `-${barra}px 0px 0px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  if (!visible) return null;
  const volver = () => conTransicion(() => (puedeVolver ? navigate(-1) : navigate(alternativa!, { replace: true })), 'atras');
  return (
    <>
      <button ref={ref} type="button" className="boton-icono boton-atras" aria-label="Volver" title="Volver" onClick={volver}>
        <Icono nombre="volver" />
      </button>
      {fuera &&
        createPortal(
          <button type="button" className="boton-atras-flotante" aria-label="Volver" title="Volver" onClick={volver}>
            <Icono nombre="volver" />
          </button>,
          document.body,
        )}
    </>
  );
}

/**
 * Como useState, pero se recuerda durante la sesión: al volver a la página
 * (o cambiar de pestaña y regresar) sigue como se dejó (filtros, vista…).
 */
export function usePorSesion<T>(clave: string, inicial: T): [T, (v: T) => void] {
  const k = `saomen:sesion:${clave}`;
  const [valor, setValor] = useState<T>(() => {
    try {
      const guardado = sessionStorage.getItem(k);
      return guardado === null ? inicial : (JSON.parse(guardado) as T);
    } catch {
      return inicial;
    }
  });
  const cambiar = useCallback(
    (v: T) => {
      setValor(v);
      try {
        sessionStorage.setItem(k, JSON.stringify(v));
      } catch {
        // Sin sessionStorage se recuerda solo mientras la página está abierta.
      }
    },
    [k],
  );
  return [valor, cambiar];
}
