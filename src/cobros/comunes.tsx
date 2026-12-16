import { useCallback, type CSSProperties } from 'react';
import type { Mes, MetodoPago } from '../modelo/tipos';
import { METODOS_PAGO } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { hoyISO, mesActual, MESES, nombreMes, partesMes } from '../logica/fechas';
import {
  desmarcarCobrado,
  estaCobrado,
  eurosCortos,
  formatoEuros,
  marcarCobrado,
  mesDeCuota,
  noSeCobra,
  nombrePlazo,
  pendienteDe,
  plazosDe,
  type ClienteCobro,
  type ItemPlazo,
  type MesCobros,
  type ResumenCobro,
} from '../logica/cobros';

export const ETIQUETA_METODO: Record<MetodoPago, string> = {
  transferencia: 'Transferencia',
  bizum: 'Bizum',
  tarjeta: 'Tarjeta',
  efectivo: 'Efectivo',
  otro: 'Otro',
};

/** Cómo ha pagado: unos chips, ninguno elegido si no se sabe. */
export function ChipsMetodo({ valor, onCambiar }: { valor: MetodoPago | null; onCambiar: (m: MetodoPago | null) => void }) {
  return (
    <div className="chips-filtro" role="radiogroup" aria-label="Cómo ha pagado">
      {METODOS_PAGO.map((m) => (
        <button key={m} type="button" role="radio" aria-checked={valor === m} className={`chip-filtro ${valor === m ? 'activo' : ''}`} onClick={() => onCambiar(valor === m ? null : m)}>
          {ETIQUETA_METODO[m]}
        </button>
      ))}
    </div>
  );
}

export const colorCliente = (c?: ClienteCobro) => ({ '--color-cliente': c?.color ?? 'var(--texto-3)' }) as CSSProperties;

/** «Cuota de diciembre», «Plazo 2 de 3»… */
export const textoPlazo = (i: Pick<ItemPlazo, 'plazo' | 'n' | 'de'>) => nombrePlazo(i, (m) => nombreMes(m, false));

/** Para las barras en el móvil, donde no cabe más: «450», «2,7k», «12k». */
export function eurosMini(centimos: number): string {
  const euros = Math.round(centimos / 100);
  if (euros < 1000) return String(euros);
  const miles = euros < 10000 ? Math.round(euros / 100) / 10 : Math.round(euros / 1000);
  return `${String(miles).replace('.', ',')}k`;
}

/** Mes corto para los gráficos: «dic». */
export const mesCorto = (m: Mes) => MESES[partesMes(m)[1] - 1].slice(0, 3);

/**
 * Marca un plazo como cobrado (o lo vuelve a dejar sin cobrar) desde una
 * lista, con «Deshacer». Trabaja con el cobro guardado, no con el que se ve
 * (que puede llevar la fecha de entrega del proyecto).
 */
export function useMarcarPlazo() {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  return useCallback(
    (cobroId: string, plazoId: string) => {
      const c = datos.cobros.find((x) => x.id === cobroId);
      if (!c) return;
      const p = plazosDe(c, mesDeCuota(plazoId) ?? mesActual()).find((x) => x.id === plazoId);
      if (!p || noSeCobra(p)) return;
      const ya = estaCobrado(p);
      acciones.guardarCobro(ya ? desmarcarCobrado(c, p) : marcarCobrado(c, p, hoyISO()));
      aviso(ya ? 'Vuelve a estar sin cobrar' : `Cobrado: ${formatoEuros(pendienteDe(p))}`, 'ok', () => acciones.guardarCobro(c));
    },
    [datos.cobros, acciones, aviso],
  );
}

