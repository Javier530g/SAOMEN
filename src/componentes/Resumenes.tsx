import { useRef, type ReactNode } from 'react';
import { Icono, type NombreIcono } from './Icono';
import { useSaltoAlCambiar } from './animaciones';

/**
 * Piezas de las pantallas de resumen (Web y Cobros): secciones con su cuenta
 * y cifras grandes que se tocan para ir a donde se ven enteras.
 */

export function Seccion({
  titulo,
  cuenta,
  clase = '',
  pie,
  siempre = false,
  children,
}: {
  titulo: string;
  cuenta: number | string;
  clase?: string;
  pie?: ReactNode;
  /** Se ve aunque la cuenta sea 0 (el gráfico de la semana). */
  siempre?: boolean;
  children: ReactNode;
}) {
  const vacia = cuenta === 0 && !siempre;
  const cuentaRef = useRef<HTMLSpanElement>(null);
  useSaltoAlCambiar(cuentaRef, cuenta);
  return (
    <section className={`hoy-seccion ${vacia ? 'hoy-seccion-vacia' : ''} ${clase}`}>
      <h2>
        {titulo}
        <span ref={cuentaRef} className="hoy-cuenta">
          {cuenta === 0 ? 'Nada' : cuenta}
        </span>
      </h2>
      {!vacia && <div className="hoy-lista">{children}</div>}
      {pie}
    </section>
  );
}

export type Tono = 'marca' | 'azul' | 'morado' | 'ok' | 'aviso' | 'peligro';

/** Una cifra grande que se toca para ir a donde se ve entera. */
export function Cifra({ icono, valor, texto, tono, onPulsar }: { icono: NombreIcono; valor: number | string; texto: string; tono: Tono; onPulsar: () => void }) {
  const ref = useRef<HTMLElement>(null);
  useSaltoAlCambiar(ref, valor);
  return (
    <button className={`cifra tono-${tono}`} onClick={onPulsar}>
      <span className="cifra-icono">
        <Icono nombre={icono} tam={18} />
      </span>
      <b ref={ref}>{valor}</b>
      <span className="cifra-texto">{texto}</span>
    </button>
  );
}

