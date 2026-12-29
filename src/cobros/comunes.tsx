import { useCallback, type CSSProperties } from 'react';
import type { FechaISO, Mes, MetodoPago } from '../modelo/tipos';
import { METODOS_PAGO } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { hoyISO, mesActual, MESES, nombreMes, partesMes } from '../logica/fechas';
import { diaConMes } from '../web/comunesWeb';
import { ivaQueLlega } from '../logica/cuentaIva';
import {
  clientesDeCobros,
  condicionesDe,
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
    (cobroId: string, plazoId: string, llego: FechaISO = hoyISO()) => {
      const c = datos.cobros.find((x) => x.id === cobroId);
      if (!c) return;
      const p = plazosDe(c, mesDeCuota(plazoId) ?? mesActual()).find((x) => x.id === plazoId);
      if (!p || noSeCobra(p)) return;
      const ya = estaCobrado(p);
      // El dinero no puede haber llegado mañana.
      const dia = llego > hoyISO() ? hoyISO() : llego;
      const metodo = condicionesDe(c, clientesDeCobros(datos.clientes, datos.clientesWeb), datos.condicionesCobro)?.metodo ?? null;
      const nuevo = ya ? desmarcarCobrado(c, p) : marcarCobrado(c, p, dia, metodo);
      acciones.guardarCobro(nuevo);
      const cuando = dia === hoyISO() ? '' : ` · llegó el ${diaConMes(dia).replace(/^\S+ /, '')}`;
      aviso(ya ? 'Vuelve a estar sin cobrar' : conIvaAparte(`Cobrado: ${formatoEuros(pendienteDe(p))}${cuando}`, ivaQueLlega(c, nuevo)), 'ok', () => acciones.guardarCobro(c));
    },
    [datos.cobros, datos.clientes, datos.clientesWeb, datos.condicionesCobro, acciones, aviso],
  );
}

/** El texto de un aviso de cobro, con cuánto de eso es IVA (para pasarlo a su cuenta). */
export const conIvaAparte = (texto: string, iva: number) => (iva > 0 ? `${texto} · ${formatoEuros(iva)} son IVA` : texto);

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
 * Gráfico de barras mes a mes: cada barra es lo que toca cobrar ese mes, que
 * se va llenando de verde con lo cobrado; lo que falta va en verde claro si
 * está por llegar y en rojo si se ha retrasado. Cada barra se toca para ver
 * el mes. Las alturas no se animan.
 */
export function GraficoCobros({ meses, elegido, onElegir }: { meses: MesCobros[]; elegido?: Mes; onElegir: (m: Mes) => void }) {
  const actual = mesActual();
  const maximo = Math.max(1, ...meses.map((m) => m.cobrado + m.pendiente));
  return (
    <div className="grafico-cobros" role="list">
      {meses.map((m) => {
        const pasado = m.mes < actual;
        const total = m.cobrado + m.pendiente;
        return (
          <button
            key={m.mes}
            role="listitem"
            className={`grafico-cobros-mes ${m.mes === actual ? 'actual' : ''} ${m.mes === elegido ? 'elegido' : ''} ${total === 0 ? 'sin-nada' : ''}`}
            style={{ '--alto': total / maximo } as CSSProperties}
            aria-current={m.mes === elegido ? 'true' : undefined}
            onClick={() => onElegir(m.mes)}
            aria-label={`${nombreMes(m.mes)}: cobrado ${formatoEuros(m.cobrado)}${m.pendiente ? `, ${pasado ? 'sin cobrar' : 'por cobrar'} ${formatoEuros(m.pendiente)}` : ''}`}
          >
            <span className="grafico-cobros-zona">
              {total > 0 && (
                <span className="grafico-cobros-cifra">
                  <span className="cifra-larga">{eurosCortos(total).replace(/\u00a0€$/, '')}</span>
                  <span className="cifra-corta">{eurosMini(total)}</span>
                </span>
              )}
              <span className="grafico-cobros-barra">
                {m.pendiente > 0 && <span className={`grafico-cobros-falta ${pasado ? 'retraso' : ''}`} style={{ flexGrow: m.pendiente }} />}
                {m.cobrado > 0 && <span className="grafico-cobros-cobrado" style={{ flexGrow: m.cobrado }} />}
              </span>
            </span>
            <span className="grafico-cobros-nombre">{mesCorto(m.mes)}</span>
          </button>
        );
      })}
    </div>
  );
}
