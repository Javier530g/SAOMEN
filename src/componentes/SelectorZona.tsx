import { useMemo } from 'react';
import { useDatos } from '../estado/DatosProvider';
import { useCambiarZona, useZona, type Zona } from '../estado/Zona';
import { hoyISO } from '../logica/fechas';

/**
 * «Redes | Web»: para pasar de una parte de la app a la otra. En pantallas
 * anchas va en la barra de arriba, junto al logo; en el móvil, en la cabecera
 * de la primera pestaña (Hoy y Resumen). Si en Web hay fechas de hoy o
 * retrasadas sin hacer, se avisa con su número desde Redes.
 */
export function SelectorZona({ className = '' }: { className?: string }) {
  const zona = useZona();
  const cambiar = useCambiarZona();
  const { datos } = useDatos();
  const hoy = hoyISO();
  const activos = useMemo(() => new Set(datos.clientesWeb.filter((c) => c.activo).map((c) => c.id)), [datos.clientesWeb]);
  const pendientesWeb = useMemo(
    () => datos.fechasWeb.filter((f) => !f.hecho && f.fecha <= hoy && activos.has(f.clienteId)).length,
    [datos.fechasWeb, hoy, activos],
  );
  const opcion = (z: Zona, texto: string, aviso = 0) => (
    <button
      type="button"
      role="radio"
      aria-checked={zona === z}
      className={zona === z ? 'activo' : ''}
      onClick={() => zona !== z && cambiar(z)}
    >
      {texto}
      {aviso > 0 && zona !== z && (
        <span className="zona-aviso" aria-label={`${aviso} ${aviso === 1 ? 'fecha' : 'fechas'} de hoy o retrasadas`}>
          {aviso}
        </span>
      )}
    </button>
  );
  return (
    <div className={`segmentado selector-zona ${className}`} role="radiogroup" aria-label="Parte de la app">
      {opcion('redes', 'Redes')}
      {opcion('web', 'Web', pendientesWeb)}
    </div>
  );
}
