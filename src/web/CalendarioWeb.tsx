import { useMemo, useRef, useState, type TouchEvent } from 'react';
import type { ClienteWeb, FechaISO, FechaWeb, Id, ProyectoWeb } from '../modelo/tipos';
import { Atras, useDiaDeLlegada } from '../estado/Navegacion';
import { useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { Icono } from '../componentes/Icono';
import { SelectorMes } from '../componentes/comunes';
import { useEsMovil } from '../componentes/useMedia';
import { useDeslizarAlCambiar } from '../componentes/animaciones';
import { cuadriculaMes, DIAS_SEMANA_CORTOS, enCuadricula, fechaLarga, hoyISO, mesDeFecha, partesFecha, sumarMeses } from '../logica/fechas';
import { ordenarFechas } from '../logica/web';
import { useWeb } from './EstadoWeb';
import { colorDe, FilaFecha, tituloFecha, useClientesWebPorId, useProyectosPorId } from './comunesWeb';
import { ETIQUETA_TIPO_FECHA, ICONO_FECHA } from './catalogoWeb';

/**
 * Calendario de la parte web: entregas, revisiones y reuniones de todos los
 * clientes. Como el de redes: en pantallas anchas, cuadrícula (se pueden
 * arrastrar a otro día); en el móvil, puntos y la lista del día elegido.
 */
export function PantallaCalendarioWeb() {
  const { datos } = useDatos();
  const { mes, setMes } = useTrabajo();
  const { abrirFecha } = useWeb();
  const clientes = useClientesWebPorId();
  const proyectos = useProyectosPorId();
  const esMovil = useEsMovil();

  const enVista = useMemo(() => enCuadricula(mes), [mes]);
  const porDia = useMemo(() => {
    const m = new Map<FechaISO, FechaWeb[]>();
    const activos = new Set(datos.clientesWeb.filter((c) => c.activo).map((c) => c.id));
    for (const f of ordenarFechas(datos.fechasWeb)) {
      if (!enVista(f.fecha) || !activos.has(f.clienteId)) continue;
      m.set(f.fecha, [...(m.get(f.fecha) ?? []), f]);
    }
    return m;
  }, [datos.fechasWeb, datos.clientesWeb, enVista]);

  const props = { mes, porDia, clientes, proyectos, onAnadir: (fecha: FechaISO) => abrirFecha({ nueva: { fecha } }), onIrAMes: setMes };

  return (
    <div className="pantalla">
      <header className="cabecera">
        <Atras />
        <h1>Calendario</h1>
        <SelectorMes mes={mes} onCambiar={setMes} />
        <div className="cabecera-acciones">
          <button className="boton boton-primario" onClick={() => abrirFecha({ nueva: { fecha: mesDeFecha(hoyISO()) === mes ? hoyISO() : `${mes}-01` } })}>
            <Icono nombre="mas" /> <span className="texto-boton">Añadir fecha</span>
          </button>
        </div>
      </header>
      <div className="leyenda leyenda-web" aria-label="Leyenda">
        {(['entrega', 'revision', 'reunion'] as const).map((t) => (
          <span key={t}>
            <Icono nombre={ICONO_FECHA[t]} tam={15} /> {ETIQUETA_TIPO_FECHA[t]}
          </span>
        ))}
      </div>
      {esMovil ? <CalendarioMovil {...props} /> : <CalendarioGrande {...props} />}
    </div>
  );
}

interface Props {
  mes: string;
  porDia: Map<FechaISO, FechaWeb[]>;
  clientes: Map<Id, ClienteWeb>;
  proyectos: Map<Id, ProyectoWeb>;
  onAnadir: (fecha: FechaISO) => void;
  onIrAMes: (mes: string) => void;
}

function CalendarioGrande(p: Props) {
  const { datos, acciones } = useDatos();
  const { abrirFecha } = useWeb();
  const hoy = hoyISO();
  const [sobre, setSobre] = useState<FechaISO | null>(null);
  const rejilla = useRef<HTMLDivElement>(null);
  useDeslizarAlCambiar(rejilla, p.mes);

  function soltar(e: React.DragEvent, fecha: FechaISO) {
    e.preventDefault();
    setSobre(null);
    const [clase, id] = e.dataTransfer.getData('text/plain').split(':');
    const f = clase === 'fecha-web' ? datos.fechasWeb.find((x) => x.id === id) : undefined;
    if (f && f.fecha !== fecha) acciones.guardarWeb('fechasWeb', { ...f, fecha });
  }

  return (
    <div ref={rejilla} className="cal" role="grid" aria-label="Calendario web del mes">
      {DIAS_SEMANA_CORTOS.map((d) => (
        <div key={d} className="cal-cabecera" role="columnheader">
          {d}
        </div>
      ))}
      {cuadriculaMes(p.mes).map((f) => (
        <div
          key={f}
          role="gridcell"
          className={`cal-dia ${mesDeFecha(f) !== p.mes ? 'cal-fuera' : ''} ${f === hoy ? 'cal-hoy' : ''} ${sobre === f ? 'cal-sobre' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setSobre(f);
          }}
          onDragLeave={() => setSobre((s) => (s === f ? null : s))}
          onDrop={(e) => soltar(e, f)}
          onDoubleClick={() => p.onAnadir(f)}
        >
          <div className="cal-dia-cabecera">
            <span className="cal-num">{partesFecha(f)[2]}</span>
            <button className="cal-anadir" onClick={() => p.onAnadir(f)} aria-label={`Añadir una fecha el ${fechaLarga(f)}`}>
              <Icono nombre="mas" tam={16} />
            </button>
          </div>
          {(p.porDia.get(f) ?? []).map((x) => {
            const c = p.clientes.get(x.clienteId);
            const proyecto = x.proyectoId ? p.proyectos.get(x.proyectoId) : undefined;
            return (
              <button
                key={x.id}
                className={`chip chip-evento chip-web ${x.hecho ? 'chip-hecho' : ''} ${!x.hecho && x.fecha < hoy ? 'chip-retrasada' : ''}`}
                style={colorDe(c)}
                title={`${ETIQUETA_TIPO_FECHA[x.tipo]} · ${tituloFecha(x, proyecto)}${c ? ` · ${c.nombre}` : ''}`}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/plain', `fecha-web:${x.id}`)}
                onClick={(e) => {
                  e.stopPropagation();
                  abrirFecha({ id: x.id });
                }}
              >
                <Icono nombre={ICONO_FECHA[x.tipo]} tam={14} />
                <span className="chip-texto">
                  {x.hora && <span className="chip-hora">{x.hora}</span>}
                  {c && <span className="chip-cliente">{c.nombre}</span>}
                  {x.titulo.trim() || proyecto?.nombre || ETIQUETA_TIPO_FECHA[x.tipo]}
                </span>
                {x.hecho && <Icono nombre="check" tam={13} />}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function CalendarioMovil(p: Props) {
  const { acciones } = useDatos();
  const { abrirFecha } = useWeb();
  const hoy = hoyISO();
  const llegada = useDiaDeLlegada();
  const [elegido, setElegido] = useState<FechaISO>(() =>
    llegada && mesDeFecha(llegada) === p.mes ? llegada : mesDeFecha(hoy) === p.mes ? hoy : `${p.mes}-01`,
  );
  const dia = mesDeFecha(elegido) === p.mes ? elegido : mesDeFecha(hoy) === p.mes ? hoy : `${p.mes}-01`;
  const toque = useRef<{ x: number; y: number } | null>(null);
  const rejilla = useRef<HTMLDivElement>(null);
  useDeslizarAlCambiar(rejilla, p.mes);
  // Deslizar a los lados sobre el calendario cambia de mes.
  const alEmpezar = (e: TouchEvent) => {
    const t = e.touches[0];
    toque.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
  };
  const alTerminar = (e: TouchEvent) => {
    const ini = toque.current;
    toque.current = null;
    if (!ini) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - ini.x;
    const dy = t.clientY - ini.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) p.onIrAMes(sumarMeses(p.mes, dx < 0 ? 1 : -1));
  };
  const items = p.porDia.get(dia) ?? [];

  return (
    <div className="cal-movil">
      <div ref={rejilla} className="cal-mini" role="grid" onTouchStart={alEmpezar} onTouchEnd={alTerminar}>
        {DIAS_SEMANA_CORTOS.map((d) => (
          <div key={d} className="cal-cabecera">
            {d.charAt(0)}
          </div>
        ))}
        {cuadriculaMes(p.mes).map((f) => {
          const fuera = mesDeFecha(f) !== p.mes;
          const its = p.porDia.get(f) ?? [];
          return (
            <button
              key={f}
              className={`cal-mini-dia ${fuera ? 'cal-fuera' : ''} ${f === hoy ? 'cal-hoy' : ''} ${f === dia ? 'cal-elegido' : ''}`}
              onClick={() => {
                setElegido(f);
                if (fuera) p.onIrAMes(mesDeFecha(f));
              }}
              aria-label={`${fechaLarga(f)}: ${its.length} ${its.length === 1 ? 'fecha' : 'fechas'}`}
            >
              <span className="cal-num">{partesFecha(f)[2]}</span>
              <span className="cal-puntos">
                {its.slice(0, 4).map((x) => (
                  <span
                    key={x.id}
                    className={`cal-punto ${x.hecho ? 'cal-punto-hecho' : ''}`}
                    style={{ background: p.clientes.get(x.clienteId)?.color }}
                  />
                ))}
                {its.length > 4 && <span className="cal-mas">+</span>}
              </span>
            </button>
          );
        })}
      </div>

      <section className="agenda-dia">
        <header className="agenda-dia-cabecera">
          <h2>{fechaLarga(dia)}</h2>
          <button className="boton boton-suave boton-pequeno" onClick={() => p.onAnadir(dia)}>
            <Icono nombre="mas" tam={16} /> Añadir
          </button>
        </header>
        {items.length === 0 ? (
          <p className="tenue pequeno">Nada este día.</p>
        ) : (
          <div className="hoy-lista">
            {items.map((x) => (
              <FilaFecha
                key={x.id}
                fecha={x}
                cliente={p.clientes.get(x.clienteId)}
                proyecto={x.proyectoId ? p.proyectos.get(x.proyectoId) : undefined}
                dia={null}
                onMarcar={() => acciones.guardarWeb('fechasWeb', { ...x, hecho: !x.hecho })}
                onAbrir={() => abrirFecha({ id: x.id })}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
