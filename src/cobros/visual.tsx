import { useEffect, useMemo, useState } from 'react';
import type { Cobro, FechaISO, Mes, Pago, Plazo } from '../modelo/tipos';
import { Icono } from '../componentes/Icono';
import { mesActual, nombreMes, sumarMeses } from '../logica/fechas';
import { cuantoFalta } from '../logica/web';
import {
  aniosDeCuotas,
  cobradoDe,
  cuotasDelAnio,
  estadoPlazo,
  formatoEuros,
  mesDeCuota,
  pendienteDe,
  plazosDe,
  type ClienteCobro,
  type ItemPlazo,
} from '../logica/cobros';
import { diaConMes } from '../web/comunesWeb';
import { Monograma } from '../web/visual';
import { colorCliente, mesCorto } from './comunes';

/**
 * Cobros en grande: fichas cuadradas, el calendario de las cuotas y la tira
 * de plazos. Menos texto y más color: verde cobrado, rojo con retraso, gris
 * por llegar y rayado lo que no se cobra.
 */

export type EstadoVisual = 'cobrado' | 'parcial' | 'retrasado' | 'hoy' | 'pendiente' | 'nada';

export function estadoVisual(p: Plazo, hoy: FechaISO): EstadoVisual {
  const e = estadoPlazo(p, hoy);
  if (e === 'nada' || e === 'cobrado') return e;
  if (e === 'retrasado') return 'retrasado';
  return cobradoDe(p) > 0 ? 'parcial' : e;
}

/** «cuota nov», «plazo 2/3», «al entregar», «pago único». */
export function plazoCorto(i: Pick<ItemPlazo, 'plazo' | 'n' | 'de'>): string {
  const mes = mesDeCuota(i.plazo.id);
  if (i.de === 0 && mes) return `cuota ${mesCorto(mes)}`;
  if (i.de <= 1) return i.plazo.alEntregar ? 'al entregar' : 'pago único';
  return `plazo ${i.n}/${i.de}`;
}

/** Cuándo, en corto: «Hace 16 días», «Hoy», «Jue 31 dic», «Cobrado 16 dic», «No se cobra». */
export function cuandoCorto(p: Plazo, hoy: FechaISO): string {
  const e = estadoVisual(p, hoy);
  if (e === 'nada') return 'No se cobra';
  if (e === 'cobrado') {
    const u = p.pagos.reduce<Pago | null>((a, b) => (!a || b.fecha >= a.fecha ? b : a), null);
    return u ? `Cobrado ${diaConMes(u.fecha).toLowerCase().replace(/^\S+ /, '')}` : 'Cobrado';
  }
  if (p.fecha === hoy) return 'Hoy';
  if (p.fecha < hoy) return cuantoFalta(p.fecha, hoy);
  return diaConMes(p.fecha);
}

/** «15 nov». */
export const diaYMes = (f: FechaISO) => diaConMes(f).replace(/^\S+ /, '');

export const ICONO_ESTADO: Record<EstadoVisual, 'check' | 'alerta' | 'euro' | 'cerrar' | 'reloj'> = {
  cobrado: 'check',
  parcial: 'reloj',
  retrasado: 'alerta',
  hoy: 'euro',
  pendiente: 'euro',
  nada: 'cerrar',
};

// ---------- Ficha cuadrada de un plazo ----------

/**
 * Un plazo en grande: el cliente, cuánto y cuándo. Se toca para abrirlo. El
 * círculo de arriba lo marca cobrado en dos toques: el primero saca, en la
 * misma ficha, el botón para confirmarlo (se va solo si no se toca).
 */
