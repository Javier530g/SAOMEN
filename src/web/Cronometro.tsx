import { useEffect, useState } from 'react';
import { useDatos } from '../estado/DatosProvider';
import { Icono } from '../componentes/Icono';
import { useConfirmar } from '../componentes/Modal';
import { formatoCrono } from '../logica/web';
import { useWeb } from './EstadoWeb';

/**
 * Banda arriba de la pantalla mientras el cronómetro cuenta (en cualquier
 * parte de la app). «Parar» abre «Apuntar tiempo» con lo contado; el
 * cronómetro sigue hasta que se apunta, así que cerrar esa ventana no pierde nada.
 */
export function BandaCronometro() {
  const { crono, pararCrono, descartarCrono } = useWeb();
  const { datos } = useDatos();
  const confirmar = useConfirmar();
  const [ahora, setAhora] = useState(() => Date.now());

  useEffect(() => {
    if (!crono) return;
    setAhora(Date.now());
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [crono]);

  if (!crono) return null;
  const cliente = datos.clientesWeb.find((c) => c.id === crono.clienteId);
  const proyecto = datos.proyectos.find((p) => p.id === crono.proyectoId);
  const para = proyecto?.nombre ?? cliente?.nombre;

  async function descartar() {
    const ok = await confirmar({
      titulo: '¿Descartar el cronómetro?',
      mensaje: `Se pierde lo contado (${formatoCrono(Date.now() - (crono?.inicio ?? Date.now()))}) sin apuntarlo.`,
      aceptar: 'Descartar',
      peligro: true,
    });
    if (ok) descartarCrono();
  }

  return (
    <div className="banda-crono" role="timer" aria-live="off" style={{ '--color-cliente': cliente?.color ?? 'var(--marca)' } as React.CSSProperties}>
      <span className="banda-crono-icono">
        <Icono nombre="cronometro" tam={18} />
      </span>
      <span className="banda-crono-tiempo">{formatoCrono(ahora - crono.inicio)}</span>
      <span className="banda-crono-para">{para ?? 'Cronómetro en marcha'}</span>
      <button className="boton boton-pequeno boton-primario" onClick={pararCrono}>
        <Icono nombre="parar" tam={16} /> Parar
      </button>
      <button className="boton-icono banda-crono-x" onClick={descartar} aria-label="Descartar el cronómetro" title="Descartar">
        <Icono nombre="cerrar" tam={18} />
      </button>
    </div>
  );
}
