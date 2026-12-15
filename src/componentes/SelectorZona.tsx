import { useMemo } from 'react';
import { useDatos } from '../estado/DatosProvider';
import { useCambiarZona, useZona, type Zona } from '../estado/Zona';
import { hoyISO, mesDeFecha } from '../logica/fechas';
import { estaCobrado, todosLosPlazos } from '../logica/cobros';
import { useCobros } from '../cobros/EstadoCobros';

/**
 * «Redes | Web | Cobros»: para pasar de una parte de la app a otra. En
 * pantallas anchas va en la barra de arriba, junto al logo; en el móvil, en la
 * cabecera de la primera pestaña. Desde las otras partes se avisa con un
 * número si en Web hay fechas de hoy o retrasadas sin hacer, y si en Cobros
 * hay plazos con retraso o cuotas por revisar.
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
  const c = useCobros();
  const avisosCobros = useMemo(
    () => todosLosPlazos(c.vivos, mesDeFecha(hoy)).filter((i) => i.plazo.fecha < hoy && !estaCobrado(i.plazo)).length + c.porRevisar.length,
    [c, hoy],
  );
  const opcion = (z: Zona, texto: string, aviso = 0, que = '') => (
    <button
      type="button"
      role="radio"
      aria-checked={zona === z}
      className={zona === z ? 'activo' : ''}
      onClick={() => zona !== z && cambiar(z)}
    >
      {texto}
      {aviso > 0 && zona !== z && (
        <span className="zona-aviso" aria-label={`${aviso} ${que}`}>
          {aviso}
        </span>
      )}
    </button>
  );
  return (
    <div className={`segmentado selector-zona ${className}`} role="radiogroup" aria-label="Parte de la app">
      {opcion('redes', 'Redes')}
      {opcion('web', 'Web', pendientesWeb, pendientesWeb === 1 ? 'fecha de hoy o retrasada' : 'fechas de hoy o retrasadas')}
      {opcion('cobros', 'Cobros', avisosCobros, avisosCobros === 1 ? 'cobro con retraso o por revisar' : 'cobros con retraso o por revisar')}
    </div>
  );
}
