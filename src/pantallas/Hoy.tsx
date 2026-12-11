import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Atras, useIr, usePorSesion } from '../estado/Navegacion';
import type { Cliente, Id, Mes, MiembroEquipo, Pieza, TipoPieza } from '../modelo/tipos';
import { TIPOS_PIEZA } from '../modelo/tipos';
import { ETIQUETA_TIPO, ETIQUETA_TIPO_EVENTO, ETIQUETA_TIPO_PLURAL, etiquetaEstado } from '../modelo/catalogo';
import { useClientesPorId, useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { useAviso } from '../componentes/Avisos';
import { Icono, ICONO_ESTADO, ICONO_EVENTO, ICONO_TIPO, type NombreIcono } from '../componentes/Icono';
import { Anadir } from '../componentes/AltaRapida';
import { PrimerosPasos } from '../componentes/PrimerosPasos';
import { SelectorZona } from '../componentes/SelectorZona';
import { Inicial, useFiltroPersona } from '../componentes/Equipo';
import {
  agendaPendiente,
  avisosSinEditar,
  avisosSinGrabar,
  esDe,
  guionesDeGrabacion,
  porConfirmar,
  sinFechaDelMes,
  sinPlanificar,
  type GrupoPiezas,
  type ItemAgenda,
  type Tramo,
} from '../logica/agenda';
import { useMarcarTarea } from '../componentes/GrabacionHecha';
import { useRecienActivado, useSaltoAlCambiar } from '../componentes/animaciones';
import { conEstado, tituloVisible } from '../logica/piezas';
import { DIAS_SEMANA_CORTOS, diaSemana, fechaCorta, fechaLarga, hoyISO, mesDeFecha, nombreMes, nombreMesCapital, partesFecha } from '../logica/fechas';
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
  const { abrirPieza, abrirEvento } = useTrabajo();
  const clientes = useClientesPorId();
  const aviso = useAviso();
  const ir = useIr();
  const marcarTarea = useMarcarTarea();
  const [anadir, setAnadir] = useState(false);
  const [programar, setProgramar] = useState<Id | null>(null);
  const [yo, setYo] = useFiltroPersona();
  // Clientes desplegados en «Por grabar» y «Por editar» (siguen así al volver de un guion o una ficha).
  const [desplegados, setDesplegados] = usePorSesion<string[]>('hoy:por-grabar', []);
  const [desplegadosEditar, setDesplegadosEditar] = usePorSesion<string[]>('hoy:por-editar', []);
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
  const confirmar = useMemo(
    () => porConfirmar(piezas, hoy).map((p): ItemAgenda => ({ clase: 'pieza', fecha: p.fecha!, hora: p.hora, hecho: false, pieza: p })),
    [piezas, hoy],
  );
  // Se mira con todas las piezas: un cliente está planificado aunque lo lleve otra persona.
  const planificar = useMemo(() => {
    const ids = new Set(miembros.keys());
    const suyos = datos.clientes.filter((c) => esDe(c.responsable, yo, ids));
    return sinPlanificar(suyos, datos.planes, datos.piezas, hoy);
  }, [datos.clientes, datos.planes, datos.piezas, yo, miembros, hoy]);
  // Con las dos, en escritorio van una al lado de la otra.
  const ancha = sinGrabar.length > 0 && sinEditar.length > 0 ? '' : 'hoy-ancha';

  if (idsActivos.size === 0) return <PrimerosPasos titulo="Hoy" />;

  function alternar(it: ItemAgenda) {
    if (it.clase === 'evento') return marcarTarea(it.evento);
    // Desmarcar una subida la devuelve a «editado», el paso anterior.
    acciones.guardarPieza(conEstado(it.pieza, it.hecho ? 'editado' : 'subido'));
    if (!it.hecho) aviso('Marcada como subida', 'ok', () => acciones.guardarPieza(it.pieza));
  }

  async function copiarCopy(p: Pieza) {
    aviso((await copiarTexto(p.copy)) ? 'Copy copiado' : 'No se ha podido copiar', 'ok');
  }

  const irAGuiones = (clienteId: Id, mes: Mes) => ir(`/clientes/${clienteId}?vista=guiones`, mes);
  const irAlMes = (clienteId: Id, mes: Mes) => ir(`/clientes/${clienteId}`, mes);
  const desplegar = (k: string) =>
    setDesplegados(desplegados.includes(k) ? desplegados.filter((x) => x !== k) : [...desplegados, k]);
  const desplegarEditar = (k: string) =>
    setDesplegadosEditar(desplegadosEditar.includes(k) ? desplegadosEditar.filter((x) => x !== k) : [...desplegadosEditar, k]);
  /** Su guion en la pestaña Guiones del cliente; si ese tipo no tiene guion, su ficha. */
  const verGuion = (p: Pieza) =>
    datos.ajustes.camposActivos[p.tipo].includes('guion')
      ? ir(`/clientes/${p.clienteId}?vista=guiones&pieza=${p.id}`, p.mes)
      : abrirPieza(p.id);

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
      const guiones = guionesDeGrabacion(it.evento, datos.piezas, datos.ajustes.camposActivos);
      const n = guiones.length;
      if (n === 0) return null;
      const clienteId = it.evento.clienteId;
      return (
        <button
          className="pendiente-accion pendiente-guiones"
          onClick={() => irAGuiones(clienteId, guiones.map((p) => p.mes).sort()[0])}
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
      <header className="cabecera cabecera-inicio">
        <Atras />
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
        <SelectorZona className="solo-movil" />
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
        {planificar && (
          <section className="hoy-planificar hoy-ancha">
            <Icono nombre="calendario" tam={20} />
            <div>
              <b>{nombreMesCapital(planificar.mes, false)} sin planificar</b>
              <div className="hoy-planificar-clientes">
                {planificar.clientes.map((c) => (
                  <button
                    key={c.id}
                    className="enlace-cliente"
                    style={{ '--color-cliente': c.color } as CSSProperties}
                    onClick={() => irAlMes(c.id, planificar.mes)}
                  >
                    <span className="punto-cliente" />
                    {c.nombreComercial}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}
        {sinGrabar.length > 0 && (
          <Seccion
            titulo="Por grabar"
            cuenta={sinGrabar.reduce((n, a) => n + a.piezas.length, 0)}
            clase={`${ancha} hoy-por-grabar`}
          >
            <Plegable>
              {sinGrabar.map((a) => {
                const k = `${a.mes}|${a.clienteId}`;
                return (
                  <FilaGrupo
                    key={k}
                    grupo={a}
                    cliente={clientes.get(a.clienteId)}
                    otroMes={a.mes !== mesDeFecha(hoy)}
                    icono="camara"
                    titulo="Ver lo que hay por grabar"
                    onAbrir={() => desplegar(k)}
                    desplegado={desplegados.includes(k)}
                    detalle={
                      <>
                        {a.piezas.map((p) => (
                          <button key={p.id} className="fila-grupo-pieza" onClick={() => verGuion(p)}>
                            <Icono nombre={ICONO_TIPO[p.tipo]} tam={16} />
                            <span className="fila-grupo-pieza-titulo" title={ETIQUETA_TIPO[p.tipo]}>
                              {tituloVisible(p)}
                            </span>
                            {!p.guion.trim() && <span className="fila-grupo-sin-guion">Sin guion</span>}
                            <span className={`fila-grupo-pieza-dia ${p.fecha && p.fecha < hoy ? 'retrasada' : ''}`}>
                              {p.fecha ? diaCorto(p.fecha) : 'Sin día'}
                            </span>
                            <Icono nombre="der" tam={16} />
                          </button>
                        ))}
                        <button className="fila-grupo-todos" onClick={() => irAGuiones(a.clienteId, a.mes)}>
                          <Icono nombre="guion" tam={16} /> Todos los guiones de {nombreMes(a.mes, false)}
                        </button>
                      </>
                    }
                  >
                    {a.grabacion ? (
                      <span
                        className={`fila-grupo-grabacion ${a.antes ? 'fila-grupo-tarde' : ''}`}
                        title={
                          a.antes
                            ? `${a.antes === 1 ? '1 pieza se sube' : `${a.antes} piezas se suben`} antes de la grabación`
                            : a.grabacion.titulo
                        }
                      >
                        <Icono nombre={a.antes ? 'alerta' : 'check'} tam={14} />
                        <span>
                          Grabación {diaCorto(a.grabacion.fecha).toLowerCase()}
                          {a.antes > 0 && <small>{a.antes === 1 ? '1 sale antes' : `${a.antes} salen antes`}</small>}
                        </span>
                      </span>
                    ) : (
                      <button className="boton boton-pequeno fila-grupo-boton" onClick={() => setProgramar(a.clienteId)}>
                        Programar
                      </button>
                    )}
                  </FilaGrupo>
                );
              })}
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
              {sinEditar.map((a) => {
                const k = `${a.mes}|${a.clienteId}`;
                return (
                  <FilaGrupo
                    key={k}
                    grupo={a}
                    cliente={clientes.get(a.clienteId)}
                    otroMes={a.mes !== mesDeFecha(hoy)}
                    icono="tijera"
                    titulo="Ver lo que hay por editar"
                    onAbrir={() => desplegarEditar(k)}
                    desplegado={desplegadosEditar.includes(k)}
                    detalle={
                      <>
                        {a.piezas.map((p) => (
                          <button key={p.id} className="fila-grupo-pieza" onClick={() => abrirPieza(p.id)}>
                            <Icono nombre={ICONO_TIPO[p.tipo]} tam={16} />
                            <span className="fila-grupo-pieza-titulo" title={ETIQUETA_TIPO[p.tipo]}>
                              {tituloVisible(p)}
                            </span>
                            <span className={`fila-grupo-estado estado-${p.estado}`}>{etiquetaEstado(p.estado, p.tipo)}</span>
                            <span className={`fila-grupo-pieza-dia ${p.fecha && p.fecha < hoy ? 'retrasada' : ''}`}>
                              {p.fecha ? diaCorto(p.fecha) : 'Sin día'}
                            </span>
                            <Icono nombre="der" tam={16} />
                          </button>
                        ))}
                        <button className="fila-grupo-todos" onClick={() => irAlMes(a.clienteId, a.mes)}>
                          <Icono nombre="calendario" tam={16} /> Ver todo {nombreMes(a.mes, false)}
                        </button>
                      </>
                    }
                  />
                );
              })}
            </Plegable>
          </Seccion>
        )}
        {agenda.retrasado.length > 0 && (
          <Seccion titulo={TITULO.retrasado} cuenta={agenda.retrasado.length} clase="hoy-ancha hoy-retrasado">
            <Plegable>{agenda.retrasado.map((it) => fila(it, 'completo'))}</Plegable>
          </Seccion>
        )}
        {confirmar.length > 0 && (
          <Seccion
            titulo="Por confirmar"
            cuenta={confirmar.length}
            clase="hoy-ancha hoy-por-confirmar"
            nota="Estaban programadas y su día ya pasó: marca las que ya se han subido."
          >
            <Plegable>{confirmar.map((it) => fila(it, 'completo'))}</Plegable>
          </Seccion>
        )}

        <SeccionHoy items={agenda.hoy} hechas={hechasHoy}>
          {agenda.hoy.map((it) => fila(it, 'no'))}
        </SeccionHoy>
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
          onClick={() => ir('/calendario', mes)}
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
  nota,
  children,
}: {
  titulo: string;
  cuenta: number | string;
  clase?: string;
  /** Explicación corta bajo el título. */
  nota?: string;
  children: ReactNode;
}) {
  const vacia = cuenta === 0;
  const cuentaRef = useRef<HTMLSpanElement>(null);
  useSaltoAlCambiar(cuentaRef, cuenta);
  return (
    <section className={`hoy-seccion ${vacia ? 'hoy-seccion-vacia' : ''} ${clase}`}>
      <h2>
        {titulo}
        <span ref={cuentaRef} className="hoy-cuenta">
          {vacia ? 'Nada' : cuenta}
        </span>
      </h2>
      {nota && !vacia && <p className="hoy-nota">{nota}</p>}
      {!vacia && <div className="hoy-lista">{children}</div>}
    </section>
  );
}

/** Lo que se espera a plegar «Hoy» tras marcar lo último, para ver el check. */
const ESPERA_PLEGAR_MS = 1200;

/**
 * «Hoy». Cuando todo está subido (y las tareas hechas) se pliega en una barra
 * pequeña en verde; tocándola se despliega para ver lo hecho, y se vuelve a
 * plegar. Si se desmarca algo, vuelve a ser la sección normal.
 */
function SeccionHoy({ items, hechas, children }: { items: ItemAgenda[]; hechas: number; children: ReactNode }) {
  const total = items.length;
  const todo = total > 0 && hechas === total;
  // Al abrir la pantalla con todo hecho, ya plegada; al terminar ahora, tras un momento.
  const [plegada, setPlegada] = useState(todo);
  const antes = useRef(todo);
  const celebrar = useRecienActivado(todo, 1100);
  useEffect(() => {
    if (todo === antes.current) return;
    antes.current = todo;
    if (!todo) {
      setPlegada(false);
      return;
    }
    const t = setTimeout(() => setPlegada(true), ESPERA_PLEGAR_MS);
    return () => clearTimeout(t);
  }, [todo]);

  if (!todo) {
    return (
      <Seccion titulo={TITULO.hoy} cuenta={total ? `${hechas}/${total}` : 0} clase="hoy-hoy">
        {children}
      </Seccion>
    );
  }
  const subidas = items.filter((i) => i.clase === 'pieza').length;
  const tareas = total - subidas;
  const resumen = [
    subidas > 0 && `${subidas} ${subidas === 1 ? 'subida' : 'subidas'}`,
    tareas > 0 && `${tareas} ${tareas === 1 ? 'tarea hecha' : 'tareas hechas'}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <section className={`hoy-seccion hoy-hoy hoy-hecho ${plegada ? 'plegada' : 'abierta'} ${celebrar ? 'hoy-celebra' : ''}`}>
      <button className="hoy-hecho-barra" onClick={() => setPlegada((p) => !p)} aria-expanded={!plegada}>
        <span className="hoy-hecho-check">
          <Icono nombre="check" tam={18} />
        </span>
        <span className="hoy-hecho-texto">
          <b>Hoy, todo {tareas ? 'hecho' : 'subido'}</b>
          <span>
            {resumen} · {plegada ? 'Ver lo hecho' : 'Plegar'}
          </span>
        </span>
        <span className="hoy-hecho-flecha">
          <Icono nombre="der" tam={18} />
        </span>
      </button>
      {!plegada && <div className="hoy-lista">{children}</div>}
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
  desplegado,
  detalle,
  children,
}: {
  grupo: GrupoPiezas;
  cliente?: Cliente;
  /** Es del mes siguiente (en la última semana del mes). */
  otroMes: boolean;
  icono: NombreIcono;
  titulo: string;
  onAbrir: () => void;
  /** Con `detalle`, tocar la fila lo despliega debajo en vez de ir a otra página. */
  desplegado?: boolean;
  detalle?: ReactNode;
  children?: ReactNode;
}) {
  const primera = grupo.piezas[0].fecha;
  // Lo desplegado entra suave al tocar la fila (no al volver a la pantalla).
  const recienDesplegado = useRecienActivado(!!desplegado, 300);
  const meta = [
    otroMes && nombreMesCapital(grupo.mes, false),
    primera ? `desde el ${diaCorto(primera).toLowerCase()}` : 'sin día',
    resumenTipos(grupo.piezas),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div
      className={`pendiente fila-grupo ${desplegado ? 'desplegado' : ''}`}
      style={{ '--color-cliente': cliente?.color ?? 'var(--texto-3)' } as CSSProperties}
    >
      <button className="pendiente-cuerpo" onClick={onAbrir} title={titulo} aria-expanded={detalle ? !!desplegado : undefined}>
        <span className="pendiente-icono">
          <Icono nombre={icono} tam={18} />
        </span>
        <span className="pendiente-texto">
          <span className="pendiente-titulo">{cliente?.nombreComercial ?? 'Cliente'}</span>
          <span className="pendiente-meta">{meta.charAt(0).toUpperCase() + meta.slice(1)}</span>
        </span>
        {detalle && (
          <span className="fila-grupo-flecha">
            <Icono nombre="der" tam={18} />
          </span>
        )}
      </button>
      {children}
      {desplegado && detalle && <div className={`fila-grupo-detalle ${recienDesplegado ? 'entra' : ''}`}>{detalle}</div>}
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
  const recienHecho = useRecienActivado(item.hecho);
  // El tipo de pieza ya lo dice el icono; el de tarea no (todas usan el mismo).
  const tipo = item.clase === 'evento' ? ETIQUETA_TIPO_EVENTO[item.evento.tipo] : null;
  const meta = [item.hora, c?.nombreComercial, tipo].filter(Boolean).join(' · ');

  return (
    <div
      className={`pendiente ${item.hecho ? 'pendiente-hecho' : ''} ${recienHecho ? 'pendiente-celebra' : ''}`}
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
            nombre={item.clase === 'pieza' ? ICONO_TIPO[item.pieza.tipo] : ICONO_EVENTO[item.evento.tipo]}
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
