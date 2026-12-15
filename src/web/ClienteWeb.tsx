import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Atras, CON_ATRAS, useIr } from '../estado/Navegacion';
import type { ClienteWeb, PackHoras, ProyectoWeb } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { Icono } from '../componentes/Icono';
import { Menu } from '../componentes/Menu';
import { useConfirmar } from '../componentes/Modal';
import { useAviso } from '../componentes/Avisos';
import { TextoConEnlaces } from '../componentes/Enlaces';
import { nombreMesCapital } from '../logica/fechas';
import { formatoMinutos, ordenarFechas, proyectoAbierto, suma } from '../logica/web';
import { useWeb } from './EstadoWeb';
import {
  colorDe,
  diaConMes,
  FilaTiempo,
  LineaFechas,
  TarjetaProyecto,
  TextoBateria,
  useClientesWebPorId,
  useEstadosPacks,
  useMiembrosPorId,
  useProyectosPorId,
} from './comunesWeb';
import { Bateria, Monograma } from './visual';
import { FormularioClienteWeb, FormularioPack, FormularioProyecto, nuevoPack, nuevoProyecto } from './Formularios';
import { BloqueCobrosCliente } from '../cobros/Bloques';
import { cobradoDe, formatoEuros, idCobroPack } from '../logica/cobros';
import { useAccionesClienteWeb } from './ClientesWeb';
import { ORDEN_ESTADO_PROYECTO } from './catalogoWeb';

/** Meses de tiempo que se ven antes de «Ver más». */
const MESES_VISIBLES = 2;

/** Un cliente web: sus proyectos, packs de horas, fechas, tiempo y notas. */
export function PantallaClienteWeb() {
  const { id } = useParams();
  const { datos } = useDatos();
  const c = datos.clientesWeb.find((x) => x.id === id);
  if (!c) return <Navigate to="/web/clientes" replace />;
  return <Cliente key={c.id} cliente={c} />;
}

