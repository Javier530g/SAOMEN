import { useMemo, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Cliente, Id } from '../modelo/tipos';
import { ETIQUETA_TIPO, ETIQUETA_TIPO_EVENTO, etiquetaEstado } from '../modelo/catalogo';
import { useClientesPorId, useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { useAviso } from '../componentes/Avisos';
import { Icono, ICONO_ESTADO, ICONO_TIPO } from '../componentes/Icono';
import { PuntosAviso } from '../componentes/comunes';
import { AltaRapida } from '../componentes/AltaRapida';
import { PrimerosPasos } from '../componentes/PrimerosPasos';
import { agendaPendiente, sinFechaDelMes, type ItemAgenda, type Tramo } from '../logica/agenda';
import { conEstado, tituloVisible } from '../logica/piezas';
import { DIAS_SEMANA_CORTOS, diaSemana, fechaCorta, fechaLarga, hoyISO, mesDeFecha, nombreMesCapital, partesFecha } from '../logica/fechas';

const TITULO: Record<Exclude<Tramo, 'mes'>, string> = {
  retrasado: 'Retrasado',
  hoy: 'Hoy',
  manana: 'Mañana',
  semana: 'Esta semana',
  proxima: 'Semana que viene',
};
/** Retrasadas que se ven antes de pulsar «Ver todas». */
const RETRASADAS_VISIBLES = 3;

/**
 * Pantalla de inicio: lo que hay que hacer hoy, mañana, esta semana y la que
 * viene. Un toque en el círculo lo marca como hecho (pieza subida o tarea
 * hecha); un toque en la fila abre su ficha.
 */
export function PantallaHoy() {
  const { datos, acciones } = useDatos();
  const { abrirPieza, abrirEvento, setMes } = useTrabajo();
  const clientes = useClientesPorId();
  const aviso = useAviso();
  const navigate = useNavigate();
  const [anadir, setAnadir] = useState(false);
  const [todasRetrasadas, setTodasRetrasadas] = useState(false);
  const hoy = hoyISO();
  const mes = mesDeFecha(hoy);

  const idsActivos = useMemo(() => new Set(datos.clientes.filter((c) => c.activo).map((c) => c.id)), [datos.clientes]);
  const piezas = useMemo(() => datos.piezas.filter((p) => idsActivos.has(p.clienteId)), [datos.piezas, idsActivos]);
  const eventos = useMemo(
    () => datos.eventos.filter((e) => !e.clienteId || idsActivos.has(e.clienteId)),
    [datos.eventos, idsActivos],
  );
  const agenda = useMemo(() => agendaPendiente(piezas, eventos, hoy), [piezas, eventos, hoy]);
  const sinFecha = useMemo(() => sinFechaDelMes(piezas, hoy).length, [piezas, hoy]);

  if (idsActivos.size === 0) return <PrimerosPasos titulo="Hoy" />;

  function alternar(it: ItemAgenda) {
    if (it.clase === 'evento') {
      acciones.guardarEvento({ ...it.evento, hecho: !it.hecho });
      if (!it.hecho) aviso('Tarea hecha', 'ok', () => acciones.guardarEvento(it.evento));
      return;
    }
    // Desmarcar una subida la devuelve a «editado», el paso anterior.
    acciones.guardarPieza(conEstado(it.pieza, it.hecho ? 'editado' : 'subido'));
    if (!it.hecho) aviso('Marcada como subida', 'ok', () => acciones.guardarPieza(it.pieza));
  }

  const fila = (it: ItemAgenda, dia: 'no' | 'semana' | 'completo') => (
    <FilaPendiente
      key={it.clase === 'pieza' ? it.pieza.id : it.evento.id}
      item={it}
      clientes={clientes}
      dia={dia === 'no' ? null : dia === 'semana' ? diaCorto(it.fecha) : fechaCorta(it.fecha)}
      onAlternar={() => alternar(it)}
      onAbrir={() => (it.clase === 'pieza' ? abrirPieza(it.pieza.id) : abrirEvento({ id: it.evento.id }))}
    />
  );

  const retrasadas = agenda.retrasado;
  const hechasHoy = agenda.hoy.filter((i) => i.hecho).length;
  const restoMes = agenda.mes.length;

  return (
    <div className="pantalla pantalla-hoy">
      <header className="cabecera">
        <div className="hoy-titulo">
          <h1>Hoy</h1>
          <span className="tenue">{fechaLarga(hoy)}</span>
        </div>
        <div className="cabecera-acciones">
          <button className="boton boton-primario" onClick={() => setAnadir(true)}>
            <Icono nombre="mas" /> <span className="texto-boton">Añadir</span>
          </button>
        </div>
      </header>

      <div className="hoy-rejilla">
        {retrasadas.length > 0 && (
          <Seccion titulo={TITULO.retrasado} cuenta={retrasadas.length} clase="hoy-retrasado">
            {(todasRetrasadas ? retrasadas : retrasadas.slice(0, RETRASADAS_VISIBLES)).map((it) => fila(it, 'completo'))}
            {retrasadas.length > RETRASADAS_VISIBLES && (
              <button className="boton boton-suave boton-pequeno hoy-ver-mas" onClick={() => setTodasRetrasadas((v) => !v)}>
                {todasRetrasadas ? 'Ver menos' : `Ver todas (${retrasadas.length})`}
              </button>
            )}
          </Seccion>
        )}

        <Seccion titulo={TITULO.hoy} cuenta={agenda.hoy.length ? `${hechasHoy}/${agenda.hoy.length}` : 0} clase="hoy-hoy">
          {agenda.hoy.map((it) => fila(it, 'no'))}
        </Seccion>
        <Seccion titulo={TITULO.manana} cuenta={agenda.manana.length}>
          {agenda.manana.map((it) => fila(it, 'no'))}
        </Seccion>
        <Seccion titulo={TITULO.semana} cuenta={agenda.semana.length}>
          {agenda.semana.map((it) => fila(it, 'semana'))}
        </Seccion>
        <Seccion titulo={TITULO.proxima} cuenta={agenda.proxima.length}>
          {agenda.proxima.map((it) => fila(it, 'semana'))}
        </Seccion>

        <button
          className="hoy-mes"
          onClick={() => {
            setMes(mes);
            navigate('/calendario');
          }}
        >
          <Icono nombre="calendario" tam={22} />
          <span className="hoy-mes-texto">
            <b>{nombreMesCapital(mes, false)}</b>
            {(restoMes > 0 || sinFecha > 0) && (
              <span className="tenue">
                {[restoMes > 0 && `${restoMes} más`, sinFecha > 0 && `${sinFecha} sin fecha`].filter(Boolean).join(' · ')}
              </span>
            )}
          </span>
          <Icono nombre="der" tam={20} />
        </button>
      </div>

      {anadir && <AltaRapida fecha={hoy} onCerrar={() => setAnadir(false)} />}
    </div>
  );
}

function Seccion({
  titulo,
  cuenta,
  clase = '',
  children,
}: {
  titulo: string;
  cuenta: number | string;
  clase?: string;
  children: React.ReactNode;
}) {
  const vacia = cuenta === 0;
  return (
    <section className={`hoy-seccion ${vacia ? 'hoy-seccion-vacia' : ''} ${clase}`}>
      <h2>
        {titulo}
        <span className="hoy-cuenta">{vacia ? 'Nada' : cuenta}</span>
      </h2>
      {!vacia && <div className="hoy-lista">{children}</div>}
    </section>
  );
}

/** «Lun 7» */
function diaCorto(f: string) {
  return `${DIAS_SEMANA_CORTOS[diaSemana(f)]} ${partesFecha(f)[2]}`;
}

function FilaPendiente({
  item,
  clientes,
  dia,
  onAlternar,
  onAbrir,
}: {
  item: ItemAgenda;
  clientes: Map<Id, Cliente>;
  dia: string | null;
  onAlternar: () => void;
  onAbrir: () => void;
}) {
  const clienteId = item.clase === 'pieza' ? item.pieza.clienteId : item.evento.clienteId;
  const c = clienteId ? clientes.get(clienteId) : undefined;
  const titulo = item.clase === 'pieza' ? tituloVisible(item.pieza) : item.evento.titulo || ETIQUETA_TIPO_EVENTO[item.evento.tipo];
  const tipo = item.clase === 'pieza' ? ETIQUETA_TIPO[item.pieza.tipo] : ETIQUETA_TIPO_EVENTO[item.evento.tipo];
  const meta = [item.hora, c?.nombreComercial, tipo].filter(Boolean).join(' · ');
  const marcar = item.clase === 'pieza' ? (item.hecho ? 'Desmarcar subida' : 'Marcar como subida') : item.hecho ? 'Desmarcar' : 'Marcar como hecha';

  return (
    <div
      className={`pendiente ${item.hecho ? 'pendiente-hecho' : ''}`}
      style={{ '--color-cliente': c?.color ?? 'var(--texto-3)' } as CSSProperties}
    >
      <button className="pendiente-check" onClick={onAlternar} aria-label={`${marcar}: ${titulo}`} title={marcar}>
        <span className="pendiente-circulo">
          <Icono nombre="check" tam={15} />
        </span>
      </button>
      <button className="pendiente-cuerpo" onClick={onAbrir}>
        {dia && <span className="pendiente-dia">{dia}</span>}
        <span className="pendiente-icono">
          <Icono
            nombre={item.clase === 'pieza' ? ICONO_TIPO[item.pieza.tipo] : item.evento.tipo === 'grabacion' ? 'camara' : 'calendario'}
            tam={18}
          />
        </span>
        <span className="pendiente-texto">
          <span className="pendiente-titulo">{titulo}</span>
          <span className="pendiente-meta">{meta}</span>
        </span>
        {item.clase === 'pieza' && <PuntosAviso pieza={item.pieza} />}
        {item.clase === 'pieza' && !item.hecho && (
          <span
            className={`etiqueta-estado estado-${item.pieza.estado}`}
            title={etiquetaEstado(item.pieza.estado, item.pieza.tipo)}
          >
            <Icono nombre={ICONO_ESTADO[item.pieza.estado]} tam={13} />
            <span className="solo-ancho">{etiquetaEstado(item.pieza.estado, item.pieza.tipo)}</span>
          </span>
        )}
      </button>
    </div>
  );
}
