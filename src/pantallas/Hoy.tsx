import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Cliente, Id, Mes, MiembroEquipo, Pieza, TipoPieza } from '../modelo/tipos';
import { TIPOS_PIEZA } from '../modelo/tipos';
import { ETIQUETA_TIPO, ETIQUETA_TIPO_EVENTO, ETIQUETA_TIPO_PLURAL, etiquetaEstado } from '../modelo/catalogo';
import { useClientesPorId, useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { useAviso } from '../componentes/Avisos';
import { Icono, ICONO_ESTADO, ICONO_TIPO, type NombreIcono } from '../componentes/Icono';
import { Anadir } from '../componentes/AltaRapida';
import { PrimerosPasos } from '../componentes/PrimerosPasos';
import { Inicial, useFiltroPersona } from '../componentes/Equipo';
import { agendaPendiente, avisosSinEditar, avisosSinGrabar, esDe, porGrabar, sinFechaDelMes, type GrupoPiezas, type ItemAgenda, type Tramo } from '../logica/agenda';
import { conEstado, tituloVisible } from '../logica/piezas';
import { DIAS_SEMANA_CORTOS, diaSemana, fechaCorta, fechaLarga, hoyISO, mesDeFecha, nombreMesCapital, partesFecha } from '../logica/fechas';
import { copiarTexto } from '../logica/util';
import { decoracionNavidad, mensajeNavidad } from '../logica/navidad';

const TITULO: Record<Exclude<Tramo, 'mes'>, string> = {
  retrasado: 'Retrasado',
  hoy: 'Hoy',
  manana: 'Mañana',
  semana: 'Esta semana',
  proxima: 'Semana que viene',
};
/** Filas que se ven en los bloques plegables antes de «Ver todas». */
const VISIBLES = 3;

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
  const [programar, setProgramar] = useState<Id | null>(null);
  const [yo, setYo] = useFiltroPersona();
  const hoy = hoyISO();
  const navidad = decoracionNavidad(hoy) ? mensajeNavidad(hoy) : null;
  const mes = mesDeFecha(hoy);
  const equipo = datos.ajustes.equipo;

  const idsActivos = useMemo(() => new Set(datos.clientes.filter((c) => c.activo).map((c) => c.id)), [datos.clientes]);
  const miembros = useMemo(() => new Map(equipo.map((m) => [m.id, m])), [equipo]);
  const piezas = useMemo(() => {
    const ids = new Set(miembros.keys());
    return datos.piezas.filter((p) => idsActivos.has(p.clienteId) && esDe(p.responsable, yo, ids));
  }, [datos.piezas, idsActivos, yo, miembros]);
  const eventos = useMemo(() => {
    const ids = new Set(miembros.keys());
    return datos.eventos.filter((e) => (!e.clienteId || idsActivos.has(e.clienteId)) && esDe(e.responsable, yo, ids));
  }, [datos.eventos, idsActivos, yo, miembros]);
  const agenda = useMemo(() => agendaPendiente(piezas, eventos, hoy), [piezas, eventos, hoy]);
  const sinFecha = useMemo(() => sinFechaDelMes(piezas, hoy).length, [piezas, hoy]);
  // Las grabaciones cuentan aunque las lleve otra persona del equipo.
  const sinGrabar = useMemo(() => avisosSinGrabar(piezas, datos.eventos, hoy), [piezas, datos.eventos, hoy]);
  const sinEditar = useMemo(() => avisosSinEditar(piezas, hoy), [piezas, hoy]);
  // Con las dos, en escritorio van una al lado de la otra.
  const ancha = sinGrabar.length > 0 && sinEditar.length > 0 ? '' : 'hoy-ancha';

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

  async function copiarCopy(p: Pieza) {
    aviso((await copiarTexto(p.copy)) ? 'Copy copiado' : 'No se ha podido copiar', 'ok');
  }

  function irAGuiones(clienteId: Id, mes: Mes) {
    setMes(mes);
    navigate(`/clientes/${clienteId}?vista=guiones`);
  }

  function irAlMes(clienteId: Id, mes: Mes) {
    setMes(mes);
    navigate(`/clientes/${clienteId}`);
  }

  /** Botones a la derecha de la fila: copiar el copy o ir a los guiones. */
  function accionesDe(it: ItemAgenda): ReactNode {
    if (it.hecho) return null;
    if (it.clase === 'pieza' && it.pieza.copy.trim()) {
      return (
        <button className="pendiente-accion" onClick={() => copiarCopy(it.pieza)} aria-label="Copiar copy" title="Copiar copy">
          <Icono nombre="copiar" tam={18} />
        </button>
      );
    }
    if (it.clase === 'evento' && it.evento.tipo === 'grabacion' && it.evento.clienteId) {
      const n = porGrabar(datos.piezas, datos.ajustes.camposActivos, it.evento.clienteId, mesDeFecha(it.fecha)).length;
      if (n === 0) return null;
      const clienteId = it.evento.clienteId;
      return (
        <button
          className="pendiente-accion pendiente-guiones"
          onClick={() => irAGuiones(clienteId, mesDeFecha(it.fecha))}
          aria-label={`Ver ${n} guiones por grabar`}
          title="Guiones por grabar"
        >
          <Icono nombre="guion" tam={18} />
          <span>{n}</span>
        </button>
      );
    }
    return null;
  }

  const miembroDe = (it: ItemAgenda) => {
    const r = it.clase === 'pieza' ? it.pieza.responsable : it.evento.responsable;
    return r ? miembros.get(r) : undefined;
  };

  const fila = (it: ItemAgenda, dia: 'no' | 'semana' | 'completo') => (
    <FilaPendiente
      key={it.clase === 'pieza' ? it.pieza.id : it.evento.id}
      item={it}
      clientes={clientes}
      miembro={yo ? undefined : miembroDe(it)}
      dia={dia === 'no' ? null : dia === 'semana' ? diaCorto(it.fecha) : fechaCorta(it.fecha)}
      marcar={it.clase === 'pieza' ? (it.hecho ? 'Desmarcar subida' : 'Marcar como subida') : it.hecho ? 'Desmarcar' : 'Marcar como hecha'}
      onMarcar={() => alternar(it)}
      onAbrir={() => (it.clase === 'pieza' ? abrirPieza(it.pieza.id) : abrirEvento({ id: it.evento.id }))}
      acciones={accionesDe(it)}
    />
  );

  const hechasHoy = agenda.hoy.filter((i) => i.hecho).length;
  const restoMes = agenda.mes.length;

  return (
    <div className="pantalla pantalla-hoy">
      <header className="cabecera">
        <div className="hoy-titulo">
          <h1>Hoy</h1>
          <span className="tenue">
            {fechaLarga(hoy)}
            {navidad && (
              <span className="hoy-navidad">
                <span className="hoy-navidad-sep"> · </span>
                {navidad}
              </span>
            )}
          </span>
        </div>
        <div className="cabecera-acciones">
          <button className="boton boton-primario" onClick={() => setAnadir(true)}>
            <Icono nombre="mas" /> <span className="texto-boton">Añadir</span>
          </button>
        </div>
      </header>

      {equipo.length > 0 && (
        <div className="chips-filtro hoy-personas" role="radiogroup" aria-label="Ver lo de">
          <button role="radio" aria-checked={!yo} className={`chip-filtro ${!yo ? 'activo' : ''}`} onClick={() => setYo(null)}>
            Todo
          </button>
          {equipo.map((m) => (
            <button
              key={m.id}
              role="radio"
              aria-checked={yo === m.id}
              className={`chip-filtro ${yo === m.id ? 'activo' : ''}`}
              onClick={() => setYo(m.id)}
            >
              <Inicial miembro={m} /> {m.nombre}
            </button>
          ))}
        </div>
      )}

      <div className="hoy-rejilla">
        {sinGrabar.length > 0 && (
          <Seccion
            titulo="Por grabar"
            cuenta={sinGrabar.reduce((n, a) => n + a.piezas.length, 0)}
            clase={`${ancha} hoy-por-grabar`}
          >
            <Plegable>
              {sinGrabar.map((a) => (
                <FilaGrupo
                  key={`${a.mes}|${a.clienteId}`}
                  grupo={a}
                  cliente={clientes.get(a.clienteId)}
                  otroMes={a.mes !== mesDeFecha(hoy)}
                  icono="camara"
                  titulo="Ver los guiones por grabar"
                  onAbrir={() => irAGuiones(a.clienteId, a.mes)}
                >
                  {a.grabacion ? (
                    <span className="fila-grupo-grabacion" title={a.grabacion.titulo}>
                      <Icono nombre="check" tam={14} /> Grabación {diaCorto(a.grabacion.fecha).toLowerCase()}
                    </span>
                  ) : (
                    <button className="boton boton-pequeno fila-grupo-boton" onClick={() => setProgramar(a.clienteId)}>
                      Programar
                    </button>
                  )}
                </FilaGrupo>
              ))}
            </Plegable>
          </Seccion>
        )}
        {sinEditar.length > 0 && (
          <Seccion
            titulo="Por editar"
            cuenta={sinEditar.reduce((n, a) => n + a.piezas.length, 0)}
            clase={`${ancha} hoy-por-editar`}
          >
            <Plegable>
              {sinEditar.map((a) => (
                <FilaGrupo
                  key={`${a.mes}|${a.clienteId}`}
                  grupo={a}
                  cliente={clientes.get(a.clienteId)}
                  otroMes={a.mes !== mesDeFecha(hoy)}
                  icono="tijera"
                  titulo="Abrir el mes del cliente"
                  onAbrir={() => irAlMes(a.clienteId, a.mes)}
                />
              ))}
            </Plegable>
          </Seccion>
        )}
        {agenda.retrasado.length > 0 && (
          <Seccion titulo={TITULO.retrasado} cuenta={agenda.retrasado.length} clase="hoy-ancha hoy-retrasado">
            <Plegable>{agenda.retrasado.map((it) => fila(it, 'completo'))}</Plegable>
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
          className="hoy-mes hoy-ancha"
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

      {anadir && <Anadir onCerrar={() => setAnadir(false)} />}
      {programar && <Anadir clienteFijo={programar} tarea onCerrar={() => setProgramar(null)} />}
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
  children: ReactNode;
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

/** Muestra las primeras filas y un botón para ver el resto. */
function Plegable({ children }: { children: ReactNode[] }) {
  const [todas, setTodas] = useState(false);
  return (
    <>
      {todas ? children : children.slice(0, VISIBLES)}
      {children.length > VISIBLES && (
        <button className="boton boton-suave boton-pequeno hoy-ver-mas" onClick={() => setTodas((v) => !v)}>
          {todas ? 'Ver menos' : `Ver todas (${children.length})`}
        </button>
      )}
    </>
  );
}

/** «2 reels · 1 historia» */
function resumenTipos(piezas: Pieza[]) {
  const n = new Map<TipoPieza, number>();
  for (const p of piezas) n.set(p.tipo, (n.get(p.tipo) ?? 0) + 1);
  return TIPOS_PIEZA.filter((t) => n.has(t))
    .map((t) => `${n.get(t)} ${(n.get(t) === 1 ? ETIQUETA_TIPO[t] : ETIQUETA_TIPO_PLURAL[t]).toLowerCase()}`)
    .join(' · ');
}

/**
 * Un cliente con piezas por grabar o por editar en un mes: qué falta y desde
 * cuándo. A la derecha, lo propio de cada sección (grabación o «Programar»).
 */
function FilaGrupo({
  grupo,
  cliente,
  otroMes,
  icono,
  titulo,
  onAbrir,
  children,
}: {
  grupo: GrupoPiezas;
  cliente?: Cliente;
  /** Es del mes siguiente (en la última semana del mes). */
  otroMes: boolean;
  icono: NombreIcono;
  titulo: string;
  onAbrir: () => void;
  children?: ReactNode;
}) {
  const primera = grupo.piezas[0].fecha;
  const meta = [
    otroMes && nombreMesCapital(grupo.mes, false),
    primera ? `desde el ${diaCorto(primera).toLowerCase()}` : 'sin día',
    resumenTipos(grupo.piezas),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="pendiente fila-grupo" style={{ '--color-cliente': cliente?.color ?? 'var(--texto-3)' } as CSSProperties}>
      <button className="pendiente-cuerpo" onClick={onAbrir} title={titulo}>
        <span className="pendiente-icono">
          <Icono nombre={icono} tam={18} />
        </span>
        <span className="pendiente-texto">
          <span className="pendiente-titulo">{cliente?.nombreComercial ?? 'Cliente'}</span>
          <span className="pendiente-meta">{meta.charAt(0).toUpperCase() + meta.slice(1)}</span>
        </span>
      </button>
      {children}
    </div>
  );
}

/** «Lun 7» */
function diaCorto(f: string) {
  return `${DIAS_SEMANA_CORTOS[diaSemana(f)]} ${partesFecha(f)[2]}`;
}

function FilaPendiente({
  item,
  clientes,
  miembro,
  dia,
  marcar,
  onMarcar,
  onAbrir,
  acciones,
}: {
  item: ItemAgenda;
  clientes: Map<Id, Cliente>;
  /** Responsable a mostrar (solo con el filtro «Todo»). */
  miembro?: MiembroEquipo;
  dia: string | null;
  marcar: string;
  onMarcar: () => void;
  onAbrir: () => void;
  acciones?: ReactNode;
}) {
  const clienteId = item.clase === 'pieza' ? item.pieza.clienteId : item.evento.clienteId;
  const c = clienteId ? clientes.get(clienteId) : undefined;
  const titulo = item.clase === 'pieza' ? tituloVisible(item.pieza) : item.evento.titulo || ETIQUETA_TIPO_EVENTO[item.evento.tipo];
  // El tipo de pieza ya lo dice el icono; el de tarea no (todas usan el mismo).
  const tipo = item.clase === 'evento' ? ETIQUETA_TIPO_EVENTO[item.evento.tipo] : null;
  const meta = [item.hora, c?.nombreComercial, tipo].filter(Boolean).join(' · ');

  return (
    <div
      className={`pendiente ${item.hecho ? 'pendiente-hecho' : ''}`}
      style={{ '--color-cliente': c?.color ?? 'var(--texto-3)' } as CSSProperties}
    >
      <button className="pendiente-check" onClick={onMarcar} aria-label={`${marcar}: ${titulo}`} title={marcar}>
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
          <span className="pendiente-titulo" title={item.clase === 'pieza' ? ETIQUETA_TIPO[item.pieza.tipo] : undefined}>
            {titulo}
          </span>
          <span className="pendiente-meta">
            {dia && <span className="pendiente-dia-movil">{dia}{meta && ' · '}</span>}
            {meta}
          </span>
        </span>
        {miembro && <Inicial miembro={miembro} />}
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
      {acciones}
    </div>
  );
}
