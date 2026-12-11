import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Atras, useIr } from '../estado/Navegacion';
import type { FechaWeb } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { Icono } from '../componentes/Icono';
import { Menu } from '../componentes/Menu';
import { Vacio } from '../componentes/comunes';
import { SelectorZona } from '../componentes/SelectorZona';
import { useAviso } from '../componentes/Avisos';
import { Inicial, useFiltroPersona } from '../componentes/Equipo';
import { useSaltoAlCambiar } from '../componentes/animaciones';
import { fechaLarga, hoyISO } from '../logica/fechas';
import { agendaWeb, formatoMinutos, inicioSemana, packPorDefecto, packVigente, proyectoEnMarcha, suma } from '../logica/web';
import { useWeb } from './EstadoWeb';
import {
  BarraPack,
  colorDe,
  diaCorto,
  diaConMes,
  FilaFecha,
  FilaTiempo,
  TarjetaProyecto,
  useClientesWebPorId,
  useEstadosPacks,
  useMiembrosPorId,
  useProyectosPorId,
} from './comunesWeb';
import { FormularioClienteWeb, FormularioPack, FormularioProyecto, nuevoClienteWeb, nuevoPack, nuevoProyecto } from './Formularios';
import { ORDEN_ESTADO_PROYECTO } from './catalogoWeb';

/**
 * Primera pestaña de la parte web: las fechas que vienen (entregas,
 * revisiones, reuniones), los proyectos en marcha, cómo van los packs de
 * horas y el tiempo apuntado esta semana.
 */
