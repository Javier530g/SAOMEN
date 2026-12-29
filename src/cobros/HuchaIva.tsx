import type { Cobro, FechaISO } from '../modelo/tipos';
import { partesFecha } from '../logica/fechas';
import { formatoEuros, ivaDelTrimestre, limiteTrimestre, mesesTrimestre, trimestreAnterior, trimestreDe, type IvaTrimestre, type Trimestre } from '../logica/cobros';
import { mesCorto } from './comunes';
import { diaYMes } from './visual';
import { FranjaPasar, useCuentaIva } from './CuentaIva';
import { DibujoHucha } from './dibujosIva';
import { BotonGuiaIva } from './GuiaIva';
import { Icono } from '../componentes/Icono';

/** Días de una fecha a otra. */
function diasEntre(a: FechaISO, b: FechaISO): number {
  const [x, y] = [a, b].map((f) => {
    const [anio, mes, dia] = partesFecha(f);
    return Date.UTC(anio, mes - 1, dia);
  });
  return Math.round((y - x) / 86400000);
}

/** «1.er trimestre», «2.º trimestre»… */
const nombreTrimestre = (t: Trimestre) => `${t.n === 1 || t.n === 3 ? `${t.n}.er` : `${t.n}.º`} trimestre`;

/** «oct – dic». */
function mesesDe(t: Trimestre): string {
  const { desde, hasta } = mesesTrimestre(t);
  return `${mesCorto(desde)} – ${mesCorto(hasta)}`;
}

/**
 * La hucha del IVA: lo que hay que apartar para Hacienda este trimestre y,
 * hasta que se paga, el del trimestre que acaba de terminar. Solo sale si hay
 * algo con IVA (lo de antes no lleva).
 */
export function HuchaIva({ cobros, presupuestos = [], hoy, criterioCaja }: { cobros: Cobro[]; presupuestos?: Cobro[]; hoy: FechaISO; criterioCaja: boolean }) {
  const actual = trimestreDe(hoy);
  const anterior = trimestreAnterior(actual);
  const ahora = ivaDelTrimestre(cobros, actual, criterioCaja, presupuestos);
  const antes = ivaDelTrimestre(cobros, anterior, criterioCaja, presupuestos);
  const limiteAntes = limiteTrimestre(anterior);
  const porPagar = antes.iva > 0 && hoy <= limiteAntes;
  const cuenta = useCuentaIva();
  if (ahora.iva === 0 && !porPagar && cuenta.porPasar === 0) return null;
  const dias = diasEntre(hoy, limiteAntes);

  return (
    <section className="tarjeta hucha-iva">
      <header className="hucha-iva-cabecera">
        <DibujoHucha />
        <div>
          <h2>Hucha del IVA</h2>
          <p className="tenue pequeno">Lo que no es vuestro: apartadlo para pagarlo a Hacienda cada trimestre.</p>
        </div>
      </header>

      {porPagar && (
        <div className="hucha-iva-pagar">
          <span>
            <b>{formatoEuros(antes.iva)}</b> del {nombreTrimestre(anterior)} ({mesesDe(anterior)})
          </span>
          <span className="hucha-iva-limite">
            Hay que pagarlo antes del {diaYMes(limiteAntes)}
            {dias >= 0 && <em>{dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : `quedan ${dias} días`}</em>}
          </span>
        </div>
      )}

      <CifraTrimestre t={actual} r={ahora} criterioCaja={criterioCaja} />

      {(cuenta.cobrado > 0 || cuenta.pasado > 0) && <FranjaPasar cuenta={cuenta} />}
      <BotonGuiaIva clase="guia-iva-hucha" />
    </section>
  );
}

function CifraTrimestre({ t, r, criterioCaja }: { t: Trimestre; r: IvaTrimestre; criterioCaja: boolean }) {
  return (
    <div className="hucha-iva-ahora">
      <span className="hucha-iva-cifra">
        <b>{formatoEuros(r.iva)}</b>
        <span className="tenue">
          de IVA en el {nombreTrimestre(t)} ({mesesDe(t)}){criterioCaja ? ', de lo cobrado' : ''} · se paga hasta el {diaYMes(limiteTrimestre(t))}
        </span>
      </span>
      {r.iva > 0 && (
        <>
          <span className="linea-iva-barra" aria-hidden="true">
            <span className="linea-iva-base" style={{ flexGrow: r.base }} />
            <span className="linea-iva-iva" style={{ flexGrow: r.iva }} />
          </span>
          <span className="linea-iva-partes">
            <span>
              <i className="linea-iva-punto linea-iva-punto-base" /> {formatoEuros(r.base)} para vosotros
            </span>
            <span>
              <i className="linea-iva-punto linea-iva-punto-iva" /> {formatoEuros(r.iva)} de IVA
            </span>
          </span>
          {r.sinCobrar > 0 && (
            <span className="hucha-iva-adelantar">
              <Icono nombre="alerta" tam={15} />
              <span>
                De ese IVA, <b>{formatoEuros(r.sinCobrar)}</b> es de lo que los clientes aún no han pagado: a Hacienda se le paga igual, así que hay que adelantarlo.
              </span>
            </span>
          )}
          {!criterioCaja && r.sinFactura > 0 && (
            <span className="tenue pequeno">De ese IVA, {formatoEuros(r.sinFactura)} es de cobros que aún no tienen la factura marcada.</span>
          )}
        </>
      )}
    </div>
  );
}
