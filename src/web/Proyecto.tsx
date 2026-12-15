import { useMemo, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Atras } from '../estado/Navegacion';
import type { EstadoProyecto, FechaWeb, ProyectoWeb } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { Icono } from '../componentes/Icono';
import { Menu } from '../componentes/Menu';
import { useConfirmar } from '../componentes/Modal';
import { useAviso } from '../componentes/Avisos';
import { EnlacesDelTexto, TextoConEnlaces } from '../componentes/Enlaces';
import { hoyISO } from '../logica/fechas';
import { cuantoFalta, entregaDe, formatoMinutos, minutosDeHoras, ordenarFechas, suma } from '../logica/web';
import { Inicial } from '../componentes/Equipo';
import { useWeb } from './EstadoWeb';
import { colorDe, diaConMes, EnlaceClienteWeb, FilaTiempo, LineaFechas, useClientesWebPorId, useMiembrosPorId, useProyectosPorId } from './comunesWeb';
import { FormularioProyecto } from './Formularios';
import { BloqueCobroProyecto } from '../cobros/Bloques';
import { cobradoDe, formatoEuros, idCobroProyecto } from '../logica/cobros';
import { ETIQUETA_ESTADO_PROYECTO, ETIQUETA_TIPO_PROYECTO } from './catalogoWeb';
import { AnilloHoras, IconoProyecto, SelectorEstadoProyecto } from './visual';

/**
 * Un proyecto: arriba, el anillo de horas y los pasos (se tocan para cambiar
 * el estado); debajo, sus fechas en una línea de tiempo, el tiempo dedicado
 * y sus notas.
 */
export function PantallaProyecto() {
  const { id } = useParams();
  const { datos } = useDatos();
  const p = datos.proyectos.find((x) => x.id === id);
  if (!p) return <Navigate to="/web/proyectos" replace />;
  return <Proyecto key={p.id} proyecto={p} />;
}

