import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { NombreIcono } from '../componentes/Icono';
import { Atras, useIr } from '../estado/Navegacion';
import type { ClienteWeb, FechaISO, FechaWeb, Id, ProyectoWeb } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { Icono } from '../componentes/Icono';
import { Menu } from '../componentes/Menu';
import { Vacio } from '../componentes/comunes';
import { SelectorZona } from '../componentes/SelectorZona';
import { useAviso } from '../componentes/Avisos';
import { Inicial, useFiltroPersona } from '../componentes/Equipo';
import { useSaltoAlCambiar } from '../componentes/animaciones';
import { DIAS_SEMANA_CORTOS, fechaLarga, hoyISO, MESES, mesDeFecha, partesFecha, sumarDias } from '../logica/fechas';
import {
  agendaWeb,
  cuantoFalta,
  formatoMinutos,
  horasCortas,
  inicioSemana,
  ordenarFechas,
  packPorDefecto,
  packVigente,
  proyectoEnMarcha,
  suma,
  textoSobre,
} from '../logica/web';
import { useWeb } from './EstadoWeb';
import {
  colorDe,
  diaCorto,
  diaConMes,
  FilaFecha,
  FilaTiempo,
  TarjetaProyecto,
  TextoBateria,
  tituloFecha,
  useClientesWebPorId,
  useEstadosPacks,
  useMiembrosPorId,
  useProyectosPorId,
} from './comunesWeb';
import { Bateria, GraficoSemana, Monograma, type DiaGrafico } from './visual';
import { FormularioClienteWeb, FormularioPack, FormularioProyecto, nuevoClienteWeb, nuevoPack, nuevoProyecto } from './Formularios';
import { ICONO_FECHA, ORDEN_ESTADO_PROYECTO } from './catalogoWeb';

/**
 * Primera pestaña de la parte web. Arriba, cuatro cifras que se tocan, lo
 * próximo en grande y la semana con un punto por fecha (del color de cada
 * cliente). Debajo, las fechas que vienen (entregas, revisiones, reuniones),
 * los proyectos en marcha, la batería de cada pack y el tiempo de la semana.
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
  const grafico = useMemo<DiaGrafico[]>(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const fecha = sumarDias(lunes, i);
        const m = new Map<string, number>();
        for (const t of semana) if (t.fecha === fecha) m.set(t.clienteId, (m.get(t.clienteId) ?? 0) + t.minutos);
        return { fecha, partes: [...m].map(([id, minutos]) => ({ id, minutos, color: clientes.get(id)?.color ?? 'var(--texto-3)' })) };
      }),
    [semana, lunes, clientes],
  );
  // Lo próximo: lo más antiguo sin hacer (si se ha quedado atrás) o lo siguiente que viene.
  const siguiente = useMemo(
    () =>
      agenda.retrasado[0] ??
      ordenarFechas(datos.fechasWeb.filter((f) => !f.hecho && f.fecha >= hoy && idsActivos.has(f.clienteId)))[0] ??
      null,
    [agenda.retrasado, datos.fechasWeb, hoy, idsActivos],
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
  const pendientesHoy = agenda.hoy.length - hechasHoy + agenda.retrasado.length;
  const totalSemana = suma(semana);
  const porRenovar = packsClientes.filter((x) => packs.get(x.pack.id)!.nivel !== 'ok').length;
  const packsAlDia = packsClientes.filter((x) => packVigente(packs.get(x.pack.id)!)).length;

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

      <div className="cifras-web">
        <Cifra
          icono="calendario"
          valor={pendientesHoy}
          texto={agenda.retrasado.length ? 'para hoy o con retraso' : 'para hoy'}
          tono={agenda.retrasado.length ? 'peligro' : 'marca'}
          onPulsar={() => ir('/web/calendario', mesDeFecha(hoy), hoy)}
        />
        <Cifra
          icono="navegador"
          valor={enMarcha.length}
          texto={enMarcha.length === 1 ? 'proyecto en marcha' : 'proyectos en marcha'}
          tono="azul"
          onPulsar={() => ir('/web/proyectos')}
        />
        <Cifra icono="reloj" valor={totalSemana ? horasCortas(totalSemana) : '0 h'} texto="esta semana" tono="morado" onPulsar={() => ir('/web/tiempo')} />
        <Cifra
          icono="bateria"
          valor={porRenovar || packsAlDia}
          texto={porRenovar ? (porRenovar === 1 ? 'pack por renovar' : 'packs por renovar') : packsAlDia === 1 ? 'pack al día' : 'packs al día'}
          tono={porRenovar ? 'aviso' : 'ok'}
          onPulsar={() => ir('/web/clientes')}
        />
      </div>

      <div className="resumen-web-arriba">
        <LoProximo
          fecha={siguiente}
          hoy={hoy}
          cliente={siguiente ? clientes.get(siguiente.clienteId) : undefined}
          proyecto={siguiente?.proyectoId ? proyectos.get(siguiente.proyectoId) : undefined}
          onMarcar={() => siguiente && marcar(siguiente)}
          onAbrir={() => siguiente && abrirFecha({ id: siguiente.id })}
          onAnadir={() => abrirFecha({ nueva: {} })}
        />
        <SemanaWeb
          hoy={hoy}
          fechas={datos.fechasWeb}
          activos={idsActivos}
          clientes={clientes}
          grafico={grafico}
          total={totalSemana}
          onDia={(dia) => ir('/web/calendario', mesDeFecha(dia), dia)}
        />
      </div>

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
          <Seccion titulo="Packs de horas" cuenta={packsAlDia}>
            <div className="rejilla-packs">
              {packsClientes.map(({ clienteId, pack }) => {
                const c = clientes.get(clienteId);
                const e = packs.get(pack.id)!;
                return (
                  <button key={pack.id} className={`tarjeta-pack nivel-${e.nivel}`} style={colorDe(c)} onClick={() => ir(`/web/clientes/${clienteId}`)}>
                    <span className="tarjeta-pack-cliente">
                      <Monograma cliente={c} tam={30} />
                      <span className="tarjeta-pack-nombre">
                        <b>{c?.nombre}</b>
                        <span className="tenue">{packVigente(e) ? pack.nombre : 'Toca renovarlo'}</span>
                      </span>
                    </span>
                    <span className="tarjeta-pack-bateria">
                      <Bateria estado={e} />
                      <TextoBateria estado={e} />
                    </span>
                  </button>
                );
              })}
            </div>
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
          {semana.slice(0, 3).map((t) => (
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
  siempre = false,
  children,
}: {
  titulo: string;
  cuenta: number | string;
  clase?: string;
  pie?: ReactNode;
  /** Se ve aunque la cuenta sea 0 (el gráfico de la semana). */
  siempre?: boolean;
  children: ReactNode;
}) {
  const vacia = cuenta === 0 && !siempre;
  const cuentaRef = useRef<HTMLSpanElement>(null);
  useSaltoAlCambiar(cuentaRef, cuenta);
  return (
    <section className={`hoy-seccion ${vacia ? 'hoy-seccion-vacia' : ''} ${clase}`}>
      <h2>
        {titulo}
        <span ref={cuentaRef} className="hoy-cuenta">
          {cuenta === 0 ? 'Nada' : cuenta}
        </span>
      </h2>
      {!vacia && <div className="hoy-lista">{children}</div>}
      {pie}
    </section>
  );
}