/** Anillo con lo cobrado de un total (verde), y lo que va con retraso en rojo. */
export function AnilloCobro({ cobrado, total, retrasado = 0, tam = 84, grosor = 3.5 }: { cobrado: number; total: number; retrasado?: number; tam?: number; grosor?: number }) {
  const r = 18 - grosor / 2;
  const largo = 2 * Math.PI * r;
  const pct = total > 0 ? Math.min(1, cobrado / total) : 0;
  const pctRetraso = total > 0 ? Math.min(1 - pct, retrasado / total) : 0;
  return (
    <span className="anillo-cobro" style={{ width: tam, height: tam }} role="img" aria-label={`${Math.round(pct * 100)} % cobrado`}>
      <svg viewBox="0 0 36 36" width={tam} height={tam}>
        <circle cx="18" cy="18" r={r} className="anillo-cobro-pista" strokeWidth={grosor} />
        {pctRetraso > 0 && (
          <circle
            cx="18"
            cy="18"
            r={r}
            className="anillo-cobro-retraso"
            strokeWidth={grosor}
            strokeDasharray={`${pctRetraso * largo} ${largo}`}
            transform={`rotate(${-90 + pct * 360} 18 18)`}
          />
        )}
        {pct > 0 && (
          <circle cx="18" cy="18" r={r} className="anillo-cobro-relleno" strokeWidth={grosor} strokeDasharray={`${pct * largo} ${largo}`} transform="rotate(-90 18 18)" />
        )}
      </svg>
      <b>{Math.round(pct * 100)}%</b>
    </span>
  );
}

/** Barra fina de lo cobrado sobre el total (con lo retrasado en rojo). */
export function BarraCobro({ resumen }: { resumen: Pick<ResumenCobro, 'cobrado' | 'total' | 'retrasado'> }) {
  const { cobrado, total, retrasado } = resumen;
  const pct = total > 0 ? Math.min(1, cobrado / total) : 0;
  const pctRetraso = total > 0 ? Math.min(1 - pct, retrasado / total) : 0;
  return (
    <span className="barra-cobro" aria-hidden="true">
      <span className="barra-cobro-cobrado" style={{ transform: `scaleX(${pct})` }} />
      <span className="barra-cobro-retraso" style={{ left: `${pct * 100}%`, transform: `scaleX(${pctRetraso / (1 - pct || 1)})`, width: `${(1 - pct) * 100}%` }} />
    </span>
  );
}

/**
 * Gráfico de barras mes a mes: lo cobrado (verde) y lo que falta (gris si
 * está por llegar, rojo si se ha retrasado). Cada barra se toca para ver el mes.
 */
export function GraficoCobros({ meses, elegido, onElegir }: { meses: MesCobros[]; elegido?: Mes; onElegir: (m: Mes) => void }) {
  const actual = mesActual();
  const maximo = Math.max(1, ...meses.map((m) => m.cobrado + m.pendiente));
  return (
    <div className="grafico-cobros" role="list">
      {meses.map((m) => {
        const pasado = m.mes < actual;
        const alto = (v: number) => ({ transform: `scaleY(${v / maximo})` });
        return (
          <button
            key={m.mes}
            role="listitem"
            className={`grafico-cobros-mes ${m.mes === actual ? 'actual' : ''} ${m.mes === elegido ? 'elegido' : ''} ${pasado ? 'pasado' : ''}`}
            aria-current={m.mes === elegido ? 'true' : undefined}
            onClick={() => onElegir(m.mes)}
            aria-label={`${nombreMes(m.mes)}: cobrado ${formatoEuros(m.cobrado)}${m.pendiente ? `, ${pasado ? 'sin cobrar' : 'por cobrar'} ${formatoEuros(m.pendiente)}` : ''}`}
          >
            <span className="grafico-cobros-cifra">
              {m.cobrado + m.pendiente > 0 && (
                <>
                  <span className="cifra-larga">{eurosCortos(m.cobrado + m.pendiente).replace(/ €$/, '')}</span>
                  <span className="cifra-corta">{eurosMini(m.cobrado + m.pendiente)}</span>
                </>
              )}
            </span>
            <span className="grafico-cobros-barra">
              <span className={`grafico-cobros-falta ${pasado ? 'retraso' : ''}`} style={alto(m.cobrado + m.pendiente)} />
              <span className="grafico-cobros-cobrado" style={alto(m.cobrado)} />
            </span>
            <span className="grafico-cobros-nombre">{mesCorto(m.mes)}</span>
          </button>
        );
      })}
    </div>
  );
}
