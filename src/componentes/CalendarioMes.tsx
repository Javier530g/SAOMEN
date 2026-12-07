import { useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Cliente, Evento, FechaISO, Id, Mes, Pieza } from '../modelo/tipos';
import { ETIQUETA_TIPO, ETIQUETA_TIPO_EVENTO, etiquetaEstado } from '../modelo/catalogo';
import { cuadriculaMes, DIAS_SEMANA_CORTOS, fechaLarga, hoyISO, mesDeFecha, partesFecha, sumarMeses } from '../logica/fechas';
import type { DiaSenalado } from '../logica/fechasSenaladas';
import { estaRetrasada, ordenarPiezas, tituloVisible } from '../logica/piezas';
import { colorTextoSobre } from '../logica/util';
import { Icono, ICONO_ESTADO, ICONO_EVENTO, ICONO_TIPO } from './Icono';
import { useEsMovil } from './useMedia';
import { useDeslizarAlCambiar } from './animaciones';

interface Props {
  mes: Mes;
  piezas: Pieza[];
  eventos: Evento[];
  clientes: Map<Id, Cliente>;
  senaladas: Map<FechaISO, DiaSenalado[]>;
  /** Si es false (calendario de un cliente) no se repite el nombre del cliente. */
  mostrarCliente: boolean;
  onAbrirPieza: (id: Id) => void;
  onAbrirEvento: (id: Id) => void;
  onMoverPieza: (id: Id, fecha: FechaISO) => void;
  onMoverEvento: (id: Id, fecha: FechaISO) => void;
  onAnadir: (fecha: FechaISO) => void;
  /** En el móvil, tocar un día de otro mes lleva a ese mes. */
  onIrAMes?: (mes: Mes) => void;
}

type ItemDia = { clase: 'pieza'; pieza: Pieza } | { clase: 'evento'; evento: Evento };

function agrupar(piezas: Pieza[], eventos: Evento[]) {
  const porDia = new Map<FechaISO, ItemDia[]>();
  const meter = (f: FechaISO, it: ItemDia) => porDia.set(f, [...(porDia.get(f) ?? []), it]);
  for (const e of eventos.slice().sort((a, b) => (a.hora ?? '99').localeCompare(b.hora ?? '99'))) {
    meter(e.fecha, { clase: 'evento', evento: e });
  }
  for (const p of ordenarPiezas(piezas)) if (p.fecha) meter(p.fecha, { clase: 'pieza', pieza: p });
  return porDia;
}

/**
 * Calendario mensual estilo Google Calendar.
 * - Tablet/escritorio: cuadrícula con las piezas como etiquetas de color;
 *   se pueden arrastrar a otro día.
 * - Móvil: cuadrícula compacta con puntos + lista del día elegido.
 */
export function CalendarioMes(props: Props) {
  const esMovil = useEsMovil();
  const porDia = useMemo(() => agrupar(props.piezas, props.eventos), [props.piezas, props.eventos]);
  return esMovil ? <CalendarioMovil {...props} porDia={porDia} /> : <CalendarioGrande {...props} porDia={porDia} />;
}

// ---------- Escritorio ----------