export function BaldosaPlazo({
  item,
  cliente,
  concepto,
  hoy,
  onMarcar,
  onAbrir,
}: {
  item: ItemPlazo;
  cliente?: ClienteCobro;
  concepto: string;
  hoy: FechaISO;
  /** Con el día en que llegó el dinero (si se marca cobrado). */
  onMarcar: (llego: FechaISO) => void;
  onAbrir: () => void;
}) {
  const p = item.plazo;
  const e = estadoVisual(p, hoy);
  const nombre = cliente?.nombre ?? 'Cliente borrado';
  const importe = e === 'cobrado' || e === 'nada' ? p.importe : pendienteDe(p);
  const marcar = e === 'cobrado' ? 'Marcar sin cobrar' : 'Marcar cobrado';
  const [confirmando, setConfirmando] = useState(false);
  useEffect(() => {
    if (!confirmando) return;
    const t = setTimeout(() => setConfirmando(false), 6000);
    return () => clearTimeout(t);
  }, [confirmando]);
  return (
    <div className={`baldosa-plazo ec-${e} ${confirmando ? 'confirmando' : ''}`} style={colorCliente(cliente)}>
      <button className="baldosa-cuerpo" onClick={onAbrir} aria-label={`${nombre}, ${concepto}, ${plazoCorto(item)}: ${formatoEuros(importe)}, ${cuandoCorto(p, hoy)}`}>
        <Monograma cliente={cliente} tam={40} />
        <b className="baldosa-importe">{e === 'nada' ? '—' : formatoEuros(importe)}</b>
        <span className="baldosa-nombre">{nombre}</span>
        <span className="baldosa-concepto">
          {concepto} · {plazoCorto(item)}
        </span>
        <span className="baldosa-cuando">
          {e === 'parcial' ? `${formatoEuros(cobradoDe(p))} de ${formatoEuros(p.importe)}` : cuandoCorto(p, hoy)}
        </span>
      </button>
      {e !== 'nada' && (
        <button
          className="plazo-check baldosa-check"
          onClick={() => setConfirmando((v) => !v)}
          aria-label={`${marcar}: ${nombre}, ${plazoCorto(item)}`}
          aria-expanded={confirmando}
          title={marcar}
        >
          <span className="plazo-circulo">{e === 'cobrado' ? <Icono nombre="check" tam={16} /> : <Icono nombre="euro" tam={15} />}</span>
        </button>
      )}
      {confirmando && e !== 'cobrado' && p.fecha < hoy && (
        <div className="baldosa-confirmar baldosa-confirmar-llegada" role="group" aria-label="Cobrado: ¿cuándo llegó?">
          <span className="baldosa-confirmar-pregunta">
            ¿Cuándo llegó?
            <button className="boton-icono" onClick={() => setConfirmando(false)} aria-label="Cancelar">
              <Icono nombre="cerrar" tam={15} />
            </button>
          </span>
          <span className="baldosa-confirmar-fechas">
            <button
              className="boton boton-pequeno boton-primario boton-cobrado"
              onClick={() => {
                setConfirmando(false);
                onMarcar(hoy);
              }}
              aria-label="Cobrado, llegó hoy"
              autoFocus
            >
              Hoy
            </button>
            <button
              className="boton boton-pequeno boton-cobrado-suave"
              onClick={() => {
                setConfirmando(false);
                onMarcar(p.fecha);
              }}
              aria-label={`Cobrado, llegó el ${diaYMes(p.fecha)}, cuando tocaba`}
            >
              {diaYMes(p.fecha)}
            </button>
          </span>
        </div>
      )}
      {confirmando && (e === 'cobrado' || p.fecha >= hoy) && (
        <div className="baldosa-confirmar" role="group" aria-label={marcar}>
          <button
            className={`boton boton-pequeno ${e === 'cobrado' ? '' : 'boton-primario boton-cobrado'}`}
            onClick={() => {
              setConfirmando(false);
              onMarcar(hoy);
            }}
            autoFocus
          >
            {e === 'cobrado' ? (
              'Quitar el cobro'
            ) : (
              <>
                <Icono nombre="check" tam={16} /> Sí, cobrado
              </>
            )}
          </button>
          <button className="boton-icono" onClick={() => setConfirmando(false)} aria-label="Cancelar">
            <Icono nombre="cerrar" tam={16} />
          </button>
        </div>
      )}
    </div>
  );
}

// ---------- Calendario de las cuotas ----------

/** El importe de una casilla de mes. Con céntimos va sin «€», para que quepa en el móvil. */
export function ImporteCasilla({ centimos }: { centimos: number }) {
  const texto = formatoEuros(centimos);
  const corto = texto.includes(',') ? texto.replace(/\s€$/, '') : texto;
  return <span className={`casilla-mes-importe ${corto.length > 7 ? 'largo' : ''}`}>{corto}</span>;
}

