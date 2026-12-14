import { useMemo, useState, type DragEvent } from 'react';
import { Atras, useIr, usePorSesion } from '../estado/Navegacion';
import type { EstadoProyecto, ProyectoWeb } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { Icono } from '../componentes/Icono';
import { Vacio } from '../componentes/comunes';
import { useAviso } from '../componentes/Avisos';
import { useMedia } from '../componentes/useMedia';
import { normalizar } from '../logica/util';
import { proyectoAbierto } from '../logica/web';
import { TarjetaProyecto, TIPO_ARRASTRE_PROYECTO, useClientesWebPorId } from './comunesWeb';
import { FormularioClienteWeb, FormularioProyecto, nuevoClienteWeb, nuevoProyecto } from './Formularios';
import { ETIQUETA_ESTADO_PROYECTO, ORDEN_ESTADO_PROYECTO } from './catalogoWeb';

/** Columnas del tablero, en el orden en que avanza un proyecto (la de pausados, solo si hay). */
const COLUMNAS: EstadoProyecto[] = ['propuesta', 'en-curso', 'revision', 'pausado'];

/**
 * Todos los proyectos web. En el escritorio, un tablero con una columna por
 * estado: se arrastra una tarjeta a otra columna para cambiarle el estado. En
 * el móvil, la lista con pastillas para ver solo los de un estado.
 */
