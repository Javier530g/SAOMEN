import { useMemo, useState } from 'react';
import type { Evento, FechaISO, Id, Mes, Pieza } from '../modelo/tipos';
import { useClientesPorId, useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { senaladasDelMes } from '../logica/fechasSenaladas';
import { conFecha, ordenarPiezas } from '../logica/piezas';
import { CalendarioMes, FilaAgenda } from './CalendarioMes';
import { ListaMes } from './ListaMes';
import { AltaRapida } from './AltaRapida';

/**
 * Calendario (o lista) del mes con todo lo necesario: mover piezas,
 * añadir en un día y la bandeja de piezas "sin fecha".
 */
export function VistaCalendario({
  mes,
  piezas,
  eventos,
  vista = 'calendario',
  clienteFijo,
}: {
  mes: Mes;
  piezas: Pieza[];
  eventos: Evento[];
  vista?: 'calendario' | 'lista';
  clienteFijo?: Id;
}) {
  const { datos, acciones } = useDatos();
  const { abrirPieza, abrirEvento } = useTrabajo();
  const clientes = useClientesPorId();
  const [anadirEn, setAnadirEn] = useState<FechaISO | null>(null);
  const senaladas = useMemo(() => senaladasDelMes(mes, datos.ajustes), [mes, datos.ajustes]);

  const conFechaEnMes = piezas.filter((p) => p.fecha);
  const sinFecha = ordenarPiezas(piezas.filter((p) => !p.fecha));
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
          piezas={conFechaEnMes}
          eventos={eventos}
          {...comunes}
          onMoverPieza={(id, fecha) => {
            const p = datos.piezas.find((x) => x.id === id);
            if (p && p.fecha !== fecha) acciones.guardarPieza(conFecha(p, fecha));
          }}
          onMoverEvento={(id, fecha) => {
            const e = datos.eventos.find((x) => x.id === id);
            if (e && e.fecha !== fecha) acciones.guardarEvento({ ...e, fecha });
          }}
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
          <p className="tenue pequeno">Ábrelas para asignarles un día{vista === 'calendario' ? ' o arrástralas al calendario' : ''}.</p>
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

      <AltaRapida fecha={anadirEn} clienteFijo={clienteFijo} onCerrar={() => setAnadirEn(null)} />
    </>
  );
}