/** Una casilla del calendario de cuotas. */
function CasillaCuota({ mes, plazo, hoy, onAbrir }: { mes: Mes; plazo: Plazo | null; hoy: FechaISO; onAbrir: () => void }) {
  const actual = mes === mesActual();
  if (!plazo) {
    return (
      <span className={`casilla-mes vacia ${actual ? 'actual' : ''}`} aria-label={`${nombreMes(mes)}: sin cuota`}>
        <span className="casilla-mes-nombre">{mesCorto(mes)}</span>
      </span>
    );
  }
  const e = estadoVisual(plazo, hoy);
  const pct = plazo.importe > 0 ? Math.min(1, cobradoDe(plazo) / plazo.importe) : 0;
  const texto: Record<EstadoVisual, string> = {
    cobrado: 'cobrado',
    parcial: `cobrado ${formatoEuros(cobradoDe(plazo))} de ${formatoEuros(plazo.importe)}`,
    retrasado: 'sin cobrar, con retraso',
    hoy: 'se cobra hoy',
    pendiente: 'por cobrar',
    nada: 'no se cobra',
  };
  return (
    <button
      className={`casilla-mes ec-${e} ${actual ? 'actual' : ''} ${mes > mesActual() ? 'futura' : ''}`}
      onClick={onAbrir}
      aria-label={`${nombreMes(mes)}: ${formatoEuros(plazo.importe)}, ${texto[e]}`}
    >
      {e === 'parcial' && <span className="casilla-mes-relleno" style={{ transform: `scaleY(${pct})` }} />}
      <span className="casilla-mes-nombre">{mesCorto(mes)}</span>
      <span className="casilla-mes-icono">
        <Icono nombre={ICONO_ESTADO[e]} tam={e === 'cobrado' ? 18 : 16} />
      </span>
      {e === 'nada' ? <span className="casilla-mes-importe">no</span> : <ImporteCasilla centimos={e === 'parcial' ? pendienteDe(plazo) : plazo.importe} />}
    </button>
  );
}

/**
 * Los doce meses de un año de una cuota, como un calendario: cada mes se
 * toca para apuntar el pago o decidir que no se cobra.
 */
export function CalendarioCuotas({ cobro, hoy, onAbrir }: { cobro: Cobro; hoy: FechaISO; onAbrir: (p: Plazo) => void }) {
  const anios = useMemo(() => aniosDeCuotas(cobro, hoy), [cobro, hoy]);
  const anioHoy = Number(hoy.slice(0, 4));
  const [anio, setAnio] = useState(anios.includes(anioHoy) ? anioHoy : anios[anios.length - 1]);
  const casillas = useMemo(() => cuotasDelAnio(cobro, anio), [cobro, anio]);
  const i = anios.indexOf(anio);
  return (
    <div className="calendario-cuotas">
      <div className="calendario-cuotas-anio">
        <button className="boton-icono" onClick={() => setAnio(anios[i - 1])} disabled={i <= 0} aria-label="Año anterior">
          <Icono nombre="izq" tam={18} />
        </button>
        <b>{anio}</b>
        <button className="boton-icono" onClick={() => setAnio(anios[i + 1])} disabled={i < 0 || i >= anios.length - 1} aria-label="Año siguiente">
          <Icono nombre="der" tam={18} />
        </button>
      </div>
      <div className="calendario-cuotas-meses">
        {casillas.map((x) => (
          <CasillaCuota key={x.mes} mes={x.mes} plazo={x.plazo} hoy={hoy} onAbrir={() => x.plazo && onAbrir(x.plazo)} />
        ))}
      </div>
    </div>
  );
}

/** Qué quiere decir cada color. */
export function LeyendaCuotas() {
  return (
    <span className="leyenda-cuotas">
      <span className="ec-cobrado">Cobrado</span>
      <span className="ec-pendiente">Por cobrar</span>
      <span className="ec-retrasado">Con retraso</span>
      <span className="ec-nada">No se cobra</span>
    </span>
  );
}

// ---------- Tira de plazos ----------

/**
 * Los plazos de un cobro puntual: una barra con un tramo por plazo (del
 * ancho de lo que vale) y, debajo, cada plazo para tocarlo.
 */
