import { useCallback, type CSSProperties } from 'react';
import type { Cobro, FechaISO, Mes, MetodoPago, Pago } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Icono } from '../componentes/Icono';
import { hoyISO, mesActual, MESES, nombreMes, partesMes } from '../logica/fechas';
import { cuantoFalta } from '../logica/web';
import {
  cobradoDe,
  cuotaEn,
  cuotaFinal,
  desmarcarCobrado,
  estadoPlazo,
  estaCobrado,
  eurosCortos,
  formatoEuros,
  marcarCobrado,
  mesDeCuota,
  nombrePlazo,
  pendienteDe,
  plazosDe,
  ultimoPago,
  type ClienteCobro,
  type ItemPlazo,
  type MesCobros,
  type ResumenCobro,
} from '../logica/cobros';
import { diaConMes } from '../web/comunesWeb';
import { Monograma } from '../web/visual';

export const ETIQUETA_METODO: Record<MetodoPago, string> = {
  transferencia: 'Transferencia',
  bizum: 'Bizum',
  tarjeta: 'Tarjeta',
  efectivo: 'Efectivo',
  otro: 'Otro',
};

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
      if (!p) return;
      const ya = estaCobrado(p);
      acciones.guardarCobro(ya ? desmarcarCobrado(c, p) : marcarCobrado(c, p, hoyISO()));
      aviso(ya ? 'Vuelve a estar sin cobrar' : `Cobrado: ${formatoEuros(pendienteDe(p))}`, 'ok', () => acciones.guardarCobro(c));
    },
    [datos.cobros, acciones, aviso],
  );
}

/** Cuándo se cobró o cuándo toca, en palabras. */
export function cuandoPlazo(i: ItemPlazo, hoy: FechaISO): { texto: string; clase: string } {
  const p = i.plazo;
  const estado = estadoPlazo(p, hoy);
  if (estado === 'cobrado') {
    const u = ultimoPago(p);
    return { texto: u ? `Cobrado el ${diaConMes(u.fecha).toLowerCase()}${u.metodo ? ` · ${ETIQUETA_METODO[u.metodo]}` : ''}` : 'Cobrado', clase: 'cobrado' };
  }
  const dia = diaConMes(p.fecha);
  if (estado === 'retrasado') return { texto: `${cuantoFalta(p.fecha, hoy)} · ${dia}`, clase: 'retrasado' };
  if (estado === 'hoy') return { texto: 'Hoy', clase: 'hoy' };
  return { texto: `${cuantoFalta(p.fecha, hoy)} · ${dia}`, clase: '' };
}

/**
 * Un plazo en una lista: el círculo para marcarlo cobrado, de quién es y
 * cuándo toca, y cuánto falta.
 */