function Cliente({ cliente: c }: { cliente: ClienteWeb }) {
  const { datos, acciones } = useDatos();
  const { abrirFecha, apuntar, crono, empezarCrono, pararCrono } = useWeb();
  const ir = useIr();
  const navigate = useNavigate();
  const confirmar = useConfirmar();
  const aviso = useAviso();
  const miembros = useMiembrosPorId();
  const proyectosPorId = useProyectosPorId();
  const clientesPorId = useClientesWebPorId();
  const estados = useEstadosPacks();
  const { archivar, eliminar } = useAccionesClienteWeb();
  const [editando, setEditando] = useState<ClienteWeb | null>(null);
  const [proyecto, setProyecto] = useState<ProyectoWeb | null>(null);
  const [pack, setPack] = useState<PackHoras | null>(null);
  const [verEntregados, setVerEntregados] = useState(false);
  const [todosLosMeses, setTodosLosMeses] = useState(false);
  const redes = c.clienteRedesId ? datos.clientes.find((x) => x.id === c.clienteRedesId) : undefined;

  const proyectos = useMemo(
    () =>
      datos.proyectos
        .filter((p) => p.clienteId === c.id)
        .sort(
          (a, b) =>
            ORDEN_ESTADO_PROYECTO.indexOf(a.estado) - ORDEN_ESTADO_PROYECTO.indexOf(b.estado) ||
            b.actualizadoEn.localeCompare(a.actualizadoEn),
        ),
    [datos.proyectos, c.id],
  );
  const abiertos = proyectos.filter((p) => proyectoAbierto(p.estado));
  const entregados = proyectos.filter((p) => !proyectoAbierto(p.estado));
  const packs = useMemo(
    () => datos.packs.filter((k) => k.clienteId === c.id).sort((a, b) => b.compradoEn.localeCompare(a.compradoEn)),
    [datos.packs, c.id],
  );
  const fechas = useMemo(() => ordenarFechas(datos.fechasWeb.filter((f) => f.clienteId === c.id && !f.hecho)), [datos.fechasWeb, c.id]);
  const meses = useMemo(() => {
    const porMes = new Map<string, typeof datos.tiempos>();
    const suyos = datos.tiempos
      .filter((t) => t.clienteId === c.id)
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creadoEn.localeCompare(a.creadoEn));
    for (const t of suyos) porMes.set(t.fecha.slice(0, 7), [...(porMes.get(t.fecha.slice(0, 7)) ?? []), t]);
    return [...porMes];
  }, [datos.tiempos, c.id]);
  const cronoAqui = !!crono && crono.clienteId === c.id && !crono.proyectoId;

  async function borrarPack(k: PackHoras) {
    const usados = suma(datos.tiempos.filter((t) => t.packId === k.id));
    const cobro = datos.cobros.find((x) => x.id === idCobroPack(k.id));
    const cobrado = cobro ? cobro.plazos.reduce((n, x) => n + cobradoDe(x), 0) : 0;
    const textos = [
      usados && `El tiempo descontado (${formatoMinutos(usados)}) se queda apuntado, sin pack.`,
      cobro && (cobrado > 0 ? `Lo cobrado (${formatoEuros(cobrado)}) se queda en Cobros, como cobro suelto.` : 'También se quita su cobro.'),
    ].filter(Boolean);
    const ok = await confirmar({
      titulo: `¿Eliminar ${k.nombre}?`,
      mensaje: textos.length ? textos.join(' ') : undefined,
      aceptar: 'Eliminar pack',
      peligro: true,
    });
    if (!ok) return;
    const tiempos = datos.tiempos.filter((t) => t.packId === k.id);
    acciones.eliminarWeb('packs', [k.id]);
    for (const t of tiempos) acciones.guardarWeb('tiempos', { ...t, packId: null });
    aviso('Pack eliminado');
  }

  return (
    <div className="pantalla" style={colorDe(c)}>
      <header className="cabecera cabecera-cliente">
        <Atras alternativa="/web/clientes" />
        <Monograma cliente={c} tam={46} />
        <div className="cabecera-cliente-nombre">
          <h1>{c.nombre}</h1>
          <span className="tenue pequeno">
            {[c.sector, !c.activo && 'Archivado'].filter(Boolean).join(' · ') || 'Cliente web'}
            {redes && (
              <>
                {' · '}
                <Link to={`/clientes/${redes.id}`} state={CON_ATRAS} className="enlace-redes">
                  También en redes
                </Link>
              </>
            )}
          </span>
        </div>
        <div className="cabecera-acciones">
          <button className="boton boton-primario" onClick={() => apuntar({ nuevo: { clienteId: c.id } })}>
            <Icono nombre="reloj" /> <span className="texto-boton">Apuntar tiempo</span>
          </button>
          <Menu
            opciones={[
              { texto: 'Editar cliente', icono: 'editar', alPulsar: () => setEditando(c) },
              { texto: c.activo ? 'Archivar' : 'Reactivar', icono: 'archivo', alPulsar: () => archivar(c) },
              {
                texto: 'Eliminar',
                icono: 'papelera',
                peligro: true,
                alPulsar: async () => {
                  if (await eliminar(c)) navigate('/web/clientes', { replace: true });
                },
              },
            ]}
          />
        </div>
      </header>

      <div className="web-detalle">
        <section className="web-bloque web-bloque-ancho web-bloque-suelto">
          <header className="web-bloque-cabecera">
            <h2>Proyectos</h2>
            <button className="boton boton-suave boton-pequeno" onClick={() => setProyecto(nuevoProyecto(c.id))}>
              <Icono nombre="mas" tam={16} /> Nuevo proyecto
            </button>
          </header>
          {proyectos.length === 0 ? (
            <p className="tenue pequeno">Sin proyectos.</p>
          ) : (
            <>
              <div className="rejilla-tarjetas rejilla-proyectos">
                {(verEntregados ? proyectos : abiertos).map((p) => (
                  <TarjetaProyecto
                    key={p.id}
                    proyecto={p}
                    cliente={c}
                    mostrarCliente={false}
                    fechas={datos.fechasWeb}
                    tiempos={datos.tiempos}
                    onAbrir={() => ir(`/web/proyectos/${p.id}`)}
                  />
                ))}
              </div>
              {entregados.length > 0 && (
                <button className="boton boton-suave boton-pequeno hoy-ver-mas" onClick={() => setVerEntregados((v) => !v)}>
                  {verEntregados ? 'Ocultar los entregados' : `Ver los entregados (${entregados.length})`}
                </button>
              )}
            </>
          )}
        </section>

        <BloqueCobrosCliente parte="web" clienteId={c.id} />

        <section className="tarjeta web-bloque">
          <header className="web-bloque-cabecera">
            <h2>Packs de horas</h2>
            <button className="boton boton-suave boton-pequeno" onClick={() => setPack(nuevoPack(c.id))}>
              <Icono nombre="mas" tam={16} /> Nuevo pack
            </button>
          </header>
          {packs.length === 0 ? (
            <p className="tenue pequeno">Sin packs. Si contrata horas para retoques, añádelas aquí y se irán descontando.</p>
          ) : (
            packs.map((k) => {
              const e = estados.get(k.id)!;
              return (
                <div key={k.id} className={`pack nivel-${e.nivel}`}>
                  <div className="pack-cabecera">
                    <Bateria estado={e} grande />
                    <div className="pack-nombre">
                      <b>{k.nombre}</b>
                      <span className="tenue pequeno">
                        Desde el {diaConMes(k.compradoEn).toLowerCase()}
                        {k.caducaEn && ` · caduca el ${diaConMes(k.caducaEn).toLowerCase()}`}
                      </span>
                    </div>
                    <TextoBateria estado={e} />
                    <Menu
                      opciones={[
                        { texto: 'Editar pack', icono: 'editar', alPulsar: () => setPack(k) },
                        { texto: 'Eliminar', icono: 'papelera', peligro: true, alPulsar: () => borrarPack(k) },
                      ]}
                    />
                  </div>
                  {k.notas.trim() && <p className="tenue pequeno">{k.notas}</p>}
                </div>
              );
            })
          )}
        </section>

        <section className="tarjeta web-bloque">
          <header className="web-bloque-cabecera">
            <h2>Próximas fechas</h2>
            <button className="boton boton-suave boton-pequeno" onClick={() => abrirFecha({ nueva: { clienteId: c.id } })}>
              <Icono nombre="mas" tam={16} /> Añadir fecha
            </button>
          </header>
          {fechas.length === 0 ? (
            <p className="tenue pequeno">Nada pendiente.</p>
          ) : (
            <LineaFechas
              fechas={fechas}
              clientes={clientesPorId}
              proyectos={proyectosPorId}
              mostrarCliente={false}
              onMarcar={(f) => acciones.guardarWeb('fechasWeb', { ...f, hecho: !f.hecho })}
              onAbrir={(f) => abrirFecha({ id: f.id })}
            />
          )}
        </section>

        <section className="tarjeta web-bloque">
          <header className="web-bloque-cabecera">
            <h2>Tiempo</h2>
            <div className="web-bloque-botones">
              <button
                className={`boton boton-pequeno ${cronoAqui ? 'boton-crono-activo' : 'boton-suave'}`}
                onClick={() => (cronoAqui ? pararCrono() : empezarCrono({ clienteId: c.id }))}
                disabled={!!crono && !cronoAqui}
                title={crono && !cronoAqui ? 'Ya hay un cronómetro en marcha' : cronoAqui ? 'Parar y apuntar' : 'Empezar el cronómetro'}
              >
                <Icono nombre={cronoAqui ? 'parar' : 'cronometro'} tam={16} /> {cronoAqui ? 'Parar' : 'Cronómetro'}
              </button>
              <button className="boton boton-suave boton-pequeno" onClick={() => apuntar({ nuevo: { clienteId: c.id } })}>
                <Icono nombre="mas" tam={16} /> Apuntar
              </button>
            </div>
          </header>
          {meses.length === 0 ? (
            <p className="tenue pequeno">Aún no hay tiempo apuntado.</p>
          ) : (
            <>
              {(todosLosMeses ? meses : meses.slice(0, MESES_VISIBLES)).map(([mes, ts]) => (
                <div key={mes} className="tiempo-mes">
                  <h3>
                    {nombreMesCapital(mes)} <span className="hoy-cuenta">{formatoMinutos(suma(ts))}</span>
                  </h3>
                  <div className="lista-tiempos">
                    {ts.map((t) => (
                      <FilaTiempo
                        key={t.id}
                        registro={t}
                        cliente={c}
                        proyecto={t.proyectoId ? proyectosPorId.get(t.proyectoId) : undefined}
                        pack={t.packId ? datos.packs.find((k) => k.id === t.packId) : undefined}
                        mostrarCliente={false}
                        miembro={t.persona ? miembros.get(t.persona) : undefined}
                        onAbrir={() => apuntar({ id: t.id })}
                      />
                    ))}
                  </div>
                </div>
              ))}
              {meses.length > MESES_VISIBLES && (
                <button className="boton boton-suave boton-pequeno hoy-ver-mas" onClick={() => setTodosLosMeses((v) => !v)}>
                  {todosLosMeses ? 'Ver menos' : `Ver los meses anteriores (${meses.length - MESES_VISIBLES})`}
                </button>
              )}
            </>
          )}
        </section>

        <section className="tarjeta web-bloque">
          <header className="web-bloque-cabecera">
            <h2>Notas</h2>
            <button className="boton boton-suave boton-pequeno" onClick={() => setEditando(c)}>
              <Icono nombre="editar" tam={16} /> Editar
            </button>
          </header>
          {c.notas.trim() ? (
            <p className="texto-notas">
              <TextoConEnlaces texto={c.notas} />
            </p>
          ) : (
            <p className="tenue pequeno">Sin notas.</p>
          )}
        </section>
      </div>

      <FormularioClienteWeb cliente={editando} onCerrar={() => setEditando(null)} />
      <FormularioProyecto proyecto={proyecto} onCerrar={() => setProyecto(null)} onCreado={(p) => ir(`/web/proyectos/${p.id}`)} />
      <FormularioPack pack={pack} onCerrar={() => setPack(null)} />
    </div>
  );
}
