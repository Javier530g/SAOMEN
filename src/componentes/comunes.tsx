import { useEffect, useLayoutEffect, useRef, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import type { EstadoPieza, Mes, Pieza, Plan, TipoPieza } from '../modelo/tipos';
import { COLOR_ESTADO, ETIQUETA_TIPO, etiquetaEstado } from '../modelo/catalogo';
import { mesActual, nombreMesCapital, sumarMeses } from '../logica/fechas';
import { calcularProgreso } from '../logica/piezas';
import { Icono, ICONO_ESTADO, ICONO_TIPO } from './Icono';
import { useEsMovil } from './useMedia';
import { useDeslizarAlCambiar } from './animaciones';

// ---------- Selector de mes ----------

/**
 * Cambiar de mes, siempre a mano:
 * - En el móvil flota abajo, encima de la barra, al alcance del pulgar y
 *   visible aunque se baje por la página.
 * - En pantallas anchas va en la cabecera, que se queda fija arriba al bajar.
 * - Con teclado, ← y → cambian de mes (si no se está escribiendo).
 * Tocar el nombre abre el selector del sistema para saltar a cualquier mes.
 */
export function SelectorMes({ mes, onCambiar }: { mes: Mes; onCambiar: (m: Mes) => void }) {
  const actual = mesActual();
  const esMovil = useEsMovil();
  const nombre = useRef<HTMLSpanElement>(null);
  useDeslizarAlCambiar(nombre, mes, 12);

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const objetivo = e.target as HTMLElement | null;
      if (objetivo?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('.modal-fondo')) return;
      e.preventDefault();
      onCambiar(sumarMeses(mes, e.key === 'ArrowLeft' ? -1 : 1));
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [mes, onCambiar]);

  const enHoy = mes === actual;
  const controles = (
    <>
      {/* «Hoy» va a la izquierda y su hueco está siempre, aunque no se vea:
          así las flechas no se mueven y, al pasar meses seguidos, no se pulsa sin querer. */}
      <button
        className={`boton boton-pequeno selector-mes-hoy ${enHoy ? 'oculto' : ''}`}
        onClick={() => onCambiar(actual)}
        disabled={enHoy}
        aria-hidden={enHoy || undefined}
        tabIndex={enHoy ? -1 : undefined}
        title="Ir al mes de hoy"
      >
        Hoy
      </button>
      <button className="boton-icono" onClick={() => onCambiar(sumarMeses(mes, -1))} aria-label="Mes anterior" title="Mes anterior (←)">
        <Icono nombre="izq" />
      </button>
      <label className="selector-mes-texto">
        <span ref={nombre}>{esMovil ? `${nombreMesCapital(mes, false)} ${mes.slice(0, 4)}` : nombreMesCapital(mes)}</span>
        <input type="month" value={mes} onChange={(e) => e.target.value && onCambiar(e.target.value)} aria-label="Elegir mes" />
      </label>
      <button className="boton-icono" onClick={() => onCambiar(sumarMeses(mes, 1))} aria-label="Mes siguiente" title="Mes siguiente (→)">
        <Icono nombre="der" />
      </button>
    </>
  );
  if (esMovil) {
    return createPortal(
      <div className="selector-mes selector-mes-flotante" role="group" aria-label="Mes">
        {controles}
      </div>,
      document.body,
    );
  }
  return <div className="selector-mes">{controles}</div>;
}

// ---------- Progreso ----------

/** Barra apilada por estado + texto con el % hecho de todo el mes y el de subidas. */
export function BarraProgreso({ piezas, compacta = false }: { piezas: Pieza[]; compacta?: boolean }) {
  const p = calcularProgreso(piezas);
  if (p.total === 0) return <div className="progreso-vacio">Sin piezas este mes</div>;
  const segmento = (n: number, estado: EstadoPieza) =>
    n > 0 && <span style={{ width: `${(n / p.total) * 100}%`, background: COLOR_ESTADO[estado] }} title={`${etiquetaEstado(estado)}: ${n}`} />;
  const soloGrabadas = p.grabadas - p.editadas;
  const soloEditadas = p.editadas - p.programadas;
  const soloProgramadas = p.programadas - p.subidas;
  return (
    <div className={`progreso ${compacta ? 'progreso-compacto' : ''}`}>
      <div className="progreso-barra" role="img" aria-label={`${p.pctHecho}% hecho, ${p.pctSubidas}% subidas`}>
        {segmento(p.subidas, 'subido')}
        {segmento(soloProgramadas, 'programado')}
        {segmento(soloEditadas, 'editado')}
        {segmento(soloGrabadas, 'grabado')}
      </div>
      <div className="progreso-texto">
        <span title="Cuánto está hecho de todo el mes: cada pieza cuenta por los pasos que lleva (grabar, editar, programar y subir)">
          <b>{p.pctHecho}%</b> hecho
        </span>
        <span>
          <b>{p.pctSubidas}%</b> subidas{' '}
          <span className="tenue">
            ({p.subidas}/{p.total}
            {soloProgramadas > 0 && ` · ${soloProgramadas} ${soloProgramadas === 1 ? 'programada' : 'programadas'}`})
          </span>
        </span>
      </div>
    </div>
  );
}

// ---------- Etiquetas de tipo y estado ----------

export function EtiquetaTipo({ tipo, corta = false }: { tipo: TipoPieza; corta?: boolean }) {
  return (
    <span className={`etiqueta-tipo tipo-${tipo}`}>
      <Icono nombre={ICONO_TIPO[tipo]} tam={16} />
      {!corta && ETIQUETA_TIPO[tipo]}
    </span>
  );
}