type Tono = 'marca' | 'azul' | 'morado' | 'ok' | 'aviso' | 'peligro';

/** Una cifra grande que se toca para ir a donde se ve entera. */
function Cifra({ icono, valor, texto, tono, onPulsar }: { icono: NombreIcono; valor: number | string; texto: string; tono: Tono; onPulsar: () => void }) {
  const ref = useRef<HTMLElement>(null);
  useSaltoAlCambiar(ref, valor);
  return (
    <button className={`cifra tono-${tono}`} onClick={onPulsar}>
      <span className="cifra-icono">
        <Icono nombre={icono} tam={18} />
      </span>
      <b ref={ref}>{valor}</b>
      <span className="cifra-texto">{texto}</span>
    </button>
  );
}

/** Lo próximo, en grande: lo que se ha quedado atrás o lo siguiente que viene. */
function LoProximo({
  fecha: f,
  hoy,
  cliente,
  proyecto,
  onMarcar,
  onAbrir,
  onAnadir,
}: {
  fecha: FechaWeb | null;
  hoy: FechaISO;
  cliente?: ClienteWeb;
  proyecto?: ProyectoWeb;
  onMarcar: () => void;
  onAbrir: () => void;
  onAnadir: () => void;
}) {
  if (!f)
    return (
      <article className="web-proximo web-proximo-vacio">
        <span className="web-proximo-icono">
          <Icono nombre="check" tam={26} />
        </span>
        <div className="web-proximo-cuerpo">
          <span className="web-proximo-etiqueta">Lo próximo</span>
          <span className="web-proximo-titulo">Todo al día</span>
          <span className="web-proximo-meta">No hay entregas, revisiones ni reuniones pendientes.</span>
        </div>
        <button className="boton boton-suave web-proximo-boton" onClick={onAnadir}>
          <Icono nombre="mas" tam={18} /> Añadir fecha
        </button>
      </article>
    );
  const retrasada = f.fecha < hoy;
  const cuando = retrasada
    ? `Con retraso · ${cuantoFalta(f.fecha, hoy).toLowerCase()}`
    : f.fecha === hoy
      ? `Hoy${f.hora ? ` a las ${f.hora}` : ''}`
      : `${cuantoFalta(f.fecha, hoy)} · ${diaConMes(f.fecha)}${f.hora ? ` · ${f.hora}` : ''}`;
  return (
    <article
      className={`web-proximo ${retrasada ? 'retrasada' : ''}`}
      style={{ ...colorDe(cliente), '--sobre-cliente': textoSobre(cliente?.color ?? '#9a9189') } as CSSProperties}
    >
      <span className="web-proximo-icono">
        <Icono nombre={ICONO_FECHA[f.tipo]} tam={26} />
      </span>
      <button className="web-proximo-cuerpo" onClick={onAbrir}>
        <span className="web-proximo-etiqueta">Lo próximo</span>
        <span className="web-proximo-cuando">{cuando}</span>
        <span className="web-proximo-titulo">{tituloFecha(f, proyecto)}</span>
        <span className="web-proximo-meta">
          <Monograma cliente={cliente} tam={20} />
          {[cliente?.nombre, f.titulo.trim() ? proyecto?.nombre : null].filter(Boolean).join(' · ')}
        </span>
      </button>
      <button className="boton web-proximo-boton" onClick={onMarcar}>
        <Icono nombre="check" tam={18} /> Hecha
      </button>
    </article>
  );
}

