import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * Animaciones pequeñas y rápidas (menos de medio segundo) que acompañan a lo
 * que se hace sin hacer esperar. Con «reducir movimiento» en el sistema no
 * se anima nada.
 */

export const sinMovimiento = () =>
  typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/**
 * Al cambiar `clave` (un mes «2026-12»), el elemento entra deslizándose: desde
 * la derecha si se avanza y desde la izquierda si se retrocede.
 */
export function useDeslizarAlCambiar(ref: RefObject<HTMLElement | null>, clave: string, distancia = 28) {
  const antes = useRef(clave);
  useLayoutEffect(() => {
    const previa = antes.current;
    antes.current = clave;
    const el = ref.current;
    if (previa === clave || !el?.animate || sinMovimiento()) return;
    const dx = clave > previa ? distancia : -distancia;
    el.animate([{ opacity: 0.15, transform: `translateX(${dx}px)` }, { opacity: 1, transform: 'none' }], {
      duration: 260,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    });
  }, [clave, distancia, ref]);
}

/**
 * Al cambiar `valor` (un contador), el elemento da un saltito. No al aparecer:
 * solo cuando el número cambia mientras se ve.
 */
export function useSaltoAlCambiar(ref: RefObject<HTMLElement | null>, valor: unknown) {
  const antes = useRef(valor);
  useEffect(() => {
    if (Object.is(antes.current, valor)) return;
    antes.current = valor;
    const el = ref.current;
    if (!el?.animate || sinMovimiento()) return;
    el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }], {
      duration: 320,
      easing: 'cubic-bezier(0.3, 1.4, 0.6, 1)',
    });
  }, [valor, ref]);
}

/**
 * true durante `ms` justo después de que `valor` pase a true mientras se ve
 * (no si ya llega en true al abrir la pantalla): para celebrar lo que se
 * acaba de hacer, no lo que ya estaba hecho.
 */
export function useRecienActivado(valor: boolean, ms = 700) {
  const [recien, setRecien] = useState(false);
  const antes = useRef(valor);
  useEffect(() => {
    const previo = antes.current;
    antes.current = valor;
    if (!valor || previo) {
      setRecien(false);
      return;
    }
    setRecien(true);
    const t = setTimeout(() => setRecien(false), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return recien;
}