function Proyecto({ proyecto: p }: { proyecto: ProyectoWeb }) {
  const { datos, acciones } = useDatos();
  const { abrirFecha, apuntar, crono, empezarCrono, pararCrono } = useWeb();
  const confirmar = useConfirmar();
  const aviso = useAviso();
  const miembros = useMiembrosPorId();
  const clientes = useClientesWebPorId();
  const proyectos = useProyectosPorId();
  const hoy = hoyISO();
  const [editando, setEditando] = useState<ProyectoWeb | null>(null);
  const [verHechas, setVerHechas] = useState(false);
  const cliente = datos.clientesWeb.find((c) => c.id === p.clienteId);
  const packs = useMemo(() => new Map(datos.packs.map((k) => [k.id, k])), [datos.packs]);

  const fechas = useMemo(() => ordenarFechas(datos.fechasWeb.filter((f) => f.proyectoId === p.id)), [datos.fechasWeb, p.id]);
  const pendientes = fechas.filter((f) => !f.hecho);
  const hechas = fechas.filter((f) => f.hecho);
  const tiempos = useMemo(
    () =>
      datos.tiempos
        .filter((t) => t.proyectoId === p.id)
        .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creadoEn.localeCompare(a.creadoEn)),
    [datos.tiempos, p.id],
  );
  const usados = suma(tiempos);
  const total = p.horasPrevistas === null ? null : minutosDeHoras(p.horasPrevistas);
  const entrega = entregaDe(p.id, datos.fechasWeb);
  const porPersona = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tiempos) if (t.persona) m.set(t.persona, (m.get(t.persona) ?? 0) + t.minutos);
    return [...m].filter(([id]) => miembros.has(id)).sort((a, b) => b[1] - a[1]);
  }, [tiempos, miembros]);
  const cronoAqui = crono?.proyectoId === p.id;

  function cambiarEstado(estado: EstadoProyecto) {
    if (estado === p.estado) return;
    acciones.guardarWeb('proyectos', { ...p, estado });
    aviso(`${ETIQUETA_ESTADO_PROYECTO[estado]}`, 'ok', () => acciones.guardarWeb('proyectos', p));
  }

  async function eliminar() {
    const cobro = datos.cobros.find((x) => x.id === idCobroProyecto(p.id));
    const cobrado = cobro ? cobro.plazos.reduce((n, x) => n + cobradoDe(x), 0) : 0;
    const ok = await confirmar({
      titulo: `¿Eliminar ${p.nombre}?`,
      mensaje: (
        <>
          Se borrarán el proyecto y <b>{fechas.length === 1 ? 'su fecha' : `sus ${fechas.length} fechas`}</b>.
          {tiempos.length > 0 && <> El tiempo apuntado ({formatoMinutos(usados)}) se queda en el cliente, sin proyecto.</>}
          {cobro && (cobrado > 0 ? <> Lo cobrado ({formatoEuros(cobrado)}) se queda en Cobros, como cobro suelto.</> : <> También se quita su cobro.</>)} Esta
          acción no se puede deshacer.
        </>
      ),
      aceptar: 'Eliminar proyecto',
      peligro: true,
    });
    if (!ok) return;
    acciones.eliminarProyecto(p.id);
    aviso(`${p.nombre} eliminado`);
  }

  const marcar = (f: FechaWeb) => acciones.guardarWeb('fechasWeb', { ...f, hecho: !f.hecho });
  const linea = (fs: FechaWeb[]) => (
    <LineaFechas
      fechas={fs}
      clientes={clientes}
      proyectos={proyectos}
      mostrarCliente={false}
      mostrarProyecto={false}
      onMarcar={marcar}
      onAbrir={(f) => abrirFecha({ id: f.id })}
    />
  );

  return (
    <div className="pantalla" style={colorDe(cliente)}>
      <header className="cabecera cabecera-cliente">
        <Atras alternativa="/web/proyectos" />
        <IconoProyecto tipo={p.tipo} tam={44} />
        <div className="cabecera-cliente-nombre">
          <h1>{p.nombre}</h1>
          <span className="tenue pequeno">
            {cliente && <EnlaceClienteWeb cliente={cliente} />}
            <span className="solo-ancho"> · {ETIQUETA_TIPO_PROYECTO[p.tipo]}</span>
          </span>
        </div>
        <div className="cabecera-acciones">
          <button className="boton boton-primario" onClick={() => apuntar({ nuevo: { clienteId: p.clienteId, proyectoId: p.id } })}>
            <Icono nombre="reloj" /> <span className="texto-boton">Apuntar tiempo</span>
          </button>
          <Menu
            opciones={[
              { texto: 'Editar proyecto', icono: 'editar', alPulsar: () => setEditando(p) },
              { texto: 'Eliminar', icono: 'papelera', peligro: true, alPulsar: eliminar },
            ]}
          />
        </div>
      </header>

      <section className="tarjeta panel-proyecto">
        <div className="panel-proyecto-horas">
          <AnilloHoras usados={usados} total={total} tam={84} grosor={3.5} />
          <div className="panel-proyecto-cifras">
            <b>{formatoMinutos(usados)}</b>
            <span className={total !== null && usados > total ? 'pasado' : ''}>
              {total === null
                ? 'apuntadas, sin horas previstas'
                : usados > total
                  ? <>de {formatoMinutos(total)}: <span className="sin-corte">se ha pasado {formatoMinutos(usados - total)}</span></>
                  : <>de {formatoMinutos(total)} previstas · <span className="sin-corte">quedan {formatoMinutos(total - usados)}</span></>}
            </span>
            {entrega && (
              <span className={`panel-proyecto-entrega ${!entrega.hecho && entrega.fecha < hoy ? 'retrasada' : ''}`}>
                <Icono nombre="entrega" tam={15} />
                {entrega.hecho ? 'Entregado el ' : 'Entrega '}
                <b>{entrega.hecho ? diaConMes(entrega.fecha).toLowerCase() : cuantoFalta(entrega.fecha, hoy).toLowerCase()}</b>
                {!entrega.hecho && <> <span className="sin-corte">· {diaConMes(entrega.fecha).toLowerCase()}</span></>}
              </span>
            )}
          </div>
        </div>
        <SelectorEstadoProyecto estado={p.estado} onCambiar={cambiarEstado} />
      </section>

      <div className="web-detalle">
        <section className="tarjeta web-bloque">
          <header className="web-bloque-cabecera">
            <h2>Fechas</h2>
            <button className="boton boton-suave boton-pequeno" onClick={() => abrirFecha({ nueva: { clienteId: p.clienteId, proyectoId: p.id } })}>
              <Icono nombre="mas" tam={16} /> Añadir fecha
            </button>
          </header>
          {fechas.length === 0 ? (
            <p className="tenue pequeno">Sin fechas. Añade la entrega y las revisiones para verlas en el calendario.</p>
          ) : (
            <>
              {pendientes.length > 0 ? linea(pendientes) : <p className="tenue pequeno">Todo hecho.</p>}
              {hechas.length > 0 && (
                <button className="boton boton-suave boton-pequeno hoy-ver-mas" onClick={() => setVerHechas((v) => !v)}>
                  {verHechas ? 'Ocultar las hechas' : `Ver las hechas (${hechas.length})`}
                </button>
              )}
              {verHechas && linea(hechas)}
            </>
          )}
        </section>

        <section className="tarjeta web-bloque">
          <header className="web-bloque-cabecera">
            <h2>Tiempo</h2>
            <div className="web-bloque-botones">
              <button
                className={`boton boton-pequeno ${cronoAqui ? 'boton-crono-activo' : 'boton-suave'}`}
                onClick={() => (cronoAqui ? pararCrono() : empezarCrono({ clienteId: p.clienteId, proyectoId: p.id }))}
                disabled={!!crono && !cronoAqui}
                title={crono && !cronoAqui ? 'Ya hay un cronómetro en marcha' : cronoAqui ? 'Parar y apuntar' : 'Empezar el cronómetro'}
              >
                <Icono nombre={cronoAqui ? 'parar' : 'cronometro'} tam={16} /> {cronoAqui ? 'Parar' : 'Cronómetro'}
              </button>
              <button className="boton boton-suave boton-pequeno" onClick={() => apuntar({ nuevo: { clienteId: p.clienteId, proyectoId: p.id } })}>
                <Icono nombre="mas" tam={16} /> Apuntar
              </button>
            </div>
          </header>
          {porPersona.length > 1 && (
            <div className="tiempo-personas">
              {porPersona.map(([id, min]) => (
                <span key={id} className="tiempo-persona">
                  <Inicial miembro={miembros.get(id)!} /> {formatoMinutos(min)}
                </span>
              ))}
            </div>
          )}
          {tiempos.length === 0 ? (
            <p className="tenue pequeno">Aún no hay tiempo apuntado.</p>
          ) : (
            <div className="lista-tiempos">
              {tiempos.map((t) => (
                <FilaTiempo
                  key={t.id}
                  registro={t}
                  cliente={cliente}
                  pack={t.packId ? packs.get(t.packId) : undefined}
                  mostrarCliente={false}
                  miembro={t.persona ? miembros.get(t.persona) : undefined}
                  onAbrir={() => apuntar({ id: t.id })}
                />
              ))}
            </div>
          )}
        </section>

        <BloqueCobroProyecto proyectoId={p.id} onPonerPrecio={() => setEditando(p)} />

        <section className="tarjeta web-bloque web-bloque-ancho">
          <header className="web-bloque-cabecera">
            <h2>Notas y enlaces</h2>
            <button className="boton boton-suave boton-pequeno" onClick={() => setEditando(p)}>
              <Icono nombre="editar" tam={16} /> Editar
            </button>
          </header>
          {p.enlaces.trim() && <EnlacesDelTexto texto={p.enlaces} />}
          {p.notas.trim() ? (
            <p className="texto-notas">
              <TextoConEnlaces texto={p.notas} />
            </p>
          ) : (
            !p.enlaces.trim() && <p className="tenue pequeno">Sin notas. Apunta aquí qué incluye, qué falta del cliente…</p>
          )}
        </section>
      </div>

      <FormularioProyecto proyecto={editando} onCerrar={() => setEditando(null)} />
    </div>
  );
}