export function TiraPlazos({ cobro, hoy, presupuesto = false, onAbrir }: { cobro: Cobro; hoy: FechaISO; presupuesto?: boolean; onAbrir?: (p: Plazo) => void }) {
  const ps = plazosDe(cobro, mesActual());
  if (ps.length === 0) return null;
  const nombre = (i: number) => (ps.length === 1 ? (ps[0].alEntregar ? 'Al entregar' : 'Pago único') : `Plazo ${i + 1}`);
  return (
    <div className={`tira-plazos ${presupuesto ? 'presupuesto' : ''}`}>
      <BarraPlazos plazos={ps} hoy={hoy} />
      {onAbrir && (
        <div className="tira-plazos-pasos">
          {ps.map((p, i) => {
            const e = presupuesto ? 'pendiente' : estadoVisual(p, hoy);
            return (
              <button key={p.id} className={`paso-plazo ec-${e}`} onClick={() => onAbrir(p)}>
                <span className="paso-plazo-cabeza">
                  <span className="paso-plazo-icono">
                    <Icono nombre={ICONO_ESTADO[e]} tam={13} />
                  </span>
                  {nombre(i)}
                </span>
                <b>{formatoEuros(p.importe)}</b>
                <span className="paso-plazo-cuando">
                  {presupuesto
                    ? p.alEntregar
                      ? 'Al entregar'
                      : diaConMes(p.fecha)
                    : e === 'parcial'
                      ? `Faltan ${formatoEuros(pendienteDe(p))}`
                      : `${p.alEntregar && e !== 'cobrado' ? 'Al entregar · ' : ''}${cuandoCorto(p, hoy)}`}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Solo la barra: un tramo por plazo, lleno con lo cobrado. */
export function BarraPlazos({ plazos, hoy }: { plazos: Plazo[]; hoy: FechaISO }) {
  return (
    <span className="barra-plazos" aria-hidden="true">
      {plazos.map((p) => {
        const e = estadoVisual(p, hoy);
        const pct = p.importe > 0 ? Math.min(1, cobradoDe(p) / p.importe) : 0;
        return (
          <span key={p.id} className={`barra-plazos-tramo ec-${e}`} style={{ flexGrow: Math.max(1, p.importe) }}>
            <span className="barra-plazos-relleno" style={{ transform: `scaleX(${pct})` }} />
          </span>
        );
      })}
    </span>
  );
}

// ---------- Racha de meses ----------

/** Cómo va cada uno de los últimos meses de unas cuotas, juntas: un cuadradito por mes. */
export function RachaMeses({ cobros, hoy, atras = 5, adelante = 1 }: { cobros: Cobro[]; hoy: FechaISO; atras?: number; adelante?: number }) {
  const mensuales = cobros.filter((c) => c.mensual);
  if (mensuales.length === 0) return null;
  const actual = mesActual();
  const meses: Mes[] = [];
  for (let m = sumarMeses(actual, -atras); m <= sumarMeses(actual, adelante); m = sumarMeses(m, 1)) meses.push(m);
  const fin = meses[meses.length - 1];
  const delMes = new Map<Mes, Plazo[]>();
  for (const c of mensuales) {
    for (const p of plazosDe(c, fin)) {
      const m = mesDeCuota(p.id);
      if (m && m >= meses[0]) delMes.set(m, [...(delMes.get(m) ?? []), p]);
    }
  }
  const estado = (m: Mes): EstadoVisual | 'vacia' => {
    const ps = delMes.get(m) ?? [];
    if (!ps.length) return 'vacia';
    const es = ps.map((p) => estadoVisual(p, hoy));
    if (es.every((e) => e === 'nada')) return 'nada';
    if (es.includes('retrasado')) return 'retrasado';
    if (es.every((e) => e === 'cobrado' || e === 'nada')) return 'cobrado';
    if (es.includes('parcial')) return 'parcial';
    return es.includes('hoy') ? 'hoy' : 'pendiente';
  };
  return (
    <span className="racha-meses" aria-hidden="true">
      {meses.map((m) => (
        <span key={m} className={`racha-mes ec-${estado(m)} ${m === actual ? 'actual' : ''}`}>
          <span className="racha-mes-cuadro" />
          <span className="racha-mes-nombre">{mesCorto(m).charAt(0)}</span>
        </span>
      ))}
    </span>
  );
}
