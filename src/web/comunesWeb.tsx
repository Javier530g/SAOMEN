import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { ClienteWeb, EstadoProyecto, FechaWeb, Id, MiembroEquipo, PackHoras, ProyectoWeb, RegistroTiempo } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { CON_ATRAS } from '../estado/Navegacion';
import { Icono } from '../componentes/Icono';
import { Inicial } from '../componentes/Equipo';
import { useRecienActivado } from '../componentes/animaciones';
import { DIAS_SEMANA_CORTOS, MESES, diaSemana, hoyISO, partesFecha } from '../logica/fechas';
import { entregaDe, estadoPack, formatoMinutos, minutosDeHoras, proximaFecha, suma, type EstadoPack } from '../logica/web';
import { ETIQUETA_ESTADO_PROYECTO, ETIQUETA_TIPO_FECHA, ETIQUETA_TIPO_PROYECTO, ICONO_FECHA, ICONO_PROYECTO } from './catalogoWeb';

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

/**
 * Horas usadas frente a las previstas (proyecto) o compradas (pack). Sin
 * total, solo el tiempo apuntado. Si se pasa, la barra se pone en rojo.
 */
export function BarraHoras({
  usados,
  total,
  texto,
  aviso = false,
}: {
  usados: number;
  total: number | null;
  /** Lo que se lee debajo; por defecto «X de Y». */
  texto?: ReactNode;
  aviso?: boolean;
}) {
  const pasado = total !== null && usados > total;
  const pct = total ? Math.min(100, (usados / total) * 100) : 0;
  return (
    <div className={`barra-horas ${pasado ? 'pasada' : aviso ? 'con-aviso' : ''}`}>
      {total !== null && (
        <div className="barra-horas-pista" role="img" aria-label={`${Math.round((usados / (total || 1)) * 100)} % usado`}>
          <span style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
      )}
      <span className="barra-horas-texto">
        {texto ??
          (total === null ? (
            <>
              <b>{formatoMinutos(usados)}</b> apuntadas
            </>
          ) : (
            <>
              <b>{formatoMinutos(usados)}</b> de {formatoMinutos(total)}
              {pasado && <span className="barra-horas-pasado"> · se ha pasado {formatoMinutos(usados - total)}</span>}
            </>
          ))}
      </span>
    </div>
  );
}

/** Lo que queda de un pack, en palabras. */
export function textoPack(e: EstadoPack): ReactNode {
  if (e.nivel === 'agotado') {
    return e.quedan < 0 ? (
      <>
        <b>Agotado</b> · se ha pasado {formatoMinutos(-e.quedan)}
      </>
    ) : (
      <b>Agotado</b>
    );
  }
  return (
    <>
      Quedan <b>{formatoMinutos(e.quedan)}</b> de {formatoMinutos(e.total)}
      {e.nivel === 'caducado' && <span className="barra-horas-pasado"> · caducado</span>}
    </>
  );
}

export function BarraPack({ estado }: { estado: EstadoPack }) {
  return (
    <BarraHoras
      usados={estado.usados}
      total={estado.total}
      texto={textoPack(estado)}
      aviso={estado.nivel !== 'ok'}
    />
  );
}

/** Tarjeta de un proyecto: estado, la próxima fecha y las horas. */
export function TarjetaProyecto({
  proyecto,
  cliente,
  fechas,
  tiempos,
  mostrarCliente = true,
  onAbrir,
}: {
  proyecto: ProyectoWeb;
  cliente?: ClienteWeb;
  fechas: FechaWeb[];
  tiempos: RegistroTiempo[];
  mostrarCliente?: boolean;
  onAbrir: () => void;
}) {
  const hoy = hoyISO();
  const usados = suma(tiempos.filter((t) => t.proyectoId === proyecto.id));
  const proxima = proximaFecha(proyecto.id, fechas);
  const entrega = entregaDe(proyecto.id, fechas);
  return (
    <article className="tarjeta tarjeta-proyecto" style={colorDe(cliente)} onClick={onAbrir}>
      <div className="tarjeta-proyecto-cabecera">
        <span className="tarjeta-proyecto-icono" title={ETIQUETA_TIPO_PROYECTO[proyecto.tipo]}>
          <Icono nombre={ICONO_PROYECTO[proyecto.tipo]} tam={20} />
        </span>
        <div className="tarjeta-proyecto-nombre">
          <h3>{proyecto.nombre}</h3>
          <span className="tenue">
            {[mostrarCliente ? cliente?.nombre : null, ETIQUETA_TIPO_PROYECTO[proyecto.tipo]].filter(Boolean).join(' · ')}
          </span>
        </div>
        <EtiquetaProyecto estado={proyecto.estado} />
      </div>
      {proyecto.estado !== 'entregado' && (proxima || entrega) && (
        <div className="tarjeta-proyecto-fechas">
          {proxima && (
            <span className={proxima.fecha < hoy ? 'retrasada' : ''}>
              <Icono nombre={ICONO_FECHA[proxima.tipo]} tam={15} />
              {proxima.fecha === hoy ? 'Hoy' : diaConMes(proxima.fecha)} · {tituloFecha(proxima)}
            </span>
          )}
          {entrega && entrega.id !== proxima?.id && !entrega.hecho && (
            <span>
              <Icono nombre="entrega" tam={15} /> Entrega {diaConMes(entrega.fecha).toLowerCase()}
            </span>
          )}
        </div>
      )}
      <BarraHoras usados={usados} total={proyecto.horasPrevistas === null ? null : minutosDeHoras(proyecto.horasPrevistas)} />
    </article>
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