/**
 * La semana de lunes a domingo: arriba un punto por fecha (del color de su
 * cliente) y debajo, en la misma columna, las horas apuntadas ese día.
 */
function SemanaWeb({
  hoy,
  fechas,
  activos,
  clientes,
  grafico,
  total,
  onDia,
}: {
  hoy: FechaISO;
  fechas: FechaWeb[];
  activos: Set<Id>;
  clientes: Map<Id, ClienteWeb>;
  grafico: DiaGrafico[];
  total: number;
  onDia: (dia: FechaISO) => void;
}) {
  const lunes = inicioSemana(hoy);
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
  const domingo = dias[6];
  const porDia = useMemo(() => {
    const m = new Map<FechaISO, FechaWeb[]>();
    for (const f of ordenarFechas(fechas)) {
      if (f.fecha < lunes || f.fecha > domingo || !activos.has(f.clienteId)) continue;
      m.set(f.fecha, [...(m.get(f.fecha) ?? []), f]);
    }
    return m;
  }, [fechas, lunes, domingo, activos]);
  return (
    <section className="semana-web tarjeta" aria-label="Esta semana">
      <header className="semana-web-cabecera">
        <h2>{tituloSemana(lunes, dias[6])}</h2>
        <span className="tenue">{total ? `${formatoMinutos(total)} apuntadas` : 'Sin tiempo apuntado'}</span>
      </header>
      <div className="semana-web-dias">
        {dias.map((d, i) => {
          const fs = porDia.get(d) ?? [];
          const pendientes = fs.filter((f) => !f.hecho).length;
          return (
            <button
              key={d}
              className={`semana-dia ${d === hoy ? 'hoy' : ''} ${d < hoy ? 'pasado' : ''} ${fs.some((f) => !f.hecho && f.fecha < hoy) ? 'con-retraso' : ''}`}
              onClick={() => onDia(d)}
              aria-label={`${fechaLarga(d)}: ${fs.length ? `${fs.length} ${fs.length === 1 ? 'fecha' : 'fechas'}${pendientes < fs.length ? `, ${fs.length - pendientes} hechas` : ''}` : 'nada'}`}
            >
              <span className="semana-dia-nombre">{DIAS_SEMANA_CORTOS[i]}</span>
              <span className="semana-dia-num">{partesFecha(d)[2]}</span>
              <span className="semana-dia-puntos">
                {fs.slice(0, 3).map((f) => (
                  <span key={f.id} className={f.hecho ? 'hecho' : ''} style={colorDe(clientes.get(f.clienteId))} />
                ))}
                {fs.length > 3 && <span className="semana-dia-mas">+{fs.length - 3}</span>}
              </span>
            </button>
          );
        })}
      </div>
      <GraficoSemana dias={grafico} hoy={hoy} sinLetras />
    </section>
  );
}

/** «Semana del 14 al 20 dic» o, si cambia de mes, «Semana del 28 dic al 3 ene». */
function tituloSemana(lunes: FechaISO, domingo: FechaISO) {
  const [, m1, d1] = partesFecha(lunes);
  const [, m2, d2] = partesFecha(domingo);
  const mes = (m: number) => MESES[m - 1].slice(0, 3);
  return m1 === m2 ? `Semana del ${d1} al ${d2} ${mes(m2)}` : `Semana del ${d1} ${mes(m1)} al ${d2} ${mes(m2)}`;
}