export function EtiquetaEstado({ estado, tipo }: { estado: EstadoPieza; tipo?: TipoPieza }) {
  return (
    <span className={`etiqueta-estado estado-${estado}`}>
      <Icono nombre={ICONO_ESTADO[estado]} tam={14} />
      {etiquetaEstado(estado, tipo)}
    </span>
  );
}

// ---------- Planes ----------

export function resumenPlan(plan: Plan | undefined): string {
  if (!plan) return 'Sin plan';
  const { publicaciones: p, historias: h } = plan.incluye;
  const partes = [
    p > 0 && `${p} ${p === 1 ? 'publicación' : 'publicaciones'}`,
    h > 0 && `${h} ${h === 1 ? 'historia' : 'historias'}`,
  ].filter(Boolean);
  if (partes.length === 0) return 'Sin piezas';
  return `${partes.join(' · ')} / ${plan.periodo === 'semana' ? 'semana' : 'mes'}`;
}

/** Mientras se abre un mes antiguo (casi siempre es instantáneo). */
export function CargandoMes() {
  return <p className="cargando-mes tenue">Cargando…</p>;
}

// ---------- Formularios ----------

export function Campo({ etiqueta, ayuda, children, ancho }: { etiqueta: ReactNode; ayuda?: ReactNode; children: ReactNode; ancho?: 'completo' }) {
  return (
    <label className={`campo ${ancho === 'completo' ? 'campo-completo' : ''}`}>
      <span className="campo-etiqueta">{etiqueta}</span>
      {children}
      {ayuda && <span className="campo-ayuda">{ayuda}</span>}
    </label>
  );
}

/**
 * Reels e historias: si hay que grabarlo. Los reels normalmente sí (si ya está
 * el contenido, no); las historias normalmente no.
 */
export function CampoGrabar({
  tipo,
  valor,
  onCambiar,
}: {
  tipo: 'reel' | 'historia';
  valor: boolean;
  onCambiar: (v: boolean) => void;
}) {
  const ayudaNo = tipo === 'reel' ? 'Ya está el contenido: va directo a «Por editar».' : 'Normalmente las historias no se graban.';
  return (
    <div className="campo">
      <span className="campo-etiqueta" id="etiqueta-grabar">
        {tipo === 'reel' ? '¿Hay que grabarlo?' : '¿Hay que grabarla?'}
      </span>
      <div className="segmentado" role="radiogroup" aria-labelledby="etiqueta-grabar">
        <button type="button" role="radio" aria-checked={!valor} className={!valor ? 'activo' : ''} onClick={() => onCambiar(false)}>
          No
        </button>
        <button type="button" role="radio" aria-checked={valor} className={valor ? 'activo' : ''} onClick={() => onCambiar(true)}>
          <Icono nombre="camara" tam={16} /> Sí, se graba
        </button>
      </div>
      <span className="campo-ayuda">{valor ? 'Saldrá en «Por grabar» de Hoy.' : ayudaNo}</span>
    </div>
  );
}

/** Textarea que crece con el contenido. */
export function TextoAuto(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [props.value]);
  return <textarea rows={1} {...props} ref={ref} />;
}

/**
 * Día u hora. Además de al cambiar, avisa al salir del campo: en el iPhone la
 * rueda de la hora no siempre avisa hasta que se cierra. Vacío = null; la hora
 * va sin segundos.
 */
export function EntradaFechaHora({
  tipo,
  valor,
  onCambiar,
  ...resto
}: { tipo: 'date' | 'time'; valor: string | null; onCambiar: (v: string | null) => void } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'onChange' | 'onBlur'
>) {
  const avisar = (v: string) => {
    const nuevo = (tipo === 'time' ? v.slice(0, 5) : v) || null;
    if (nuevo !== (valor || null)) onCambiar(nuevo);
  };
  return <input {...resto} type={tipo} value={valor ?? ''} onChange={(e) => avisar(e.target.value)} onBlur={(e) => avisar(e.target.value)} />;
}

/** Quita el foco del campo en el que se escribe, para que se guarde lo que tenga a medias (p. ej. la rueda de la hora). */
export function soltarFoco() {
  const activo = document.activeElement;
  if (activo instanceof HTMLElement && activo !== document.body) activo.blur();
}

export function NumeroPasos({ valor, onCambiar, min = 0, max = 99, etiqueta }: { valor: number; onCambiar: (n: number) => void; min?: number; max?: number; etiqueta: string }) {
  return (
    <div className="numero-pasos">
      <button type="button" className="boton-icono" onClick={() => onCambiar(Math.max(min, valor - 1))} aria-label={`Menos ${etiqueta}`}>
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        value={valor}
        min={min}
        max={max}
        aria-label={etiqueta}
        onChange={(e) => onCambiar(Math.min(max, Math.max(min, Number(e.target.value) || 0)))}
      />
      <button type="button" className="boton-icono" onClick={() => onCambiar(Math.min(max, valor + 1))} aria-label={`Más ${etiqueta}`}>
        +
      </button>
    </div>
  );
}

export function Vacio({ titulo, children, icono = 'calendario' }: { titulo: string; children?: ReactNode; icono?: Parameters<typeof Icono>[0]['nombre'] }) {
  return (
    <div className="vacio">
      <Icono nombre={icono} tam={36} />
      <h2>{titulo}</h2>
      {children}
    </div>
  );
}

/** Cierra un menú al pulsar fuera. */
export function useClickFuera(ref: React.RefObject<HTMLElement | null>, activo: boolean, alPulsarFuera: () => void) {
  useEffect(() => {
    if (!activo) return;
    const f = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) alPulsarFuera();
    };
    document.addEventListener('pointerdown', f);
    return () => document.removeEventListener('pointerdown', f);
  }, [ref, activo, alPulsarFuera]);
}