export function PantallaProyectos() {
  const { datos, acciones } = useDatos();
  const ir = useIr();
  const aviso = useAviso();
  const clientes = useClientesWebPorId();
  const tablero = useMedia('(min-width: 1100px) and (hover: hover) and (pointer: fine)');
  const [editando, setEditando] = useState<ProyectoWeb | null>(null);
  const [clienteNuevo, setClienteNuevo] = useState<ReturnType<typeof nuevoClienteWeb> | null>(null);
  const [verEntregados, setVerEntregados] = usePorSesion('web:proyectos:entregados', false);
  const [busqueda, setBusqueda] = usePorSesion('web:proyectos:busqueda', '');
  const [filtro, setFiltro] = usePorSesion<EstadoProyecto | ''>('web:proyectos:estado', '');
  const [sobre, setSobre] = useState<EstadoProyecto | null>(null);

  const entregados = datos.proyectos.filter((p) => !proyectoAbierto(p.estado)).length;
  const lista = useMemo(() => {
    const q = normalizar(busqueda);
    return datos.proyectos
      .filter((p) => proyectoAbierto(p.estado) !== verEntregados)
      .filter((p) => !q || normalizar(`${p.nombre} ${clientes.get(p.clienteId)?.nombre ?? ''}`).includes(q))
      .sort((a, b) => b.actualizadoEn.localeCompare(a.actualizadoEn));
  }, [datos.proyectos, verEntregados, busqueda, clientes]);
  const porEstado = (e: EstadoProyecto) => lista.filter((p) => p.estado === e);
  const grupos = ORDEN_ESTADO_PROYECTO.map((estado) => ({ estado, proyectos: porEstado(estado) })).filter((g) => g.proyectos.length > 0);
  // Si el estado elegido se ha quedado sin proyectos, se ven todos.
  const elegido = filtro && grupos.some((g) => g.estado === filtro) ? filtro : '';

  const activos = datos.clientesWeb.filter((c) => c.activo);
  const nuevo = () => setEditando(nuevoProyecto(activos.length === 1 ? activos[0].id : ''));
  const tarjeta = (p: ProyectoWeb, arrastrable = false) => (
    <TarjetaProyecto
      key={p.id}
      proyecto={p}
      cliente={clientes.get(p.clienteId)}
      fechas={datos.fechasWeb}
      tiempos={datos.tiempos}
      arrastrable={arrastrable}
      onAbrir={() => ir(`/web/proyectos/${p.id}`)}
    />
  );

  function soltar(e: DragEvent, estado: EstadoProyecto) {
    e.preventDefault();
    setSobre(null);
    const p = datos.proyectos.find((x) => x.id === e.dataTransfer.getData(TIPO_ARRASTRE_PROYECTO));
    if (!p || p.estado === estado) return;
    acciones.guardarWeb('proyectos', { ...p, estado });
    aviso(`${p.nombre}: ${ETIQUETA_ESTADO_PROYECTO[estado].toLowerCase()}`, 'ok', () => acciones.guardarWeb('proyectos', p));
  }

  return (
    <div className="pantalla">
      <header className="cabecera">
        <Atras />
        <h1>Proyectos</h1>
      </header>

      {datos.clientesWeb.length === 0 ? (
        <Vacio titulo="Primero, un cliente web" icono="navegador">
          <p className="tenue">Cada proyecto es de un cliente: una web, una tienda online, una landing…</p>
          <button className="boton boton-primario" onClick={() => setClienteNuevo(nuevoClienteWeb(0))}>
            <Icono nombre="mas" /> Nuevo cliente web
          </button>
        </Vacio>
      ) : datos.proyectos.length === 0 ? (
        <Vacio titulo="Sin proyectos todavía" icono="navegador">
          <button className="boton boton-primario" onClick={nuevo}>
            <Icono nombre="mas" /> Nuevo proyecto
          </button>
        </Vacio>
      ) : (
        <>
          <div className="barra-herramientas barra-clientes">
            <div className="buscador">
              <Icono nombre="buscar" tam={18} />
              <input type="search" placeholder="Buscar proyecto o cliente" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            </div>
            <button className="boton boton-primario" onClick={nuevo}>
              <Icono nombre="mas" /> Nuevo proyecto
            </button>
            {(entregados > 0 || verEntregados) && (
              <div className="segmentado">
                <button className={!verEntregados ? 'activo' : ''} onClick={() => setVerEntregados(false)}>
                  Abiertos
                </button>
                <button className={verEntregados ? 'activo' : ''} onClick={() => setVerEntregados(true)}>
                  Entregados ({entregados})
                </button>
              </div>
            )}
          </div>

          {tablero && !verEntregados ? (
            <div className="tablero-proyectos">
              {COLUMNAS.filter((e) => e !== 'pausado' || porEstado(e).length > 0).map((estado) => {
                const suyos = porEstado(estado);
                return (
                  <section
                    key={estado}
                    className={`columna-proyectos proyecto-${estado} ${sobre === estado ? 'sobre' : ''}`}
                    onDragOver={(e) => {
                      if (!e.dataTransfer.types.includes(TIPO_ARRASTRE_PROYECTO)) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (sobre !== estado) setSobre(estado);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(null);
                    }}
                    onDrop={(e) => soltar(e, estado)}
                    aria-label={ETIQUETA_ESTADO_PROYECTO[estado]}
                  >
                    <h2 className="columna-proyectos-titulo">
                      <span className="estado-proyecto-punto" />
                      {ETIQUETA_ESTADO_PROYECTO[estado]}
                      <span className="hoy-cuenta">{suyos.length}</span>
                    </h2>
                    <div className="columna-proyectos-lista">
                      {suyos.map((p) => tarjeta(p, true))}
                      {suyos.length === 0 && <p className="columna-proyectos-vacia">Arrastra aquí un proyecto</p>}
                    </div>
                  </section>
                );
              })}
              <section
                className={`columna-proyectos columna-entregar proyecto-entregado ${sobre === 'entregado' ? 'sobre' : ''}`}
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes(TIPO_ARRASTRE_PROYECTO)) return;
                  e.preventDefault();
                  if (sobre !== 'entregado') setSobre('entregado');
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(null);
                }}
                onDrop={(e) => soltar(e, 'entregado')}
                aria-label="Entregado"
              >
                <Icono nombre="check" tam={22} />
                <span>Suelta aquí lo entregado</span>
              </section>
            </div>
          ) : grupos.length === 0 ? (
            <p className="tenue centrado">No hay proyectos {verEntregados ? 'entregados' : 'abiertos'} que coincidan.</p>
          ) : (
            <>
              {!verEntregados && grupos.length > 1 && (
                <div className="chips-filtro filtro-estados" role="radiogroup" aria-label="Ver por estado">
                  <button role="radio" aria-checked={!elegido} className={`chip-filtro ${!elegido ? 'activo' : ''}`} onClick={() => setFiltro('')}>
                    Todos <span className="chip-cuenta">{lista.length}</span>
                  </button>
                  {grupos.map((g) => (
                    <button
                      key={g.estado}
                      role="radio"
                      aria-checked={elegido === g.estado}
                      className={`chip-filtro proyecto-${g.estado} ${elegido === g.estado ? 'activo' : ''}`}
                      onClick={() => setFiltro(elegido === g.estado ? '' : g.estado)}
                    >
                      <span className="estado-proyecto-punto" />
                      {ETIQUETA_ESTADO_PROYECTO[g.estado]} <span className="chip-cuenta">{g.proyectos.length}</span>
                    </button>
                  ))}
                </div>
              )}
              {grupos
                .filter((g) => !elegido || g.estado === elegido)
                .map((g) => (
                  <section key={g.estado} className={`grupo-proyectos proyecto-${g.estado}`}>
                    {!verEntregados && (
                      <h2 className="grupo-titulo">
                        <span className="estado-proyecto-punto" />
                        {ETIQUETA_ESTADO_PROYECTO[g.estado]} <span className="hoy-cuenta">{g.proyectos.length}</span>
                      </h2>
                    )}
                    <div className="rejilla-tarjetas rejilla-proyectos">{g.proyectos.map((p) => tarjeta(p))}</div>
                  </section>
                ))}
            </>
          )}
        </>
      )}

      <FormularioProyecto proyecto={editando} onCerrar={() => setEditando(null)} onCreado={(p) => ir(`/web/proyectos/${p.id}`)} />
      <FormularioClienteWeb cliente={clienteNuevo} onCerrar={() => setClienteNuevo(null)} onCreado={(c) => ir(`/web/clientes/${c.id}`)} />
    </div>
  );
}