export function PantallaResumenWeb() {
  const { datos, acciones } = useDatos();
  const { abrirFecha, apuntar, crono, empezarCrono, pararCrono } = useWeb();
  const ir = useIr();
  const aviso = useAviso();
  const clientes = useClientesWebPorId();
  const proyectos = useProyectosPorId();
  const miembros = useMiembrosPorId();
  const packs = useEstadosPacks();
  const [yo] = useFiltroPersona();
  const [clienteNuevo, setClienteNuevo] = useState<ReturnType<typeof nuevoClienteWeb> | null>(null);
  const [proyectoNuevo, setProyectoNuevo] = useState<ReturnType<typeof nuevoProyecto> | null>(null);
  const [packNuevo, setPackNuevo] = useState<ReturnType<typeof nuevoPack> | null>(null);
  const hoy = hoyISO();

  const activos = useMemo(() => datos.clientesWeb.filter((c) => c.activo), [datos.clientesWeb]);
  const idsActivos = useMemo(() => new Set(activos.map((c) => c.id)), [activos]);
  const agenda = useMemo(
    () => agendaWeb(datos.fechasWeb.filter((f) => idsActivos.has(f.clienteId)), hoy),
    [datos.fechasWeb, idsActivos, hoy],
  );
  const enMarcha = useMemo(
    () =>
      datos.proyectos
        .filter((p) => idsActivos.has(p.clienteId) && proyectoEnMarcha(p.estado))
        .sort(
          (a, b) =>
            ORDEN_ESTADO_PROYECTO.indexOf(a.estado) - ORDEN_ESTADO_PROYECTO.indexOf(b.estado) ||
            b.actualizadoEn.localeCompare(a.actualizadoEn),
        ),
    [datos.proyectos, idsActivos],
  );
  const propuestas = datos.proyectos.filter((p) => idsActivos.has(p.clienteId) && p.estado === 'propuesta').length;

  // Un pack por cliente: el que se está gastando o, si no le queda ninguno, el último (para renovarlo).
  const packsClientes = useMemo(() => {
    const res: { clienteId: string; pack: (typeof datos.packs)[number] }[] = [];
    for (const c of activos) {
      const suyos = datos.packs.filter((p) => p.clienteId === c.id).sort((a, b) => b.compradoEn.localeCompare(a.compradoEn));
      if (!suyos.length) continue;
      const vigente = packPorDefecto(c.id, suyos, datos.tiempos, hoy);
      res.push({ clienteId: c.id, pack: vigente ?? suyos[0] });
    }
    const peso = (id: string) => ({ agotado: 0, caducado: 1, poco: 2, ok: 3 })[packs.get(id)?.nivel ?? 'ok'];
    return res.sort((a, b) => peso(a.pack.id) - peso(b.pack.id));
  }, [activos, datos.packs, datos.tiempos, hoy, packs]);

  const lunes = inicioSemana(hoy);
  const semana = useMemo(
    () =>
      datos.tiempos
        .filter((t) => t.fecha >= lunes && t.fecha <= hoy)
        .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creadoEn.localeCompare(a.creadoEn)),
    [datos.tiempos, lunes, hoy],
  );
  const porPersona = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of semana) if (t.persona) m.set(t.persona, (m.get(t.persona) ?? 0) + t.minutos);
    return [...m].filter(([id]) => miembros.has(id));
  }, [semana, miembros]);

  if (datos.clientesWeb.length === 0) {
    return (
      <div className="pantalla">
        <Cabecera />
        <Vacio titulo="Aquí va la parte web" icono="navegador">
          <p className="tenue intro-web">
            Clientes que contratan una página web, una tienda online o una landing: sus proyectos, las fechas de entrega y de
            revisión, los packs de horas para retoques y el tiempo que se les dedica.
          </p>
          <button className="boton boton-primario" onClick={() => setClienteNuevo(nuevoClienteWeb(0))}>
            <Icono nombre="mas" /> Nuevo cliente web
          </button>
        </Vacio>
        <FormularioClienteWeb cliente={clienteNuevo} onCerrar={() => setClienteNuevo(null)} onCreado={(c) => ir(`/web/clientes/${c.id}`)} />
      </div>
    );
  }

  const marcar = (f: FechaWeb) => {
    acciones.guardarWeb('fechasWeb', { ...f, hecho: !f.hecho });
    if (!f.hecho) aviso('Marcada como hecha', 'ok', () => acciones.guardarWeb('fechasWeb', f));
  };
  const fila = (f: FechaWeb, dia: 'no' | 'semana' | 'completo') => (
    <FilaFecha
      key={f.id}
      fecha={f}
      cliente={clientes.get(f.clienteId)}
      proyecto={f.proyectoId ? proyectos.get(f.proyectoId) : undefined}
      miembro={!yo && f.responsable ? miembros.get(f.responsable) : undefined}
      dia={dia === 'no' ? null : dia === 'semana' ? diaCorto(f.fecha) : diaConMes(f.fecha)}
      onMarcar={() => marcar(f)}
      onAbrir={() => abrirFecha({ id: f.id })}
    />
  );
  const hechasHoy = agenda.hoy.filter((f) => f.hecho).length;
  const totalSemana = suma(semana);

  return (
    <div className="pantalla pantalla-hoy">
      <Cabecera
        acciones={
          <>
            <Menu
              etiqueta="Añadir"
              boton={
                <>
                  <Icono nombre="mas" /> <span className="texto-boton">Añadir</span>
                </>
              }
              opciones={[
                { texto: 'Fecha (entrega, revisión…)', icono: 'calendario', alPulsar: () => abrirFecha({ nueva: {} }) },
                { texto: 'Proyecto', icono: 'navegador', alPulsar: () => setProyectoNuevo(nuevoProyecto(activos.length === 1 ? activos[0].id : '')) },
                { texto: 'Pack de horas', icono: 'bateria', alPulsar: () => setPackNuevo(nuevoPack(activos.length === 1 ? activos[0].id : '')) },
                { texto: 'Cliente web', icono: 'clientes', alPulsar: () => setClienteNuevo(nuevoClienteWeb(datos.clientesWeb.length)) },
              ]}
            />
            <button
              className={`boton ${crono ? 'boton-crono-activo' : ''}`}
              onClick={() => (crono ? pararCrono() : empezarCrono())}
              aria-label={crono ? 'Parar el cronómetro' : 'Empezar el cronómetro'}
              title={crono ? 'Parar el cronómetro' : 'Empezar el cronómetro'}
            >
              <Icono nombre={crono ? 'parar' : 'cronometro'} />
            </button>
            <button className="boton boton-primario" onClick={() => apuntar({ nuevo: {} })}>
              <Icono nombre="reloj" /> <span className="texto-boton">Apuntar tiempo</span>
            </button>
          </>
        }
      />

      <div className="hoy-rejilla">
        {agenda.retrasado.length > 0 && (
          <Seccion titulo="Retrasado" cuenta={agenda.retrasado.length} clase="hoy-ancha hoy-retrasado">
            {agenda.retrasado.map((f) => fila(f, 'completo'))}
          </Seccion>
        )}
        <Seccion titulo="Hoy" cuenta={agenda.hoy.length ? `${hechasHoy}/${agenda.hoy.length}` : 0} clase="hoy-hoy">
          {agenda.hoy.map((f) => fila(f, 'no'))}
        </Seccion>
        <Seccion titulo="Esta semana" cuenta={agenda.semana.length}>
          {agenda.semana.map((f) => fila(f, 'semana'))}
        </Seccion>
        <Seccion titulo="Las dos semanas siguientes" cuenta={agenda.proximas.length} clase="hoy-ancha">
          {agenda.proximas.map((f) => fila(f, 'completo'))}
        </Seccion>

        <Seccion
          titulo="Proyectos en marcha"
          cuenta={enMarcha.length}
          clase="hoy-ancha"
          pie={
            <button className="boton boton-suave boton-pequeno hoy-ver-mas" onClick={() => ir('/web/proyectos')}>
              Todos los proyectos{propuestas > 0 ? ` · ${propuestas} ${propuestas === 1 ? 'propuesta' : 'propuestas'}` : ''}
            </button>
          }
        >
          <div className="rejilla-tarjetas rejilla-proyectos">
            {enMarcha.map((p) => (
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
        </Seccion>

        {packsClientes.length > 0 && (
          <Seccion titulo="Packs de horas" cuenta={packsClientes.filter((x) => packVigente(packs.get(x.pack.id)!)).length}>
            {packsClientes.map(({ clienteId, pack }) => {
              const c = clientes.get(clienteId);
              const e = packs.get(pack.id)!;
              return (
                <button key={pack.id} className={`fila-pack nivel-${e.nivel}`} style={colorDe(c)} onClick={() => ir(`/web/clientes/${clienteId}`)}>
                  <span className="fila-pack-cabecera">
                    <span className="punto-cliente" />
                    <b>{c?.nombre}</b>
                    <span className="tenue">{pack.nombre}</span>
                    {!packVigente(e) && <span className="fila-pack-renovar">Renovar</span>}
                  </span>
                  <BarraPack estado={e} />
                </button>
              );
            })}
          </Seccion>
        )}

        <Seccion
          titulo="Tiempo esta semana"
          cuenta={totalSemana ? formatoMinutos(totalSemana) : 0}
          pie={
            <button className="boton boton-suave boton-pequeno hoy-ver-mas" onClick={() => ir('/web/tiempo')}>
              Todo el tiempo apuntado
            </button>
          }
        >
          {porPersona.length > 1 && (
            <div className="tiempo-personas">
              {porPersona.map(([id, min]) => (
                <span key={id} className="tiempo-persona">
                  <Inicial miembro={miembros.get(id)!} /> {formatoMinutos(min)}
                </span>
              ))}
            </div>
          )}
          {semana.slice(0, 6).map((t) => (
            <FilaTiempo
              key={t.id}
              registro={t}
              cliente={clientes.get(t.clienteId)}
              proyecto={t.proyectoId ? proyectos.get(t.proyectoId) : undefined}
              miembro={t.persona ? miembros.get(t.persona) : undefined}
              onAbrir={() => apuntar({ id: t.id })}
            />
          ))}
        </Seccion>
      </div>

      <FormularioClienteWeb cliente={clienteNuevo} onCerrar={() => setClienteNuevo(null)} onCreado={(c) => ir(`/web/clientes/${c.id}`)} />
      <FormularioProyecto proyecto={proyectoNuevo} onCerrar={() => setProyectoNuevo(null)} onCreado={(p) => ir(`/web/proyectos/${p.id}`)} />
      <FormularioPack pack={packNuevo} onCerrar={() => setPackNuevo(null)} />
    </div>
  );
}

function Cabecera({ acciones }: { acciones?: ReactNode }) {
  const hoy = hoyISO();
  return (
    <header className="cabecera cabecera-inicio">
      <Atras />
      <div className="hoy-titulo">
        <h1>Web</h1>
        <span className="tenue">{fechaLarga(hoy)}</span>
      </div>
      <SelectorZona className="solo-movil" />
      {acciones && <div className="cabecera-acciones">{acciones}</div>}
    </header>
  );
}

function Seccion({
  titulo,
  cuenta,
  clase = '',
  pie,
  children,
}: {
  titulo: string;
  cuenta: number | string;
  clase?: string;
  pie?: ReactNode;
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
      {!vacia && <div className="hoy-lista">{children}</div>}
      {pie}
    </section>
  );
}
