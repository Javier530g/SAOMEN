import { useMemo, useState } from 'react';
import type { Evento, FechaISO, Id, Mes, Pieza } from '../modelo/tipos';
import { useClientesPorId, useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { senaladasDelMes } from '../logica/fechasSenaladas';
import { mesDeFecha } from '../logica/fechas';
import { conFecha, ordenarPiezas, textoMovida } from '../logica/piezas';
import { useAviso } from './Avisos';
import { CalendarioMes, FilaAgenda } from './CalendarioMes';
import { ListaMes } from './ListaMes';
import { Anadir } from './AltaRapida';

/**
 * Calendario (o lista) del mes con todo lo necesario: mover piezas,
 * añadir en un día y la bandeja de piezas "sin fecha".
 *
 * Cada pieza es del mes de su fecha: si se mueve a un día «de fuera» (los de
 * los meses vecinos, en gris), pasa a ese mes. Por eso esos días muestran lo
 * que tienen de los meses vecinos (`vecinos`) y al cambiar de mes se avisa.
 */
export function VistaCalendario({
  mes,
  piezas,
  eventos,
  vecinos,
  vista = 'calendario',
  clienteFijo,
}: {
  mes: Mes;
  piezas: Pieza[];
  eventos: Evento[];
  /** Lo de los meses vecinos con fecha en los días «de fuera» de la cuadrícula. */
  vecinos?: { piezas: Pieza[]; eventos: Evento[] };
  vista?: 'calendario' | 'lista';
  clienteFijo?: Id;
}) {
  const { datos, acciones } = useDatos();
  const { abrirPieza, abrirEvento, setMes } = useTrabajo();
  const aviso = useAviso();
  const clientes = useClientesPorId();
  const [anadirEn, setAnadirEn] = useState<FechaISO | null>(null);
  const senaladas = useMemo(() => senaladasDelMes(mes, datos.ajustes), [mes, datos.ajustes]);

  const conFechaEnMes = piezas.filter((p) => p.fecha);
  const sinFecha = ordenarPiezas(piezas.filter((p) => !p.fecha));
  const enCuadricula = useMemo(
    () => ({
      piezas: [...piezas.filter((p) => p.fecha), ...(vecinos?.piezas ?? [])],
      eventos: [...eventos, ...(vecinos?.eventos ?? [])],
    }),
    [piezas, eventos, vecinos],
  );
  const comunes = {
    clientes,
    senaladas,
    mostrarCliente: !clienteFijo,
    onAbrirPieza: (id: Id) => abrirPieza(id),
    onAbrirEvento: (id: Id) => abrirEvento({ id }),
  };

  return (
    <>
      {vista === 'calendario' ? (
        <CalendarioMes
          mes={mes}
          piezas={enCuadricula.piezas}
          eventos={enCuadricula.eventos}
          {...comunes}
          onMoverPieza={(id, fecha) => {
            const p = datos.piezas.find((x) => x.id === id);
            if (!p || p.fecha === fecha) return;
            acciones.guardarPieza(conFecha(p, fecha));
            if (mesDeFecha(fecha) !== p.mes) aviso(textoMovida(p.mes, fecha), 'ok', () => acciones.guardarPieza(p));
          }}
          onMoverEvento={(id, fecha) => {
            const e = datos.eventos.find((x) => x.id === id);
            if (!e || e.fecha === fecha) return;
            acciones.guardarEvento({ ...e, fecha });
            const antes = mesDeFecha(e.fecha);
            if (mesDeFecha(fecha) !== antes) aviso(textoMovida(antes, fecha), 'ok', () => acciones.guardarEvento(e));
          }}
          onIrAMes={setMes}
          onAnadir={setAnadirEn}
        />
      ) : (
        <ListaMes piezas={conFechaEnMes} eventos={eventos} {...comunes} />
      )}

      {sinFecha.length > 0 && (
        <section className="sin-fecha">
          <h2>
            Sin fecha <span className="tenue">({sinFecha.length})</span>
          </h2>
          <div className="agenda-lista">
            {sinFecha.map((p) => (
              <div
                key={p.id}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/plain', `pieza:${p.id}`)}
              >
                <FilaAgenda pieza={p} {...comunes} />
              </div>
            ))}
          </div>
        </section>
      )}

      {anadirEn && <Anadir fecha={anadirEn} clienteFijo={clienteFijo} onCerrar={() => setAnadirEn(null)} />}
    </>
  );
}
