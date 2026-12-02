import type { Cliente, Evento, FechaISO, Id, Pieza } from '../modelo/tipos';
import { fechaLarga, hoyISO } from '../logica/fechas';
import { ordenarPiezas } from '../logica/piezas';
import type { DiaSenalado } from '../logica/fechasSenaladas';
import { ChipEvento, FilaAgenda } from './CalendarioMes';

/** Vista de lista: todo el mes agrupado por día (como una agenda). */
export function ListaMes({
  piezas,
  eventos,
  clientes,
  senaladas,
  mostrarCliente,
  onAbrirPieza,
  onAbrirEvento,
}: {
  piezas: Pieza[];
  eventos: Evento[];
  clientes: Map<Id, Cliente>;
  senaladas: Map<FechaISO, DiaSenalado[]>;
  mostrarCliente: boolean;
  onAbrirPieza: (id: Id) => void;
  onAbrirEvento: (id: Id) => void;
}) {
  const hoy = hoyISO();
  const dias = new Set<FechaISO>();
  piezas.forEach((p) => p.fecha && dias.add(p.fecha));
  eventos.forEach((e) => dias.add(e.fecha));
  const ordenados = [...dias].sort();
  const props = { clientes, mostrarCliente, onAbrirPieza, onAbrirEvento };

  if (ordenados.length === 0) return <p className="tenue centrado">No hay nada que coincida.</p>;
  return (
    <div className="lista-mes">
      {ordenados.map((f) => (
        <section key={f} className={`lista-dia ${f === hoy ? 'lista-hoy' : ''} ${f < hoy ? 'lista-pasado' : ''}`}>
          <h3>
            {fechaLarga(f)}
            {senaladas.get(f)?.map((s) => (
              <span key={s.nombre} className={`cal-senalada senalada-${s.tipo}`}>
                {s.nombre}
              </span>
            ))}
          </h3>
          <div className="agenda-lista">
            {eventos
              .filter((e) => e.fecha === f)
              .map((e) => (
                <ChipEvento key={e.id} evento={e} {...props} />
              ))}
            {ordenarPiezas(piezas.filter((p) => p.fecha === f)).map((p) => (
              <FilaAgenda key={p.id} pieza={p} {...props} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
