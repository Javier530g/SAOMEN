import type { CSSProperties } from 'react';
import type { ClienteWeb, EstadoProyecto, FechaISO, TipoProyecto } from '../modelo/tipos';
import { Icono } from '../componentes/Icono';
import { formatoMinutos, horasCortas, iniciales, textoSobre, type EstadoPack } from '../logica/web';
import { ETIQUETA_ESTADO_PROYECTO, ETIQUETA_TIPO_PROYECTO, ICONO_PROYECTO } from './catalogoWeb';

/**
 * Dibujos de la parte web: el círculo de cada cliente, el icono de cada
 * proyecto, el anillo de horas, los pasos del proyecto, la batería de los
 * packs y el gráfico de la semana. Sin animaciones al aparecer: solo cambian
 * (con transform) cuando cambia el dato.
 */

/** Círculo con las iniciales del cliente, en su color. */
export function Monograma({ cliente, tam = 44 }: { cliente?: Pick<ClienteWeb, 'nombre' | 'color'>; tam?: number }) {
  const color = cliente?.color ?? '#9a9189';
  return (
    <span
      className="monograma"
      aria-hidden="true"
      style={{ '--fondo-monograma': color, color: textoSobre(color), width: tam, height: tam, fontSize: Math.round(tam * 0.38) } as CSSProperties}
    >
      {iniciales(cliente?.nombre ?? '')}
    </span>
  );
}

/** Icono del tipo de proyecto (web, tienda, landing) en una baldosa del color del cliente. */
export function IconoProyecto({ tipo, tam = 44 }: { tipo: TipoProyecto; tam?: number }) {
  return (
    <span className="icono-proyecto" title={ETIQUETA_TIPO_PROYECTO[tipo]} style={{ width: tam, height: tam }}>
      <Icono nombre={ICONO_PROYECTO[tipo]} tam={Math.round(tam * 0.5)} />
    </span>
  );
}

/**
 * Anillo con lo gastado de las horas previstas: en el color del cliente,
 * ámbar a partir del 85 % y rojo si se ha pasado. Sin horas previstas, un reloj.
 */
export function AnilloHoras({ usados, total, tam = 52, grosor = 4 }: { usados: number; total: number | null; tam?: number; grosor?: number }) {
  const frac = total ? Math.min(1, usados / total) : 0;
  const nivel = total === null ? 'sin-total' : usados > total ? 'pasado' : frac >= 0.85 ? 'aviso' : 'ok';
  const r = 18 - grosor / 2;
  const largo = 2 * Math.PI * r;
  const pct = total ? Math.round((usados / total) * 100) : 0;
  return (
    <span
      className={`anillo-horas anillo-${nivel}`}
      style={{ width: tam, height: tam }}
      role="img"
      aria-label={total === null ? `${formatoMinutos(usados)} apuntadas` : `${formatoMinutos(usados)} de ${formatoMinutos(total)} (${pct} %)`}
    >
      <svg viewBox="0 0 36 36" width={tam} height={tam} aria-hidden="true">
        <circle cx="18" cy="18" r={r} className="anillo-pista" strokeWidth={grosor} />
        {frac > 0 && (
          <circle
            cx="18"
            cy="18"
            r={r}
            className="anillo-arco"
            strokeWidth={grosor}
            strokeDasharray={`${largo * frac} ${largo}`}
            transform="rotate(-90 18 18)"
          />
        )}
      </svg>
      <span className="anillo-centro" style={{ fontSize: Math.max(10, Math.round(tam * 0.24)) }}>
        {total === null ? <Icono nombre="reloj" tam={Math.round(tam * 0.38)} /> : `${pct}%`}
      </span>
    </span>
  );
}

/** Los pasos por los que pasa un proyecto (el pausado se sale del camino). */
export const PASOS_PROYECTO: EstadoProyecto[] = ['propuesta', 'en-curso', 'revision', 'entregado'];
const PASO_CORTO: Record<EstadoProyecto, string> = {
  propuesta: 'Propuesta',
  'en-curso': 'En curso',
  revision: 'Revisión',
  entregado: 'Entregado',
  pausado: 'Pausado',
};

