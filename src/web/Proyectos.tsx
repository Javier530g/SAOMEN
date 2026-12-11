import { useMemo, useState } from 'react';
import { Atras, useIr, usePorSesion } from '../estado/Navegacion';
import type { ProyectoWeb } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { Icono } from '../componentes/Icono';
import { Vacio } from '../componentes/comunes';
import { normalizar } from '../logica/util';
import { proyectoAbierto } from '../logica/web';
import { TarjetaProyecto, useClientesWebPorId } from './comunesWeb';
import { FormularioClienteWeb, FormularioProyecto, nuevoClienteWeb, nuevoProyecto } from './Formularios';
import { ETIQUETA_ESTADO_PROYECTO, ORDEN_ESTADO_PROYECTO } from './catalogoWeb';

/** Todos los proyectos web, agrupados por estado. */
export function PantallaProyectos() {
  const { datos } = useDatos();
  const ir = useIr();
  const clientes = useClientesWebPorId();
  const [editando, setEditando] = useState<ProyectoWeb | null>(null);
  const [clienteNuevo, setClienteNuevo] = useState<ReturnType<typeof nuevoClienteWeb> | null>(null);
  const [verEntregados, setVerEntregados] = usePorSesion('web:proyectos:entregados', false);
  const [busqueda, setBusqueda] = usePorSesion('web:proyectos:busqueda', '');

  const entregados = datos.proyectos.filter((p) => !proyectoAbierto(p.estado)).length;
  const grupos = useMemo(() => {
    const q = normalizar(busqueda);
    const lista = datos.proyectos
      .filter((p) => proyectoAbierto(p.estado) !== verEntregados)
      .filter((p) => !q || normalizar(`${p.nombre} ${clientes.get(p.clienteId)?.nombre ?? ''}`).includes(q))
      .sort((a, b) => b.actualizadoEn.localeCompare(a.actualizadoEn));
    return ORDEN_ESTADO_PROYECTO.map((estado) => ({ estado, proyectos: lista.filter((p) => p.estado === estado) })).filter(
      (g) => g.proyectos.length > 0,
    );
  }, [datos.proyectos, verEntregados, busqueda, clientes]);

  const activos = datos.clientesWeb.filter((c) => c.activo);
  const nuevo = () => setEditando(nuevoProyecto(activos.length === 1 ? activos[0].id : ''));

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
          {grupos.length === 0 ? (
            <p className="tenue centrado">No hay proyectos {verEntregados ? 'entregados' : 'abiertos'} que coincidan.</p>
          ) : (
            grupos.map((g) => (
              <section key={g.estado} className="grupo-proyectos">
                {!verEntregados && (
                  <h2 className="grupo-titulo">
                    {ETIQUETA_ESTADO_PROYECTO[g.estado]} <span className="hoy-cuenta">{g.proyectos.length}</span>
                  </h2>
                )}
                <div className="rejilla-tarjetas rejilla-proyectos">
                  {g.proyectos.map((p) => (
                    <TarjetaProyecto
                      key={p.id}
                      proyecto={p}
                      cliente={clientes.get(p.clienteId)}
                      fechas={datos.fechasWeb}
                      tiempos={datos.tiempos}
                      onAbrir={() => ir(`/web/proyectos/${p.id}`)}
                    />
                  ))}
                </div>
              </section>
            ))
          )}
        </>
      )}

      <FormularioProyecto proyecto={editando} onCerrar={() => setEditando(null)} onCreado={(p) => ir(`/web/proyectos/${p.id}`)} />
      <FormularioClienteWeb cliente={clienteNuevo} onCerrar={() => setClienteNuevo(null)} onCreado={(c) => ir(`/web/clientes/${c.id}`)} />
    </div>
  );
}
