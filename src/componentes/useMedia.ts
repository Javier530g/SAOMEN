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
