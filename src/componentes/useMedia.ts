import { useEffect, useState } from 'react';

export function useMedia(consulta: string): boolean {
  const [coincide, setCoincide] = useState(() => window.matchMedia(consulta).matches);
  useEffect(() => {
    const mq = window.matchMedia(consulta);
    const f = () => setCoincide(mq.matches);
    mq.addEventListener('change', f);
    f();
    return () => mq.removeEventListener('change', f);
  }, [consulta]);
  return coincide;
}

/** Móvil: menos de 720 px de ancho. */
export const useEsMovil = () => useMedia('(max-width: 719px)');

/**
 * Con ratón y teclado físico (escritorio). En móvil y tablet no se pone el
 * cursor solo en un campo, para que el teclado no salga hasta tocarlo.
 */
export const conTecladoFisico = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