function CalendarioGrande(p: Props & { porDia: Map<FechaISO, ItemDia[]> }) {
  const hoy = hoyISO();
  const [sobre, setSobre] = useState<FechaISO | null>(null);
  const dias = cuadriculaMes(p.mes);
  const rejilla = useRef<HTMLDivElement>(null);
  useDeslizarAlCambiar(rejilla, p.mes);

  function soltar(e: React.DragEvent, fecha: FechaISO) {
    e.preventDefault();
    setSobre(null);
    const [clase, id] = e.dataTransfer.getData('text/plain').split(':');
    if (clase === 'pieza') p.onMoverPieza(id, fecha);
    if (clase === 'evento') p.onMoverEvento(id, fecha);
  }

  return (
    <div ref={rejilla} className="cal" role="grid" aria-label="Calendario del mes">
      {DIAS_SEMANA_CORTOS.map((d) => (
        <div key={d} className="cal-cabecera" role="columnheader">
          {d}
        </div>
      ))}
      {dias.map((f) => {
        const fuera = mesDeFecha(f) !== p.mes;
        const items = p.porDia.get(f) ?? [];
        const senal = p.senaladas.get(f);
        return (
          <div
            key={f}
            role="gridcell"
            className={`cal-dia ${fuera ? 'cal-fuera' : ''} ${f === hoy ? 'cal-hoy' : ''} ${sobre === f ? 'cal-sobre' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setSobre(f);
            }}
            onDragLeave={() => setSobre((s) => (s === f ? null : s))}
            onDrop={(e) => soltar(e, f)}
            onDoubleClick={() => p.onAnadir(f)}
          >
            <div className="cal-dia-cabecera">
              <span className="cal-num">{partesFecha(f)[2]}</span>
              <button className="cal-anadir" onClick={() => p.onAnadir(f)} aria-label={`Añadir el ${fechaLarga(f)}`}>
                <Icono nombre="mas" tam={16} />
              </button>
            </div>
            {senal?.map((s) => (
              <div key={s.nombre} className={`cal-senalada senalada-${s.tipo}`} title={s.nombre}>
                {s.nombre}
              </div>
            ))}
            {items.map((it) =>
              it.clase === 'pieza' ? (
                <ChipPieza key={it.pieza.id} pieza={it.pieza} {...p} mostrarCliente={false} arrastrable />
              ) : (
                <ChipEvento key={it.evento.id} evento={it.evento} {...p} mostrarCliente={false} arrastrable />
              ),
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ChipPieza({
  pieza,
  clientes,
  mostrarCliente,
  onAbrirPieza,
  arrastrable,
}: Pick<Props, 'clientes' | 'mostrarCliente' | 'onAbrirPieza'> & { pieza: Pieza; arrastrable?: boolean }) {
  const c = clientes.get(pieza.clienteId);
  const color = c?.color ?? '#888';
  const retrasada = estaRetrasada(pieza);
  const estilo = { '--color-cliente': color, '--texto-chip': colorTextoSobre(color) } as CSSProperties;
  // El tooltip siempre incluye el cliente, aunque la etiqueta solo muestre el color.
  const titulo = `${c ? `${c.nombreComercial} · ` : ''}${ETIQUETA_TIPO[pieza.tipo]} · ${tituloVisible(pieza)} · ${etiquetaEstado(pieza.estado, pieza.tipo)}`;
  return (
    <button
      className={`chip chip-${pieza.estado} ${retrasada ? 'chip-retrasada' : ''}`}
      style={estilo}
      title={titulo}
      draggable={arrastrable}
      onDragStart={(e) => e.dataTransfer.setData('text/plain', `pieza:${pieza.id}`)}
      onClick={(e) => {
        e.stopPropagation();
        onAbrirPieza(pieza.id);
      }}
    >
      <Icono nombre={ICONO_TIPO[pieza.tipo]} tam={14} />
      <span className="chip-texto">
        {pieza.hora && <span className="chip-hora">{pieza.hora}</span>}
        {mostrarCliente && c && <span className="chip-cliente">{c.nombreComercial}</span>}
        <span className={pieza.titulo.trim() ? '' : 'chip-sin-titulo'}>{tituloVisible(pieza)}</span>
      </span>
      <span className={`chip-estado estado-icono-${pieza.estado}`} aria-label={etiquetaEstado(pieza.estado, pieza.tipo)}>
        <Icono nombre={ICONO_ESTADO[pieza.estado]} tam={11} />
      </span>
    </button>
  );
}

export function ChipEvento({
  evento,
  clientes,
  mostrarCliente,
  onAbrirEvento,
  arrastrable,
}: Pick<Props, 'clientes' | 'mostrarCliente' | 'onAbrirEvento'> & { evento: Evento; arrastrable?: boolean }) {
  const c = evento.clienteId ? clientes.get(evento.clienteId) : undefined;
  return (
    <button
      className={`chip chip-evento ${evento.hecho ? 'chip-hecho' : ''}`}
      style={{ '--color-cliente': c?.color ?? 'var(--texto-2)' } as CSSProperties}
      title={`${ETIQUETA_TIPO_EVENTO[evento.tipo]} · ${evento.titulo}${c ? ` · ${c.nombreComercial}` : ''}`}
      draggable={arrastrable}
      onDragStart={(e) => e.dataTransfer.setData('text/plain', `evento:${evento.id}`)}
      onClick={(e) => {
        e.stopPropagation();
        onAbrirEvento(evento.id);
      }}
    >
      <Icono nombre={ICONO_EVENTO[evento.tipo]} tam={14} />
      <span className="chip-texto">
        {evento.hora && <span className="chip-hora">{evento.hora}</span>}
        {mostrarCliente && c && <span className="chip-cliente">{c.nombreComercial}</span>}
        {evento.titulo}
      </span>
      {evento.hecho && <Icono nombre="check" tam={13} />}
    </button>
  );
}

// ---------- Móvil ----------

function CalendarioMovil(p: Props & { porDia: Map<FechaISO, ItemDia[]> }) {
  const hoy = hoyISO();
  const [elegido, setElegido] = useState<FechaISO>(() => (mesDeFecha(hoy) === p.mes ? hoy : `${p.mes}-01`));
  const diaElegido = mesDeFecha(elegido) === p.mes ? elegido : mesDeFecha(hoy) === p.mes ? hoy : `${p.mes}-01`;
  // Deslizar a los lados sobre el calendario cambia de mes.
  const toque = useRef<{ x: number; y: number } | null>(null);
  const rejilla = useRef<HTMLDivElement>(null);
  useDeslizarAlCambiar(rejilla, p.mes);
  const alEmpezar = (e: React.TouchEvent) => {
    const t = e.touches[0];
    toque.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
  };
  const alTerminar = (e: React.TouchEvent) => {
    const ini = toque.current;
    toque.current = null;
    if (!ini || !p.onIrAMes) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - ini.x;
    const dy = t.clientY - ini.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) p.onIrAMes(sumarMeses(p.mes, dx < 0 ? 1 : -1));
  };
  const dias = cuadriculaMes(p.mes);
  const items = p.porDia.get(diaElegido) ?? [];
  const senal = p.senaladas.get(diaElegido);

  return (
    <div className="cal-movil">
      <div ref={rejilla} className="cal-mini" role="grid" onTouchStart={alEmpezar} onTouchEnd={alTerminar}>
        {DIAS_SEMANA_CORTOS.map((d) => (
          <div key={d} className="cal-cabecera">
            {d.charAt(0)}
          </div>
        ))}
        {dias.map((f) => {
          const fuera = mesDeFecha(f) !== p.mes;
          const its = p.porDia.get(f) ?? [];
          return (
            <button
              key={f}
              className={`cal-mini-dia ${fuera ? 'cal-fuera' : ''} ${f === hoy ? 'cal-hoy' : ''} ${f === diaElegido ? 'cal-elegido' : ''} ${p.senaladas.has(f) ? 'cal-con-senal' : ''}`}
              onClick={() => {
                setElegido(f);
                if (fuera) p.onIrAMes?.(mesDeFecha(f));
              }}
              disabled={fuera && !p.onIrAMes}
              aria-label={`${fechaLarga(f)}: ${its.length} elementos`}
            >
              <span className="cal-num">{partesFecha(f)[2]}</span>
              <span className="cal-puntos">
                {its.slice(0, 4).map((it, i) => (
                  <span
                    key={i}
                    className={`cal-punto ${it.clase === 'pieza' && it.pieza.estado === 'subido' ? 'cal-punto-hecho' : ''}`}
                    style={{
                      background:
                        it.clase === 'pieza'
                          ? p.clientes.get(it.pieza.clienteId)?.color
                          : (it.evento.clienteId && p.clientes.get(it.evento.clienteId)?.color) || 'var(--texto-2)',
                    }}
                  />
                ))}
                {its.length > 4 && <span className="cal-mas">+</span>}
              </span>
            </button>
          );
        })}
      </div>

      <section className="agenda-dia">
        <header className="agenda-dia-cabecera">
          <h2>{fechaLarga(diaElegido)}</h2>
          <button className="boton boton-suave boton-pequeno" onClick={() => p.onAnadir(diaElegido)}>
            <Icono nombre="mas" tam={16} /> Añadir
          </button>
        </header>
        {senal?.map((s) => (
          <div key={s.nombre} className={`cal-senalada senalada-${s.tipo}`}>
            {s.nombre}
          </div>
        ))}
        {items.length === 0 ? (
          <p className="tenue pequeno">Nada planificado este día.</p>
        ) : (
          <div className="agenda-lista">
            {items.map((it) =>
              it.clase === 'pieza' ? (
                <FilaAgenda key={it.pieza.id} pieza={it.pieza} {...p} />
              ) : (
                <ChipEvento key={it.evento.id} evento={it.evento} {...p} />
              ),
            )}
          </div>
        )}
      </section>
    </div>
  );
}

/** Fila grande y táctil de una pieza (agenda móvil y vista lista). */
export function FilaAgenda({
  pieza,
  clientes,
  mostrarCliente,
  onAbrirPieza,
}: Pick<Props, 'clientes' | 'mostrarCliente' | 'onAbrirPieza'> & { pieza: Pieza }) {
  const c = clientes.get(pieza.clienteId);
  return (
    <button
      className={`fila-agenda fila-${pieza.estado} ${estaRetrasada(pieza) ? 'fila-retrasada' : ''}`}
      style={{ '--color-cliente': c?.color ?? '#888' } as CSSProperties}
      onClick={() => onAbrirPieza(pieza.id)}
    >
      <span className="fila-agenda-icono">
        <Icono nombre={ICONO_TIPO[pieza.tipo]} tam={20} />
      </span>
      <span className="fila-agenda-texto">
        <span className="fila-agenda-titulo">{tituloVisible(pieza)}</span>
        <span className="fila-agenda-meta">
          {[pieza.hora, ETIQUETA_TIPO[pieza.tipo], mostrarCliente ? c?.nombreComercial : null].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className={`etiqueta-estado estado-${pieza.estado}`}>
        <Icono nombre={ICONO_ESTADO[pieza.estado]} tam={13} />
        {etiquetaEstado(pieza.estado, pieza.tipo)}
      </span>
    </button>
  );
}
