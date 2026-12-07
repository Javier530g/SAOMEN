import { TIPOS_EVENTO, TIPOS_PIEZA, type TipoEvento, type TipoPieza } from '../modelo/tipos';
import { ETIQUETA_TIPO, ETIQUETA_TIPO_EVENTO } from '../modelo/catalogo';
import { Icono, ICONO_EVENTO, ICONO_TIPO } from './Icono';

/** Lo que se añade: una pieza de contenido o algo de la agenda (reunión, grabación…). */
export type Que = TipoPieza | TipoEvento;

/** Cómo se pide el título de lo que va en la agenda. */
export const TITULO_AGENDA: Record<TipoEvento, { etiqueta: string; ejemplo: string }> = {
  grabacion: { etiqueta: 'Qué se graba', ejemplo: 'Montaje de Navidad' },
  reunion: { etiqueta: 'De qué es', ejemplo: 'Presentar la planificación de enero' },
  entrega: { etiqueta: 'Qué se entrega', ejemplo: 'Vídeo de Navidad' },
  otro: { etiqueta: 'Qué hay que hacer *', ejemplo: 'Comprar el fondo blanco' },
};

export const esDeAgenda = (q: Que): q is TipoEvento => (TIPOS_EVENTO as readonly string[]).includes(q);

/**
 * «¿Qué es?»: botones grandes con icono, en dos filas (contenido y agenda).
 * Sustituye al desplegable «Tipo de tarea».
 */
export function SelectorQue({
  valor,
  onCambiar,
  soloAgenda = false,
}: {
  valor: Que;
  onCambiar: (q: Que) => void;
  /** En la ficha de una tarea ya creada solo se cambia entre los de la agenda. */
  soloAgenda?: boolean;
}) {
  const boton = (q: Que, etiqueta: string, icono: Parameters<typeof Icono>[0]['nombre']) => (
    <button type="button" key={q} className={`que-${q} ${valor === q ? 'activo' : ''}`} aria-pressed={valor === q} onClick={() => onCambiar(q)}>
      <span className="selector-que-icono">
        <Icono nombre={icono} tam={22} />
      </span>
      {etiqueta}
    </button>
  );
  return (
    <div className="selector-que-grupos">
      {!soloAgenda && (
        <div className="selector-que-grupo">
          <span className="selector-que-titulo">Contenido</span>
          <div className="selector-que">{TIPOS_PIEZA.map((t) => boton(t, ETIQUETA_TIPO[t], ICONO_TIPO[t]))}</div>
        </div>
      )}
      <div className="selector-que-grupo">
        {!soloAgenda && <span className="selector-que-titulo">Agenda</span>}
        <div className="selector-que">{TIPOS_EVENTO.map((t) => boton(t, ETIQUETA_TIPO_EVENTO[t], ICONO_EVENTO[t]))}</div>
      </div>
    </div>
  );
}
