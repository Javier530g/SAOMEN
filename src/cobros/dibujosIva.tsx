import type { CSSProperties } from 'react';
import type { Cobro, Mes } from '../modelo/tipos';
import { Icono } from '../componentes/Icono';
import { cuotaEn, eurosCortos, formatoEuros, ivaDentro } from '../logica/cobros';
import { mesActual, sumarMeses } from '../logica/fechas';
import { mesCorto } from './comunes';

/**
 * Dibujos para entender el IVA y lo que paga cada cliente: la cuenta «lo
 * vuestro + el IVA = lo que paga el cliente», barritas de lo que paga mes a
 * mes y las tres formas de poner el IVA. Verde es lo vuestro, ámbar el IVA y
 * azul lo nuevo. Son ayuda visual: el texto de al lado dice lo mismo.
 */

/** Lo vuestro + el IVA = lo que paga el cliente, con las cifras. `total` lleva el IVA. */
export function EcuacionIva({ total, pct, sufijo = '' }: { total: number; pct: number; sufijo?: string }) {
  const iva = pct > 0 ? ivaDentro(total, pct) : 0;
  const base = total - iva;
  const texto = pct > 0
    ? `${formatoEuros(base)} para vosotros más ${formatoEuros(iva)} de IVA: el cliente paga ${formatoEuros(total)}${sufijo}`
    : `Sin IVA: el cliente paga ${formatoEuros(total)}${sufijo}, todo para vosotros`;
  return (
    <div className={`ecuacion-iva ${pct > 0 ? '' : 'sin-iva'}`} role="img" aria-label={texto}>
      <span className="ecuacion-caja ecuacion-vuestro">
        <span className="ecuacion-barra" aria-hidden="true">
          <i className="eb-base" />
        </span>
        <b>{formatoEuros(base)}</b>
        <span>para vosotros</span>
      </span>
      {pct > 0 && (
        <>
          <span className="ecuacion-signo" aria-hidden="true">+</span>
          <span className="ecuacion-caja ecuacion-iva-caja">
            <span className="ecuacion-barra" aria-hidden="true">
              <i className="eb-iva" />
            </span>
            <b>{formatoEuros(iva)}</b>
            <span>IVA {pct} %</span>
          </span>
        </>
      )}
      <span className="ecuacion-signo" aria-hidden="true">=</span>
      <span className="ecuacion-caja ecuacion-total">
        <span className="ecuacion-barra" aria-hidden="true">
          <i className="eb-base" style={{ flexGrow: Math.max(1, base) }} />
          {pct > 0 && <i className="eb-iva" style={{ flexGrow: Math.max(1, iva) }} />}
        </span>
        <b>{formatoEuros(total)}</b>
        <span>paga el cliente{sufijo}</span>
      </span>
    </div>
  );
}

// ---------- Barritas de lo que paga ----------

type Barrita = [alto: number, tipo: 'antes' | 'nuevo' | 'vacio'];

function MiniBarras({ barras, icono }: { barras: Barrita[]; icono?: 'lapiz' | 'enlace' | 'parar' }) {
  return (
    <span className="mini-barras" aria-hidden="true">
      {barras.map(([alto, tipo], i) => (
        <span key={i} className={`mini-barra mb-${tipo}`} style={{ '--alto': `${alto}%` } as CSSProperties} />
      ))}
      {icono && (
        <span className="mini-barras-icono">
          <Icono nombre={icono} tam={12} />
        </span>
      )}
    </span>
  );
}

/** Sigue pagando lo mismo. */
export const DibujoSigueIgual = () => <MiniBarras barras={[[62, 'antes'], [62, 'antes'], [62, 'antes'], [62, 'antes']]} />;
/** Pasa al precio del plan (o empieza a pagarlo). */
export const DibujoPrecioPlan = ({ empieza = false }: { empieza?: boolean }) => (
  <MiniBarras barras={empieza ? [[0, 'vacio'], [0, 'vacio'], [78, 'nuevo'], [78, 'nuevo']] : [[52, 'antes'], [52, 'antes'], [84, 'nuevo'], [84, 'nuevo']]} />
);
/** Otro precio, a mano. */
export const DibujoOtroPrecio = () => <MiniBarras barras={[[52, 'antes'], [52, 'antes'], [66, 'nuevo'], [66, 'nuevo']]} icono="lapiz" />;
/** Deja de pagar (o no paga cuota). */
export const DibujoSinCuota = ({ pagaba = true }: { pagaba?: boolean }) => (
  <MiniBarras barras={pagaba ? [[58, 'antes'], [58, 'antes'], [0, 'vacio'], [0, 'vacio']] : [[0, 'vacio'], [0, 'vacio'], [0, 'vacio'], [0, 'vacio']]} icono="parar" />
);
/** Un cobro suyo pasa a ser la cuota del plan. */
export const DibujoUsarCobro = () => <MiniBarras barras={[[58, 'antes'], [58, 'antes'], [58, 'nuevo'], [58, 'nuevo']]} icono="enlace" />;
/** Uno a uno: cada cliente con lo suyo. */
export function DibujoUnoAUno() {
  return (
    <span className="dibujo-uno-a-uno" aria-hidden="true">
      {[70, 45, 85].map((ancho, i) => (
        <span key={i} className="dua-fila">
          <i className="dua-punto" />
          <i className="dua-barra" style={{ width: `${ancho}%` }} />
        </span>
      ))}
    </span>
  );
}

