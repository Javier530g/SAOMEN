import type { CSSProperties } from 'react';
import { Icono } from '../componentes/Icono';

/**
 * Dibujos pequeños para las elecciones de los cobros: cuadritos de meses o
 * una barra partida en pagos. Verde es lo cobrado, azul lo que toca ahora y
 * gris lo que falta. Son solo decoración (los textos dicen lo mismo).
 */

type Estado = 'cobrado' | 'hoy' | 'pendiente' | 'vacio';

function Barra({ partes, icono }: { partes: [number, Estado][]; icono?: 'entrega' | 'check' | 'reloj' }) {
  return (
    <span className={`dibujo-puntual ${icono ? 'con-icono' : ''}`} aria-hidden="true">
      {partes.map(([peso, e], i) => (
        <span key={i} className={`ec-${e}`} style={{ flexGrow: peso } as CSSProperties} />
      ))}
      {icono && (
        <span className={`dibujo-icono dibujo-icono-${icono}`}>
          <Icono nombre={icono} tam={13} />
        </span>
      )}
    </span>
  );
}

/** Cada mes: una fila de meses, unos cobrados y otros por llegar. */
export function DibujoMensual() {
  return (
    <span className="dibujo-mensual" aria-hidden="true">
      {(['cobrado', 'cobrado', 'cobrado', 'hoy', 'pendiente', 'pendiente'] as const).map((e, i) => (
        <span key={i} className={`dibujo-mes ec-${e}`} />
      ))}
    </span>
  );
}

/** Todo de una vez: una sola barra. */
export const DibujoUnPago = () => <Barra partes={[[1, 'hoy']]} />;
/** En varias partes. */
export const DibujoVarios = () => <Barra partes={[[2, 'cobrado'], [1, 'hoy'], [2, 'pendiente']]} />;
/** Mitad y mitad. */
export const DibujoMitad = () => <Barra partes={[[1, 'cobrado'], [1, 'pendiente']]} />;
/** Mitad al empezar y mitad al entregar (proyectos). */
export const DibujoMitadEntrega = () => <Barra partes={[[1, 'cobrado'], [1, 'pendiente']]} icono="entrega" />;
/** Todo al entregar (proyectos). */
export const DibujoEntrega = () => <Barra partes={[[2, 'vacio'], [1, 'hoy']]} icono="entrega" />;
/** En plazos iguales, uno cada mes. */
export const DibujoIguales = () => <Barra partes={[[1, 'cobrado'], [1, 'hoy'], [1, 'pendiente'], [1, 'pendiente']]} />;
/** A medida: cada pago con su importe. */
export const DibujoMedida = () => <Barra partes={[[3, 'cobrado'], [1, 'hoy'], [2, 'pendiente']]} />;
/** Aún sin cobrar. */
export const DibujoPendiente = () => <Barra partes={[[1, 'vacio']]} icono="reloj" />;
/** Ya cobrado. */
export const DibujoPagado = () => <Barra partes={[[1, 'cobrado']]} icono="check" />;
