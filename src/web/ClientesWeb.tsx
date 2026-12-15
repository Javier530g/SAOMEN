import { useMemo, useState } from 'react';
import { Atras, useIr, usePorSesion } from '../estado/Navegacion';
import type { ClienteWeb } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { Icono } from '../componentes/Icono';
import { Menu } from '../componentes/Menu';
import { useConfirmar } from '../componentes/Modal';
import { useAviso } from '../componentes/Avisos';
import { Vacio } from '../componentes/comunes';
import { hoyISO } from '../logica/fechas';
import { normalizar } from '../logica/util';
import { formatoMinutos, ordenarFechas, packPorDefecto, proyectoAbierto, suma } from '../logica/web';
import { ChipFecha, colorDe, TextoBateria, useEstadosPacks, useProyectosPorId } from './comunesWeb';
import { Bateria, Monograma } from './visual';
import { FormularioClienteWeb, nuevoClienteWeb } from './Formularios';
import { cobradoDe, formatoEuros } from '../logica/cobros';

/** Clientes de la parte web. */
export function PantallaClientesWeb() {
  const { datos } = useDatos();
  const ir = useIr();
  const packs = useEstadosPacks();
  const proyectos = useProyectosPorId();
  const { archivar, eliminar } = useAccionesClienteWeb();
  const [editando, setEditando] = useState<ClienteWeb | null>(null);
  const [verArchivados, setVerArchivados] = usePorSesion('web:clientes:archivados', false);
  const [busqueda, setBusqueda] = usePorSesion('web:clientes:busqueda', '');
  const hoy = hoyISO();

  const archivados = datos.clientesWeb.filter((c) => !c.activo).length;
  const lista = useMemo(() => {
    const q = normalizar(busqueda);
    return datos.clientesWeb
      .filter((c) => c.activo !== verArchivados)
      .filter((c) => !q || normalizar(`${c.nombre} ${c.sector}`).includes(q))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [datos.clientesWeb, verArchivados, busqueda]);
  const nuevo = () => setEditando(nuevoClienteWeb(datos.clientesWeb.length));

  return (
    <div className="pantalla">
      <header className="cabecera">
        <Atras />
        <h1>Clientes web</h1>
      </header>

      {datos.clientesWeb.length > 0 && (
        <div className="barra-herramientas barra-clientes">
          <div className="buscador">
            <Icono nombre="buscar" tam={18} />
            <input type="search" placeholder="Buscar cliente" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </div>
          <button className="boton boton-primario" onClick={nuevo}>
            <Icono nombre="mas" /> Nuevo cliente
          </button>
          {(archivados > 0 || verArchivados) && (
            <div className="segmentado">
              <button className={!verArchivados ? 'activo' : ''} onClick={() => setVerArchivados(false)}>
                Activos
              </button>
              <button className={verArchivados ? 'activo' : ''} onClick={() => setVerArchivados(true)}>
                Archivados ({archivados})
              </button>
            </div>
          )}
        </div>
      )}

      {datos.clientesWeb.length === 0 ? (
        <Vacio titulo="Sin clientes web todavía" icono="clientes">
          <button className="boton boton-primario" onClick={nuevo}>
            <Icono nombre="mas" /> Nuevo cliente web
          </button>
        </Vacio>
      ) : lista.length === 0 ? (
        <p className="tenue centrado">No hay clientes {verArchivados ? 'archivados' : 'activos'} que coincidan.</p>
      ) : (
        <div className="rejilla-tarjetas">
          {lista.map((c) => {
            const abiertos = datos.proyectos.filter((p) => p.clienteId === c.id && proyectoAbierto(p.estado)).length;
            const suyos = datos.packs.filter((k) => k.clienteId === c.id).sort((a, b) => b.compradoEn.localeCompare(a.compradoEn));
            const pack = packPorDefecto(c.id, suyos, datos.tiempos, hoy) ?? suyos[0];
            const mes = suma(datos.tiempos.filter((t) => t.clienteId === c.id && t.fecha.slice(0, 7) === hoy.slice(0, 7)));
            const proxima = ordenarFechas(datos.fechasWeb.filter((f) => f.clienteId === c.id && !f.hecho))[0];
            const estado = pack ? packs.get(pack.id)! : null;
            return (
              <article key={c.id} className="tarjeta tarjeta-cliente-web" style={colorDe(c)} onClick={() => ir(`/web/clientes/${c.id}`)}>
                <div className="tarjeta-cliente-web-cabecera">
                  <Monograma cliente={c} tam={46} />
                  <div className="tarjeta-cliente-web-nombre">
                    <h2>{c.nombre}</h2>
                    <span className="tenue">{c.sector || 'Cliente web'}</span>
                  </div>
                  <Menu
                    opciones={[
                      { texto: 'Editar', icono: 'editar', alPulsar: () => setEditando(c) },
                      { texto: c.activo ? 'Archivar' : 'Reactivar', icono: 'archivo', alPulsar: () => archivar(c) },
                      { texto: 'Eliminar', icono: 'papelera', peligro: true, alPulsar: () => eliminar(c) },
                    ]}
                  />
                </div>
                <div className="datos-cliente-web">
                  <span>
                    <Icono nombre="navegador" tam={16} />
                    <b>{abiertos}</b> {abiertos === 1 ? 'proyecto abierto' : 'proyectos abiertos'}
                  </span>
                  <span>
                    <Icono nombre="reloj" tam={16} />
                    <b>{mes ? formatoMinutos(mes) : '0 h'}</b> este mes
                  </span>
                </div>
                {proxima && (
                  <div className="tarjeta-proyecto-fechas">
                    <ChipFecha fecha={proxima} hoy={hoy} proyecto={proxima.proyectoId ? proyectos.get(proxima.proyectoId) : undefined} />
                  </div>
                )}
                {pack && estado ? (
                  <div className={`tarjeta-cliente-web-pack nivel-${estado.nivel}`}>
                    <Bateria estado={estado} />
                    <span className="tarjeta-cliente-web-pack-nombre">{pack.nombre}</span>
                    <TextoBateria estado={estado} />
                  </div>
                ) : (
                  <div className="tarjeta-cliente-web-pack sin-pack">
                    <Icono nombre="bateria" tam={20} />
                    <span className="tarjeta-cliente-web-pack-nombre">Sin pack de horas</span>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <FormularioClienteWeb cliente={editando} onCerrar={() => setEditando(null)} onCreado={(c) => ir(`/web/clientes/${c.id}`)} />
    </div>
  );
}

/** Archivar y eliminar un cliente web (desde la lista y desde su página). */
export function useAccionesClienteWeb() {
  const { datos, acciones } = useDatos();
  const confirmar = useConfirmar();
  const aviso = useAviso();

  function archivar(c: ClienteWeb) {
    acciones.guardarWeb('clientesWeb', { ...c, activo: !c.activo });
    aviso(c.activo ? `${c.nombre} archivado` : `${c.nombre} reactivado`, 'ok', () => acciones.guardarWeb('clientesWeb', c));
  }

  async function eliminar(c: ClienteWeb): Promise<boolean> {
    const n = (xs: { clienteId: string }[]) => xs.filter((x) => x.clienteId === c.id).length;
    const proyectos = n(datos.proyectos);
    const packs = n(datos.packs);
    const minutos = suma(datos.tiempos.filter((t) => t.clienteId === c.id));
    const cobros = datos.cobros.filter((x) => x.parte === 'web' && x.clienteId === c.id);
    const cobrado = cobros.reduce((n, x) => n + x.plazos.reduce((m, p) => m + cobradoDe(p), 0), 0);
    const partes = [
      proyectos > 0 && (proyectos === 1 ? 'su proyecto' : `sus ${proyectos} proyectos`),
      n(datos.fechasWeb) > 0 && 'sus fechas',
      packs > 0 && (packs === 1 ? 'su pack de horas' : `sus ${packs} packs de horas`),
      minutos > 0 && `todo el tiempo apuntado (${formatoMinutos(minutos)})`,
      cobros.length > 0 && `sus cobros${cobrado > 0 ? ` (con ${formatoEuros(cobrado)} cobrados apuntados)` : ''}`,
    ].filter(Boolean);
    const ok = await confirmar({
      titulo: `¿Eliminar ${c.nombre}?`,
      mensaje: (
        <>
          Se borrará el cliente{partes.length ? <>, <b>{partes.join(', ')}</b></> : null}. Esta acción no se puede deshacer.
          <br />
          Si solo quieres ocultarlo, usa <b>Archivar</b>.
        </>
      ),
      aceptar: 'Eliminar definitivamente',
      peligro: true,
    });
    if (!ok) return false;
    acciones.eliminarClienteWeb(c.id);
    aviso(`${c.nombre} eliminado`);
    return true;
  }

  return { archivar, eliminar };
}