/** Son cosas distintas: dos cobros. */
export const DibujoDosCobros = () => <MiniBarras barras={[[40, 'antes'], [70, 'nuevo'], [40, 'antes'], [70, 'nuevo']]} />;

// ---------- Las formas de poner el IVA ----------

/** Precio + IVA encima. */
export function DibujoMasIva() {
  return (
    <span className="dibujo-modo-iva" aria-hidden="true">
      <span className="dmi-base" style={{ flexGrow: 4 }} />
      <span className="dmi-mas">+</span>
      <span className="dmi-iva" style={{ flexGrow: 1 }} />
    </span>
  );
}

/** Un precio cerrado con el IVA dentro. */
export function DibujoIvaDentro() {
  return (
    <span className="dibujo-modo-iva dmi-cerrado" aria-hidden="true">
      <span className="dmi-base" style={{ flexGrow: 4 }} />
      <span className="dmi-iva" style={{ flexGrow: 1 }} />
    </span>
  );
}

/** Sin IVA: todo es vuestro. */
export function DibujoSinIva() {
  return (
    <span className="dibujo-modo-iva" aria-hidden="true">
      <span className="dmi-base" style={{ flexGrow: 1 }} />
    </span>
  );
}

// ---------- Lo que paga mes a mes ----------

/**
 * Lo que pagará unos meses alrededor del cambio: antes en gris, desde el
 * cambio en azul (lo que no se cobra, una rayita). `antes` y `despues` son
 * la cuota sin y con lo decidido.
 */
export function LineaMeses({ antes, despues, desde, n = 6 }: { antes: Cobro | null; despues: Cobro; desde: Mes; n?: number }) {
  const primero = sumarMeses(desde, -2);
  const meses = Array.from({ length: n }, (_, i) => sumarMeses(primero, i));
  const valores = meses.map((m) => ({ m, v: cuotaEn(despues, m), antes: antes ? cuotaEn(antes, m) : 0 }));
  const max = Math.max(1, ...valores.map((x) => Math.max(x.v, x.antes)));
  const actual = mesActual();
  return (
    <div className="linea-meses" role="img" aria-label={valores.map((x) => `${mesCorto(x.m)}: ${x.v ? formatoEuros(x.v) : 'nada'}`).join(', ')}>
      {valores.map((x) => {
        const cambia = x.m >= desde;
        return (
          <span key={x.m} className={`linea-mes ${cambia ? 'cambia' : ''} ${x.m === actual ? 'actual' : ''}`}>
            <span className="linea-mes-cifra">{x.v ? eurosCortos(x.v) : '—'}</span>
            <span className="linea-mes-hueco">
              {x.v > 0 && <span className="linea-mes-barra" style={{ height: `${Math.max(8, (x.v / max) * 100)}%` }} />}
            </span>
            <span className="linea-mes-nombre">{mesCorto(x.m)}</span>
          </span>
        );
      })}
    </div>
  );
}

// ---------- La hucha y las dos cuentas ----------

/** Una hucha con una moneda entrando: el dinero que no es vuestro, apartado. */
export function DibujoHucha() {
  return (
    <svg className="dibujo-hucha" viewBox="0 0 64 64" aria-hidden="true">
      <circle className="hucha-moneda" cx="32" cy="11" r="7" />
      <path className="hucha-moneda-linea" d="M29 11h6" />
      <rect className="hucha-tarro" x="12" y="22" width="40" height="34" rx="10" />
      <rect className="hucha-ranura" x="24" y="21" width="16" height="4" rx="2" />
      <rect className="hucha-nivel" x="16" y="40" width="32" height="12" rx="6" />
    </svg>
  );
}

/** Dos huchas, la vuestra y la del IVA, con una moneda pasando de una a otra. */
export function DibujoCuentas() {
  return (
    <svg className="dibujo-cuentas" viewBox="0 0 64 64" aria-hidden="true">
      <path className="cuentas-flecha" d="M17 17 C 24 6, 40 6, 47 17" />
      <path className="cuentas-flecha" d="M42 15.5 L47.5 17.5 L48.5 11.5" />
      <circle className="cuentas-moneda" cx="32" cy="9" r="4.5" />
      <rect className="cuenta-vuestra" x="4" y="23" width="26" height="34" rx="8" />
      <rect className="cuenta-vuestra-nivel" x="8.5" y="34" width="17" height="18.5" rx="4.5" />
      <rect className="cuenta-iva" x="34" y="23" width="26" height="34" rx="8" />
      <rect className="cuenta-iva-nivel" x="38.5" y="43" width="17" height="9.5" rx="4.5" />
    </svg>
  );
}

// ---------- Cuándo se paga el IVA ----------

/** Al facturar: cada mes cuenta, se haya cobrado o no. */
export function DibujoAlFacturar() {
  return (
    <span className="dibujo-cuando-iva" aria-hidden="true">
      <span className="dci-mes dci-lleno" />
      <span className="dci-mes dci-lleno" />
      <span className="dci-mes dci-lleno" />
      <span className="dci-icono">
        <Icono nombre="factura" tam={13} />
      </span>
    </span>
  );
}

/** Al cobrar: solo lo que ha llegado. */
export function DibujoAlCobrar() {
  return (
    <span className="dibujo-cuando-iva" aria-hidden="true">
      <span className="dci-mes dci-lleno" />
      <span className="dci-mes" />
      <span className="dci-mes dci-lleno" />
      <span className="dci-icono">
        <Icono nombre="euro" tam={13} />
      </span>
    </span>
  );
}
