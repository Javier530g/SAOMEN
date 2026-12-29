/**
 * Dibujos de las notificaciones: la campana (con el puntito rojo cuando están
 * activadas), la puesta de sol de «la tarde antes» y el reloj de «el mismo
 * día». Son ayuda visual: el texto de al lado dice lo mismo.
 */

export function DibujoCampana({ activa }: { activa: boolean }) {
  return (
    <svg className={`dibujo-campana ${activa ? 'activa' : ''}`} viewBox="0 0 64 64" aria-hidden="true">
      <path className="campana-cuerpo" d="M32 9c-9.4 0-16 7.2-16 16.5v8.2c0 2.6-1 5.1-2.8 7L11 43h42l-2.2-2.3c-1.8-1.9-2.8-4.4-2.8-7v-8.2C48 16.2 41.4 9 32 9z" />
      <path className="campana-badajo" d="M26 48a6 6 0 0 0 12 0" />
      <circle className="campana-punto" cx="48" cy="14" r="7" />
    </svg>
  );
}

/** La tarde antes: el sol poniéndose. */
export function DibujoTardeAntes() {
  return (
    <svg className="dibujo-notif" viewBox="0 0 64 40" aria-hidden="true">
      <path className="tarde-rayos" d="M32 6v5M17 12.5l3.4 3.4M47 12.5l-3.4 3.4M9 28h4.5M50.5 28H55" />
      <path className="tarde-sol" d="M19 28a13 13 0 0 1 26 0z" />
      <path className="tarde-horizonte" d="M6 28h52" />
      <path className="tarde-horizonte tarde-horizonte-2" d="M17 34h30" />
    </svg>
  );
}

/** El mismo día: el reloj, un rato antes de la hora. */
export function DibujoMismoDia() {
  return (
    <svg className="dibujo-notif" viewBox="0 0 64 40" aria-hidden="true">
      <circle className="reloj-esfera" cx="32" cy="20" r="15" />
      <path className="reloj-marcas" d="M32 8.5v3M32 28.5v3M20.5 20h3M40.5 20h3" />
      <path className="reloj-agujas" d="M32 13v7l5 3.5" />
      <circle className="reloj-centro" cx="32" cy="20" r="2" />
    </svg>
  );
}