/** Cuatro rayitas: por qué paso va el proyecto. */
export function PasosProyecto({ estado }: { estado: EstadoProyecto }) {
  const i = PASOS_PROYECTO.indexOf(estado);
  return (
    <span className={`pasos-proyecto proyecto-${estado}`} role="img" aria-label={`Estado: ${ETIQUETA_ESTADO_PROYECTO[estado]}`}>
      {PASOS_PROYECTO.map((p, n) => (
        <span key={p} className={n <= i ? 'hecho' : ''} />
      ))}
    </span>
  );
}

/** Los pasos en grande, para tocarlos y cambiar el estado; y aparte, pausar. */
export function SelectorEstadoProyecto({ estado, onCambiar }: { estado: EstadoProyecto; onCambiar: (e: EstadoProyecto) => void }) {
  const i = PASOS_PROYECTO.indexOf(estado);
  const pausado = estado === 'pausado';
  return (
    <div className={`selector-estado proyecto-${estado}`}>
      <div className="pasos-grandes" role="radiogroup" aria-label="Estado del proyecto">
        {PASOS_PROYECTO.map((p, n) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={estado === p}
            className={`paso-grande ${n < i ? 'pasado' : ''} ${n === i ? 'actual' : ''}`}
            onClick={() => onCambiar(p)}
          >
            <span className="paso-grande-punto">{n < i || (n === i && p === 'entregado') ? <Icono nombre="check" tam={14} /> : n + 1}</span>
            <span className="paso-grande-texto">{PASO_CORTO[p]}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className={`boton boton-pequeno boton-pausa ${pausado ? 'activo' : ''}`}
        onClick={() => onCambiar(pausado ? 'en-curso' : 'pausado')}
        aria-pressed={pausado}
      >
        <Icono nombre={pausado ? 'play' : 'pausa'} tam={15} /> {pausado ? 'Reanudar' : 'Pausar'}
      </button>
    </div>
  );
}

/** Batería con lo que queda de un pack: verde, ámbar cuando queda poco y roja si se acabó. */
export function Bateria({ estado, grande = false }: { estado: EstadoPack; grande?: boolean }) {
  const frac = estado.total ? Math.max(0, Math.min(1, estado.quedan / estado.total)) : 0;
  return (
    <span
      className={`bateria nivel-${estado.nivel} ${grande ? 'bateria-grande' : ''}`}
      role="img"
      aria-label={estado.quedan > 0 ? `Quedan ${formatoMinutos(estado.quedan)} de ${formatoMinutos(estado.total)}` : 'Pack agotado'}
    >
      <span className="bateria-cuerpo">
        <span className="bateria-carga" style={{ transform: `scaleX(${frac})` }} />
        {estado.nivel === 'agotado' && <Icono nombre="rayo" tam={grande ? 16 : 12} />}
      </span>
      <span className="bateria-polo" />
    </span>
  );
}

export interface DiaGrafico {
  fecha: FechaISO;
  /** Lo de cada cliente ese día, para apilar los colores. */
  partes: { id: string; color: string; minutos: number }[];
}

const LETRA_DIA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

/**
 * Barras de la semana, de lunes a domingo, con el color de cada cliente
 * apilado. `sinLetras` cuando ya están los días encima (resumen).
 */
export function GraficoSemana({ dias, hoy, sinLetras = false }: { dias: DiaGrafico[]; hoy: FechaISO; sinLetras?: boolean }) {
  const totales = dias.map((d) => d.partes.reduce((n, p) => n + p.minutos, 0));
  const maximo = Math.max(120, ...totales);
  return (
    <div className={`grafico-semana ${sinLetras ? 'sin-letras' : ''}`} role="img" aria-label="Tiempo apuntado cada día de esta semana">
      {dias.map((d, i) => (
        <div key={d.fecha} className={`grafico-dia ${d.fecha === hoy ? 'hoy' : ''} ${d.fecha > hoy ? 'futuro' : ''}`}>
          <span className="grafico-valor">{totales[i] ? horasCortas(totales[i]) : ''}</span>
          <span className="grafico-barra">
            <span className="grafico-relleno" style={{ transform: `scaleY(${totales[i] / maximo})` }}>
              {d.partes.map((p) => (
                <span key={p.id} style={{ flexGrow: p.minutos, background: p.color }} />
              ))}
            </span>
          </span>
          {!sinLetras && <span className="grafico-letra">{LETRA_DIA[i]}</span>}
        </div>
      ))}
    </div>
  );
}