export function FilaPlazo({
  item,
  cliente,
  concepto,
  hoy,
  mostrarCliente = true,
  soloPlazo = false,
  onMarcar,
  onAbrir,
}: {
  item: ItemPlazo;
  cliente?: ClienteCobro;
  concepto: string;
  hoy: FechaISO;
  mostrarCliente?: boolean;
  /** Dentro de un cobro: solo el plazo («Plazo 2 de 3»), sin cliente ni concepto. */
  soloPlazo?: boolean;
  onMarcar: () => void;
  onAbrir: () => void;
}) {
  const p = item.plazo;
  const cobrado = estaCobrado(p);
  const parcial = !cobrado && cobradoDe(p) > 0;
  const cuando = cuandoPlazo(item, hoy);
  const titulo = soloPlazo ? textoPlazo(item) : mostrarCliente ? (cliente?.nombre ?? 'Cliente borrado') : concepto;
  const marcar = cobrado ? 'Marcar sin cobrar' : 'Marcar cobrado';
  return (
    <div className={`fila-plazo estado-${cuando.clase || 'pendiente'}`} style={colorCliente(cliente)}>
      <button className="plazo-check" onClick={onMarcar} aria-label={`${marcar}: ${titulo}, ${textoPlazo(item)}`} title={marcar}>
        <span className="plazo-circulo">{cobrado ? <Icono nombre="check" tam={16} /> : <Icono nombre="euro" tam={15} />}</span>
      </button>
      <button className="fila-plazo-cuerpo" onClick={onAbrir}>
        {mostrarCliente && !soloPlazo && <Monograma cliente={cliente} tam={34} />}
        <span className="fila-plazo-textos">
          <span className="fila-plazo-titulo">{titulo}</span>
          {!soloPlazo && <span className="fila-plazo-detalle">{[mostrarCliente && concepto, textoPlazo(item)].filter(Boolean).join(' · ')}</span>}
          <span className={`fila-plazo-cuando ${cuando.clase}`}>{cuando.texto}</span>
        </span>
        <span className="fila-plazo-importe">
          <b>{formatoEuros(cobrado ? p.importe : pendienteDe(p))}</b>
          {parcial && <span>de {formatoEuros(p.importe)}</span>}
          {p.facturado && (
            <span className="fila-plazo-factura" title="Factura enviada">
              <Icono nombre="factura" tam={13} /> Factura
            </span>
          )}
        </span>
      </button>
    </div>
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
export function GraficoCobros({ meses, onElegir }: { meses: MesCobros[]; onElegir: (m: Mes) => void }) {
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
            className={`grafico-cobros-mes ${m.mes === actual ? 'actual' : ''} ${pasado ? 'pasado' : ''}`}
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

/** Un cobro en una tarjeta: qué es, cuánto se ha cobrado y lo siguiente. */
export function TarjetaCobro({
  cobro,
  concepto,
  resumen,
  hoy,
  presupuesto = false,
  onAbrir,
}: {
  cobro: Cobro;
  concepto: string;
  resumen: ResumenCobro;
  hoy: FechaISO;
  presupuesto?: boolean;
  onAbrir: () => void;
}) {
  const sig = resumen.proximo;
  const etiqueta = cobro.mensual ? 'Cada mes' : cobro.origen === 'proyecto' ? 'Proyecto' : cobro.origen === 'pack' ? 'Pack de horas' : 'Cobro';
  const total = presupuesto ? cobro.plazos.reduce((n, p) => n + p.importe, 0) : resumen.total;
  return (
    <button className={`tarjeta tarjeta-cobro ${resumen.retrasado > 0 ? 'con-retraso' : ''}`} onClick={onAbrir}>
      <span className="tarjeta-cobro-cabecera">
        <span className="tarjeta-cobro-icono">
          <Icono nombre={cobro.mensual ? 'calendario' : cobro.origen === 'proyecto' ? 'navegador' : cobro.origen === 'pack' ? 'bateria' : 'euro'} tam={20} />
        </span>
        <span className="tarjeta-cobro-nombre">
          <b>{concepto}</b>
          <span className="tenue">{presupuesto ? 'Presupuesto: aún es una propuesta' : etiqueta}</span>
        </span>
        <span className="tarjeta-cobro-total">
          {cobro.mensual ? (
            <>
              <b>{formatoEuros(cuotaEn(cobro, mesActual()) || cuotaFinal(cobro))}</b>
              <span className="tenue">al mes</span>
            </>
          ) : (
            <b>{formatoEuros(total)}</b>
          )}
        </span>
      </span>
      {!presupuesto && (
        <>
          <BarraCobro resumen={resumen} />
          <span className="tarjeta-cobro-pie">
            {resumen.retrasado > 0 ? (
              <span className="peligro-texto">{formatoEuros(resumen.retrasado)} con retraso</span>
            ) : resumen.pendiente > 0 ? (
              <span>Faltan {formatoEuros(resumen.pendiente)}</span>
            ) : resumen.terminado ? (
              <span className="ok-texto">
                <Icono nombre="check" tam={14} /> Todo cobrado
              </span>
            ) : (
              <span className="ok-texto">Al día</span>
            )}
            {sig && !resumen.terminado && (
              <span className="tenue">
                Siguiente: {formatoEuros(pendienteDe(sig))} · {sig.fecha === hoy ? 'hoy' : diaConMes(sig.fecha).toLowerCase()}
              </span>
            )}
          </span>
        </>
      )}
    </button>
  );
}

/** Un pago que ha llegado: de quién, de qué, cuánto y cuándo. */
export function FilaPagoLlegado({ item, pago, cliente, concepto, onAbrir }: { item: ItemPlazo; pago: Pago; cliente?: ClienteCobro; concepto: string; onAbrir: () => void }) {
  return (
    <button className="fila-pago" onClick={onAbrir}>
      <Monograma cliente={cliente} tam={30} />
      <span className="fila-pago-textos">
        <b>{cliente?.nombre ?? 'Cliente borrado'}</b>
        <span className="tenue">
          {concepto} · {textoPlazo(item)}
        </span>
      </span>
      <span className="fila-pago-importe">
        <b>{formatoEuros(pago.importe)}</b>
        <span className="tenue">
          {diaConMes(pago.fecha)}
          {pago.metodo && ` · ${ETIQUETA_METODO[pago.metodo]}`}
        </span>
      </span>
      <Icono nombre="der" tam={16} className="tenue" />
    </button>
  );
}
