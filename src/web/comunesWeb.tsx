import { useMemo, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import type { ClienteWeb, EstadoProyecto, FechaWeb, Id, MiembroEquipo, PackHoras, ProyectoWeb, RegistroTiempo } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { CON_ATRAS } from '../estado/Navegacion';
import { Icono } from '../componentes/Icono';
import { Inicial } from '../componentes/Equipo';
import { useRecienActivado } from '../componentes/animaciones';
import { DIAS_SEMANA_CORTOS, MESES, diaSemana, hoyISO, partesFecha } from '../logica/fechas';
import { cuantoFalta, entregaDe, estadoPack, formatoMinutos, minutosDeHoras, proximaFecha, suma, type EstadoPack } from '../logica/web';
import { AnilloHoras, IconoProyecto, PasosProyecto } from './visual';
import { ETIQUETA_ESTADO_PROYECTO, ETIQUETA_TIPO_FECHA, ETIQUETA_TIPO_PROYECTO, ICONO_FECHA } from './catalogoWeb';

/** Piezas que se repiten en las pantallas de la parte web. */

export function useClientesWebPorId() {
  const { datos } = useDatos();
  return useMemo(() => new Map(datos.clientesWeb.map((c) => [c.id, c])), [datos.clientesWeb]);
}

export function useProyectosPorId() {
  const { datos } = useDatos();
  return useMemo(() => new Map(datos.proyectos.map((p) => [p.id, p])), [datos.proyectos]);
}

export function useMiembrosPorId() {
  const { datos } = useDatos();
  return useMemo(() => new Map(datos.ajustes.equipo.map((m) => [m.id, m])), [datos.ajustes.equipo]);
}

export const colorDe = (c?: ClienteWeb) => ({ '--color-cliente': c?.color ?? 'var(--texto-3)' }) as CSSProperties;

/** «Revisión del diseño» o, sin título, «Entrega · Web de Mabel». */
export function tituloFecha(f: FechaWeb, proyecto?: ProyectoWeb) {
  return f.titulo.trim() || [ETIQUETA_TIPO_FECHA[f.tipo], proyecto?.nombre].filter(Boolean).join(' · ');
}

/** «Lun 7» */
export function diaCorto(f: string) {
  return `${DIAS_SEMANA_CORTOS[diaSemana(f)]} ${partesFecha(f)[2]}`;
}

/** «Lun 7 dic» */
export function diaConMes(f: string) {
  const [, m, d] = partesFecha(f);
  return `${DIAS_SEMANA_CORTOS[diaSemana(f)]} ${d} ${MESES[m - 1].slice(0, 3)}`;
}

export function EnlaceClienteWeb({ cliente }: { cliente: ClienteWeb }) {
  return (
    <Link to={`/web/clientes/${cliente.id}`} state={CON_ATRAS} className="enlace-cliente" style={colorDe(cliente)}>
      <span className="punto-cliente" />
      {cliente.nombre}
    </Link>
  );
}

export function EtiquetaProyecto({ estado }: { estado: EstadoProyecto }) {
  return <span className={`etiqueta-proyecto proyecto-${estado}`}>{ETIQUETA_ESTADO_PROYECTO[estado]}</span>;
}

/** Fecha en una pastilla: icono, qué es y cuánto falta (en rojo si ya pasó). */
export function ChipFecha({ fecha, hoy, proyecto }: { fecha: FechaWeb; hoy: string; proyecto?: ProyectoWeb }) {
  const retrasada = !fecha.hecho && fecha.fecha < hoy;
  return (
    <span className={`chip-fecha ${retrasada ? 'retrasada' : ''} ${fecha.fecha === hoy ? 'es-hoy' : ''}`} title={diaConMes(fecha.fecha)}>
      <Icono nombre={ICONO_FECHA[fecha.tipo]} tam={14} />
      <span className="chip-fecha-texto">{tituloFecha(fecha, proyecto)}</span>
      <b>
        {cuantoFalta(fecha.fecha, hoy).toLowerCase()}
        {fecha.fecha === hoy && fecha.hora ? ` · ${fecha.hora}` : ''}
      </b>
    </span>
  );
}

/**
 * Tarjeta de un proyecto: el icono de su tipo en el color del cliente, el
 * anillo de horas, por qué paso va y lo próximo que tiene. Con `arrastrable`,
 * se puede llevar a otra columna del tablero (escritorio).
 */
export function TarjetaProyecto({
  proyecto,
  cliente,
  fechas,
  tiempos,
  mostrarCliente = true,
  arrastrable = false,
  onAbrir,
}: {
  proyecto: ProyectoWeb;
  cliente?: ClienteWeb;
  fechas: FechaWeb[];
  tiempos: RegistroTiempo[];
  mostrarCliente?: boolean;
  arrastrable?: boolean;
  onAbrir: () => void;
}) {
  const hoy = hoyISO();
  const usados = suma(tiempos.filter((t) => t.proyectoId === proyecto.id));
  const total = proyecto.horasPrevistas === null ? null : minutosDeHoras(proyecto.horasPrevistas);
  const proxima = proximaFecha(proyecto.id, fechas);
  const entrega = entregaDe(proyecto.id, fechas);
  const abierto = proyecto.estado !== 'entregado';
  const verEntrega = !!entrega && entrega.id !== proxima?.id && !entrega.hecho;
  return (
    <article
      className={`tarjeta tarjeta-proyecto proyecto-${proyecto.estado}`}
      style={colorDe(cliente)}
      onClick={onAbrir}
      draggable={arrastrable || undefined}
      onDragStart={
        arrastrable
          ? (e) => {
              e.dataTransfer.setData(TIPO_ARRASTRE_PROYECTO, proyecto.id);
              e.dataTransfer.effectAllowed = 'move';
            }
          : undefined
      }
    >
      <div className="tarjeta-proyecto-cabecera">
        <IconoProyecto tipo={proyecto.tipo} tam={42} />
        <div className="tarjeta-proyecto-nombre">
          <h3>{proyecto.nombre}</h3>
          <span className="tenue">
            {[mostrarCliente ? cliente?.nombre : null, ETIQUETA_TIPO_PROYECTO[proyecto.tipo]].filter(Boolean).join(' · ')}
          </span>
        </div>
        <AnilloHoras usados={usados} total={total} tam={46} />
      </div>
      <div className="tarjeta-proyecto-estado">
        <PasosProyecto estado={proyecto.estado} />
        <span className="tarjeta-proyecto-estado-texto">{ETIQUETA_ESTADO_PROYECTO[proyecto.estado]}</span>
        <span className={`tarjeta-proyecto-horas ${total !== null && usados > total ? 'pasada' : ''}`}>
          {total === null ? formatoMinutos(usados) : `${formatoMinutos(usados)} de ${formatoMinutos(total)}`}
        </span>
      </div>
      {abierto && (proxima || verEntrega) && (
        <div className="tarjeta-proyecto-fechas">
          {proxima && <ChipFecha fecha={proxima} hoy={hoy} />}
          {verEntrega && <ChipFecha fecha={entrega} hoy={hoy} />}
        </div>
      )}
    </article>
  );
}

/** Lo que lleva la tarjeta de un proyecto al arrastrarla (tablero de proyectos). */
export const TIPO_ARRASTRE_PROYECTO = 'application/x-saomen-proyecto';

/**
 * Fechas en una línea de tiempo: el punto de cada una se toca para marcarla
 * hecha y el resto abre su ficha. Las retrasadas, en rojo; la de hoy, resaltada.
 */
export function LineaFechas({
  fechas,
  clientes,
  proyectos,
  mostrarCliente = true,
  mostrarProyecto = true,
  onMarcar,
  onAbrir,
}: {
  fechas: FechaWeb[];
  clientes: Map<Id, ClienteWeb>;
  proyectos: Map<Id, ProyectoWeb>;
  mostrarCliente?: boolean;
  mostrarProyecto?: boolean;
  onMarcar: (f: FechaWeb) => void;
  onAbrir: (f: FechaWeb) => void;
}) {
  const hoy = hoyISO();
  return (
    <ol className="linea-fechas">
      {fechas.map((f) => (
        <ItemLinea
          key={f.id}
          fecha={f}
          hoy={hoy}
          cliente={clientes.get(f.clienteId)}
          proyecto={f.proyectoId ? proyectos.get(f.proyectoId) : undefined}
          mostrarCliente={mostrarCliente}
          mostrarProyecto={mostrarProyecto}
          onMarcar={() => onMarcar(f)}
          onAbrir={() => onAbrir(f)}
        />
      ))}
    </ol>
  );
}

function ItemLinea({
  fecha: f,
  hoy,
  cliente,
  proyecto,
  mostrarCliente,
  mostrarProyecto,
  onMarcar,
  onAbrir,
}: {
  fecha: FechaWeb;
  hoy: string;
  cliente?: ClienteWeb;
  proyecto?: ProyectoWeb;
  mostrarCliente: boolean;
  mostrarProyecto: boolean;
  onMarcar: () => void;
  onAbrir: () => void;
}) {
  const recien = useRecienActivado(f.hecho);
  const titulo = tituloFecha(f, proyecto);
  const retrasada = !f.hecho && f.fecha < hoy;
  const meta = [mostrarCliente ? cliente?.nombre : null, mostrarProyecto && f.titulo.trim() ? proyecto?.nombre : null, ETIQUETA_TIPO_FECHA[f.tipo]]
    .filter(Boolean)
    .join(' · ');
  const marcar = f.hecho ? 'Marcar pendiente' : 'Marcar como hecha';
  return (
    <li
      className={`linea-fecha ${f.hecho ? 'hecha' : ''} ${retrasada ? 'retrasada' : ''} ${f.fecha === hoy ? 'es-hoy' : ''} ${recien ? 'linea-celebra' : ''}`}
      style={colorDe(cliente)}
    >
      <button className="linea-fecha-punto" onClick={onMarcar} aria-label={`${marcar}: ${titulo}`} title={marcar}>
        <Icono nombre="check" tam={14} />
      </button>
      <button className="linea-fecha-cuerpo" onClick={onAbrir}>
        <span className="linea-fecha-cuando">
          <b>{cuantoFalta(f.fecha, hoy)}</b> · {diaConMes(f.fecha)}
          {f.hora && ` · ${f.hora}`}
        </span>
        <span className="linea-fecha-titulo">
          <Icono nombre={ICONO_FECHA[f.tipo]} tam={16} />
          <span>{titulo}</span>
        </span>
        {meta && <span className="linea-fecha-meta">{meta}</span>}
      </button>
    </li>
  );
}

/** Lo que queda de un pack, en corto: «9 h 15 min» y debajo «de 10 h». */
export function TextoBateria({ estado }: { estado: EstadoPack }) {
  if (estado.nivel === 'agotado')
    return (
      <span className="texto-bateria">
        <b>Agotado</b>
        <span>{estado.quedan < 0 ? `+${formatoMinutos(-estado.quedan)}` : `de ${formatoMinutos(estado.total)}`}</span>
      </span>
    );
  return (
    <span className="texto-bateria">
      <b>{formatoMinutos(estado.quedan)}</b>
      <span>{estado.nivel === 'caducado' ? 'caducado' : `quedan de ${formatoMinutos(estado.total)}`}</span>
    </span>
  );
}

/** Fila de una fecha con el círculo para marcarla hecha (como en Hoy). */
export function FilaFecha({
  fecha,
  cliente,
  proyecto,
  miembro,
  dia,
  mostrarCliente = true,
  onMarcar,
  onAbrir,
}: {
  fecha: FechaWeb;
  cliente?: ClienteWeb;
  proyecto?: ProyectoWeb;
  miembro?: MiembroEquipo;
  /** Día a mostrar delante («Lun 7»); null si ya lo dice la sección. */
  dia: string | null;
  mostrarCliente?: boolean;
  onMarcar: () => void;
  onAbrir: () => void;
}) {
  const recien = useRecienActivado(fecha.hecho);
  const titulo = tituloFecha(fecha, proyecto);
  const meta = [
    fecha.hora,
    mostrarCliente ? cliente?.nombre : null,
    fecha.titulo.trim() && proyecto ? proyecto.nombre : null,
    ETIQUETA_TIPO_FECHA[fecha.tipo],
  ]
    .filter(Boolean)
    .join(' · ');
  const marcar = fecha.hecho ? 'Marcar pendiente' : 'Marcar como hecha';
  return (
    <div className={`pendiente ${fecha.hecho ? 'pendiente-hecho' : ''} ${recien ? 'pendiente-celebra' : ''}`} style={colorDe(cliente)}>
      <button className="pendiente-check" onClick={onMarcar} aria-label={`${marcar}: ${titulo}`} title={marcar}>
        <span className="pendiente-circulo">
          <Icono nombre="check" tam={15} />
        </span>
      </button>
      <button className="pendiente-cuerpo" onClick={onAbrir}>
        {dia && <span className="pendiente-dia">{dia}</span>}
        <span className="pendiente-icono">
          <Icono nombre={ICONO_FECHA[fecha.tipo]} tam={18} />
        </span>
        <span className="pendiente-texto">
          <span className="pendiente-titulo">{titulo}</span>
          <span className="pendiente-meta">
            {dia && (
              <span className="pendiente-dia-movil">
                {dia}
                {meta && ' · '}
              </span>
            )}
            {meta}
          </span>
        </span>
        {miembro && <Inicial miembro={miembro} />}
      </button>
    </div>
  );
}

/** Un rato de trabajo apuntado: qué, para quién y cuánto. */
export function FilaTiempo({
  registro,
  cliente,
  proyecto,
  pack,
  miembro,
  mostrarCliente = true,
  mostrarFecha = true,
  onAbrir,
}: {
  registro: RegistroTiempo;
  cliente?: ClienteWeb;
  proyecto?: ProyectoWeb;
  pack?: PackHoras;
  miembro?: MiembroEquipo;
  mostrarCliente?: boolean;
  mostrarFecha?: boolean;
  onAbrir: () => void;
}) {
  const meta = [
    mostrarFecha ? diaConMes(registro.fecha) : null,
    mostrarCliente ? cliente?.nombre : null,
    proyecto?.nombre,
    pack ? (/^pack/i.test(pack.nombre) ? pack.nombre : `Pack: ${pack.nombre}`) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <button className="fila-tiempo" style={colorDe(cliente)} onClick={onAbrir}>
      <span className="fila-tiempo-texto">
        <span className={`fila-tiempo-titulo ${registro.descripcion.trim() ? '' : 'tenue'}`}>
          {registro.descripcion.trim() || 'Sin descripción'}
        </span>
        {meta && <span className="fila-tiempo-meta">{meta}</span>}
      </span>
      {miembro && <Inicial miembro={miembro} />}
      <span className="fila-tiempo-minutos">{formatoMinutos(registro.minutos)}</span>
    </button>
  );
}

/** Estado de cada pack con su cliente (para no repetir el cálculo en cada fila). */
export function useEstadosPacks(): Map<Id, EstadoPack> {
  const { datos } = useDatos();
  const hoy = hoyISO();
  return useMemo(() => new Map(datos.packs.map((p) => [p.id, estadoPack(p, datos.tiempos, hoy)])), [datos.packs, datos.tiempos, hoy]);
}
