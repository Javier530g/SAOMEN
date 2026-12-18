import { useState, type ReactNode } from 'react';
import type { Cobro, FechaISO, Mes, Plazo } from '../modelo/tipos';
import { NumeroPasos } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { diasDelMes, hoyISO, mesActual, mesDeFecha, nombreMes, nombreMesCapital, partesMes, sumarMeses } from '../logica/fechas';
import { useDatos } from '../estado/DatosProvider';
import { baseDe, fechaCuota, formatoEuros, IVA_GENERAL, ivaDentro, masIva, mesDeCuota, plazosDe, SIN_IVA, ultimoPago, type Marca, type ModoIva } from '../logica/cobros';
import { diaConMes } from '../web/comunesWeb';
import { mesCorto } from './comunes';
import { diaYMes, estadoVisual, ICONO_ESTADO, ImporteCasilla, LeyendaCuotas, type EstadoVisual } from './visual';

/**
 * Piezas que comparten crear y editar un cobro: elegir el mes, el día y
 * hasta cuándo con botones grandes, y ver (y tocar) cómo quedará.
 */

const dos = (n: number) => String(n).padStart(2, '0');

/** Un apartado con su pregunta y un iconito. */
export function Seccion({ icono, titulo, children }: { icono: Parameters<typeof Icono>[0]['nombre']; titulo: string; children: ReactNode }) {
  return (
    <section className="seccion-paso">
      <h3 className="pregunta-secundaria">
        <span className="pregunta-secundaria-icono">
          <Icono nombre={icono} tam={15} />
        </span>
        {titulo}
      </h3>
      {children}
    </section>
  );
}


/** Elegir un mes en una rejilla de 12, con el año arriba (de `min` a `max`). */
export function ElegirMes({ valor, onCambiar, min, max }: { valor: Mes; onCambiar: (m: Mes) => void; min: Mes; max: Mes }) {
  const [anio, setAnio] = useState(partesMes(valor)[0]);
  const actual = mesActual();
  const [primero] = partesMes(min);
  const [ultimo] = partesMes(max);
  return (
    <div className="elegir-mes-rejilla">
      <div className="elegir-mes-anio">
        <button type="button" className="boton-icono" disabled={anio <= primero} onClick={() => setAnio(anio - 1)} aria-label="Año anterior">
          <Icono nombre="izq" />
        </button>
        <b>{anio}</b>
        <button type="button" className="boton-icono" disabled={anio >= ultimo} onClick={() => setAnio(anio + 1)} aria-label="Año siguiente">
          <Icono nombre="der" />
        </button>
      </div>
      <div className="elegir-mes-meses" role="radiogroup" aria-label={`Meses de ${anio}`}>
        {Array.from({ length: 12 }, (_, i) => {
          const m = `${anio}-${dos(i + 1)}`;
          const fuera = m < min || m > max;
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={m === valor}
              aria-label={`${nombreMesCapital(m)}${m === actual ? ' (este mes)' : ''}`}
              disabled={fuera}
              className={`elegir-mes-boton ${m === valor ? 'activo' : ''} ${m === actual ? 'actual' : ''} ${m < actual ? 'pasado' : ''}`}
              onClick={() => onCambiar(m)}
            >
              {mesCorto(m)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const DIAS_RAPIDOS = [1, 5, 10, 15, 20, 25, 31];

/** El día del mes en que se cobra: los de siempre a un toque, y «Otro» para cualquiera. */
export function ChipsDia({ dia, onCambiar }: { dia: number; onCambiar: (d: number) => void }) {
  const [otro, setOtro] = useState(!DIAS_RAPIDOS.includes(dia));
  return (
    <div className="chips-filtro chips-dia" role="radiogroup" aria-label="Día del mes">
      {DIAS_RAPIDOS.map((d) => (
        <button
          key={d}
          type="button"
          role="radio"
          aria-checked={!otro && dia === d}
          aria-label={d === 31 ? 'El último día del mes' : `El día ${d}`}
          className={`chip-filtro chip-dia ${!otro && dia === d ? 'activo' : ''} ${d === 31 ? 'chip-dia-ultimo' : ''}`}
          onClick={() => {
            setOtro(false);
            onCambiar(d);
          }}
        >
          {d === 31 ? 'Último' : d}
        </button>
      ))}
      <button type="button" role="radio" aria-checked={otro} className={`chip-filtro chip-dia chip-dia-ultimo ${otro ? 'activo' : ''}`} onClick={() => setOtro(true)}>
        Otro
      </button>
      {otro && (
        <select className="chips-dia-otro" aria-label="Elige el día" value={dia} onChange={(e) => onCambiar(Number(e.target.value))}>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
            <option key={d} value={d}>
              {d === 31 ? 'Último día del mes' : `Día ${d}`}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

const DURACIONES = [3, 6, 12];

/** Hasta cuándo: sin fin, unos meses de los típicos u otro número. `null` = sin fin. */
export function ChipsDuracion({ meses, inicio, onCambiar }: { meses: number | null; inicio: Mes; onCambiar: (n: number | null) => void }) {
  const [otro, setOtro] = useState(meses !== null && !DURACIONES.includes(meses));
  return (
    <div className="duracion-cobro">
      <div className="chips-filtro" role="radiogroup" aria-label="Hasta cuándo">
        <button
          type="button"
          role="radio"
          aria-checked={meses === null}
          className={`chip-filtro ${meses === null ? 'activo' : ''}`}
          onClick={() => {
            setOtro(false);
            onCambiar(null);
          }}
        >
          <span aria-hidden="true">∞</span> Sin fin
        </button>
        {DURACIONES.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={!otro && meses === n}
            className={`chip-filtro ${!otro && meses === n ? 'activo' : ''}`}
            onClick={() => {
              setOtro(false);
              onCambiar(n);
            }}
          >
            {n === 12 ? '1 año' : `${n} meses`}
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={otro}
          className={`chip-filtro ${otro ? 'activo' : ''}`}
          onClick={() => {
            setOtro(true);
            if (meses === null) onCambiar(12);
          }}
        >
          Otro
        </button>
      </div>
      {otro && meses !== null && <NumeroPasos etiqueta="meses" valor={meses} min={1} max={60} onCambiar={onCambiar} />}
      <span className="duracion-cobro-texto">
        {meses === null ? (
          <>Hasta que lo deis de baja.</>
        ) : (
          <>
            De {nombreMes(inicio, false)} a <b>{nombreMes(sumarMeses(inicio, meses - 1))}</b> · {meses === 1 ? '1 mes' : `${meses} meses`}
          </>
        )}
      </span>
    </div>
  );
}

export const TEXTO_ESTADO: Record<EstadoVisual, string> = {
  cobrado: 'cobrado',
  parcial: 'cobrado en parte',
  retrasado: 'por cobrar, ya ha pasado',
  hoy: 'se cobra hoy',
  pendiente: 'por cobrar',
  nada: 'no se cobra',
};

/** La frase de una cuota: «450 € el día 1 de cada mes, desde octubre, sin fecha de fin.» */
export function FraseCuota({ centimos, dia, inicio, meses }: { centimos: number | null; dia: number; inicio: Mes; meses: number | null }) {
  return (
    <>
      {centimos ? (
        <>
          <b>{formatoEuros(centimos)}</b> {dia === 31 ? 'el último día' : `el día ${dia}`}
        </>
      ) : dia === 31 ? (
        'El último día'
      ) : (
        `El día ${dia}`
      )}{' '}
      de cada mes, desde {nombreMes(inicio)}
      {meses ? (
        <>
          {' '}
          hasta {nombreMes(sumarMeses(inicio, meses - 1))} ({meses === 1 ? '1 mes' : `${meses} meses`}
          {centimos ? <>: {formatoEuros(centimos * meses)} en total</> : null}).
        </>
      ) : (
        ', sin fecha de fin.'
      )}
    </>
  );
}

/**
 * Cómo quedarán los meses de una cuota: cada casilla se toca para marcarla
 * (por cobrar → cobrado → no se cobra). Los meses que ya tenían pagos no se
 * tocan aquí: se cambian en su calendario.
 */
export function AsiQuedaraMeses({
  resultado,
  final,
  inicio,
  meses,
  dia,
  centimos,
  marcas,
  onMarcas,
  pista,
  presupuesto = false,
  conFrase = true,
}: {
  /** Cómo queda sin lo marcado aquí. */
  resultado: Cobro | null;
  /** Y con lo marcado. */
  final: Cobro | null;
  inicio: Mes;
  /** null = sin fin. */
  meses: number | null;
  dia: number;
  centimos: number | null;
  marcas: ReadonlyMap<string, Marca>;
  onMarcas: (m: ReadonlyMap<string, Marca>) => void;
  /** Al crearlo: avisar de los meses ya pasados que salen por cobrar. */
  pista: boolean;
  presupuesto?: boolean;
  conFrase?: boolean;
}) {
  const hoy = hoyISO();
  const actual = mesActual();
  // Al menos un año y, si empieza antes, todos los meses hasta hoy (para marcar los ya pasados).
  let hastaHoy = 0;
  for (let m = inicio; m <= actual && hastaHoy < 120; m = sumarMeses(m, 1)) hastaHoy++;
  const largo = Math.max(12, hastaHoy + 2);
  const vista = Array.from({ length: meses ? Math.min(meses, largo) : largo }, (_, i) => sumarMeses(inicio, i));
  const ultimoVisto = vista[vista.length - 1];
  const porMes = (x: Cobro | null) => new Map(x?.mensual ? plazosDe(x, ultimoVisto).map((p) => [mesDeCuota(p.id) ?? '', p]) : []);
  const casillas = porMes(final);
  const sinMarcas = porMes(resultado);
  const tocable = (m: Mes) => !presupuesto && !!casillas.get(m) && !sinMarcas.get(m)?.pagos.length;
  const siguiente = (e: EstadoVisual): Marca => (e === 'cobrado' ? 'nada' : e === 'nada' ? 'pendiente' : 'cobrado');
  const porDecidir = pista ? vista.filter((m) => tocable(m) && estadoVisual(casillas.get(m)!, hoy) === 'retrasado') : [];
  const marcar = (m: Mes, marca: Marca) => onMarcas(new Map([...marcas, [m, marca]]));

  return (
    <div className="campo-completo vista-cuotas">
      <div className="calendario-cuotas-meses">
        {vista.map((m) => {
          const p = casillas.get(m);
          const fecha = fechaCuota(m, dia);
          const e = p ? estadoVisual(p, hoy) : fecha < hoy ? 'retrasado' : fecha === hoy ? 'hoy' : 'pendiente';
          const importe = p ? p.importe : centimos;
          const dentro = (
            <>
              <span className="casilla-mes-nombre">{mesCorto(m)}</span>
              <span className="casilla-mes-icono">
                <Icono nombre={ICONO_ESTADO[e]} tam={15} />
              </span>
              {e !== 'nada' && importe ? <ImporteCasilla centimos={importe} /> : <span className="casilla-mes-importe">{e === 'nada' ? 'no' : '—'}</span>}
            </>
          );
          const clase = `casilla-mes ec-${e} ${m === actual ? 'actual' : ''}`;
          return tocable(m) ? (
            <button
              key={m}
              type="button"
              className={clase}
              onClick={() => marcar(m, siguiente(e))}
              aria-label={`${nombreMesCapital(m)}: ${TEXTO_ESTADO[e]}. Tocar para ${siguiente(e) === 'cobrado' ? 'marcarlo cobrado' : siguiente(e) === 'nada' ? 'que no se cobre' : 'dejarlo por cobrar'}`}
            >
              {dentro}
            </button>
          ) : (
            <span key={m} className={clase}>
              {dentro}
            </span>
          );
        })}
      </div>
      {final && <LeyendaCuotas />}
      {porDecidir.length > 0 && (
        <div className="pista-marcar">
          <span className="pista-marcar-texto">
            <Icono nombre="alerta" tam={16} />
            <span>
              {porDecidir.length === 1
                ? 'Un mes ya ha pasado y sale por cobrar. Tócalo si ya os lo han pagado o si no se cobra.'
                : `${porDecidir.length} meses ya han pasado y salen por cobrar. Tócalos si ya os los han pagado o si no se cobran.`}
            </span>
          </span>
          {porDecidir.length > 1 && (
            <button type="button" className="boton boton-suave boton-pequeno" onClick={() => onMarcas(new Map([...marcas, ...porDecidir.map((m) => [m, 'cobrado'] as const)]))}>
              <Icono nombre="check" tam={16} /> Todos cobrados
            </button>
          )}
        </div>
      )}
      {conFrase && (
        <p className="vista-cuotas-frase">
          <FraseCuota centimos={centimos} dia={dia} inicio={inicio} meses={meses} />
        </p>
      )}
    </div>
  );
}

/**
 * Cómo quedan los plazos de un cobro de una vez: cada uno se toca para
 * marcarlo como ya cobrado. Con un solo pago, además, las dos fechas que
 * cuentan: de qué mes es y cuándo llegó el dinero.
 */
export function VistaPlazos({
  plazos,
  fijos,
  presupuesto,
  onTocar,
}: {
  plazos: Plazo[];
  /** Los que no se pueden tocar aquí (ya tenían pagos, o es un presupuesto). */
  fijos: boolean[];
  presupuesto: boolean;
  onTocar: (i: number) => void;
}) {
  const hoy = hoyISO();
  const solo = plazos.length === 1 ? plazos[0] : null;
  const llego = solo ? ultimoPago(solo) : null;
  const nombre = (p: Plazo, i: number) => (plazos.length === 1 ? (p.alEntregar ? 'Al entregar' : 'Pago único') : `Plazo ${i + 1}`);
  return (
    <div className="campo-completo vista-cuotas">
      <div className="tira-plazos-pasos">
        {plazos.map((p, i) => {
          const e = presupuesto ? 'pendiente' : estadoVisual(p, hoy);
          const u = ultimoPago(p);
          return (
            <button
              key={p.id}
              type="button"
              className={`paso-plazo ec-${e} ${fijos[i] ? 'fijo' : ''}`}
              disabled={fijos[i]}
              aria-pressed={fijos[i] ? undefined : e === 'cobrado'}
              aria-label={`${nombre(p, i)}, ${formatoEuros(p.importe)}: ${e === 'cobrado' ? 'cobrado' : 'por cobrar'}`}
              onClick={() => onTocar(i)}
            >
              <span className="paso-plazo-cabeza">
                <span className="paso-plazo-icono">
                  <Icono nombre={ICONO_ESTADO[e]} tam={13} />
                </span>
                {nombre(p, i)}
              </span>
              <b>{formatoEuros(p.importe)}</b>
              <span className="paso-plazo-cuando">
                {u && (e === 'cobrado' || e === 'parcial') ? `Llegó el ${diaYMes(u.fecha)}` : `${p.alEntregar ? 'Al entregar · ' : ''}${diaConMes(p.fecha)}`}
              </span>
            </button>
          );
        })}
      </div>
      {solo && !presupuesto && (
        <div className="dos-fechas">
          <span className="dos-fechas-una">
            <Icono nombre="calendario" tam={15} /> Es de <b>{nombreMes(mesDeFecha(solo.fecha), false)}</b>
          </span>
          {llego ? (
            <span className="dos-fechas-una ec-cobrado">
              <Icono nombre="check" tam={15} /> Llegó el <b>{diaYMes(llego.fecha)}</b>
            </span>
          ) : (
            <span className="dos-fechas-una ec-pendiente">
              <Icono nombre="euro" tam={15} /> Aún sin cobrar
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** Una fecha, con atajos para las de siempre. */
export function ElegirFecha({ valor, onCambiar, max, rapidas }: { valor: FechaISO; onCambiar: (f: FechaISO) => void; max?: FechaISO; rapidas: [string, FechaISO][] }) {
  return (
    <div className="elegir-fecha">
      <div className="chips-filtro" role="radiogroup" aria-label="Fechas rápidas">
        {rapidas.map(([texto, f]) => (
          <button key={texto} type="button" role="radio" aria-checked={valor === f} className={`chip-filtro ${valor === f ? 'activo' : ''}`} onClick={() => onCambiar(f)}>
            {texto}
          </button>
        ))}
      </div>
      <label className="elegir-fecha-otra">
        <Icono nombre="calendario" tam={18} />
        <span className="elegir-fecha-texto">{diaConMes(valor)}</span>
        <input type="date" value={valor} max={max} aria-label="Elegir otra fecha" onChange={(e) => e.target.value && onCambiar(e.target.value)} />
        <span className="elegir-fecha-cambiar">Otro día</span>
      </label>
    </div>
  );
}


export function ayer(hoy: FechaISO): FechaISO {
  const d = Number(hoy.slice(8, 10));
  if (d > 1) return `${hoy.slice(0, 8)}${String(d - 1).padStart(2, '0')}`;
  const mes = sumarMeses(hoy.slice(0, 7), -1);
  return `${mes}-${String(diasDelMes(mes)).padStart(2, '0')}`;
}

export const finDeMes = (f: FechaISO): FechaISO => `${f.slice(0, 7)}-${String(diasDelMes(f.slice(0, 7))).padStart(2, '0')}`;


// ---------- IVA ----------

/** El IVA que se pone a lo nuevo (Ajustes de Cobros): normalmente, 21 % encima del precio. */
export function useIvaNuevo(): ModoIva {
  const { datos } = useDatos();
  const pct = datos.ajustes.iva.porDefecto;
  return pct > 0 ? masIva(pct) : SIN_IVA;
}

/** «+ IVA 21 %», «IVA incluido» o «Sin IVA». */
export function textoModoIva(m: ModoIva): string {
  if (m.pct <= 0) return 'Sin IVA';
  return m.incluido ? `IVA incluido (${m.pct} %)` : `+ IVA ${m.pct} %`;
}

/**
 * Cómo va el IVA del importe que se escribe: sin IVA y se le suma (lo
 * normal), con el IVA ya dentro (un precio cerrado) o sin IVA. Con
 * `bloqueado`, solo se enseña (y por qué no se puede cambiar).
 */
export function ElegirIva({ valor, onCambiar, bloqueado }: { valor: ModoIva; onCambiar: (m: ModoIva) => void; bloqueado?: string | null }) {
  const nuevo = useIvaNuevo();
  const pct = valor.pct || nuevo.pct || IVA_GENERAL;
  if (bloqueado) {
    return (
      <p className="iva-fijo">
        <span className="iva-fijo-chip">{textoModoIva(valor)}</span>
        <span className="tenue pequeno">{bloqueado}</span>
      </p>
    );
  }
  const opciones: { texto: string; modo: ModoIva; activo: boolean }[] = [
    { texto: `+ IVA ${pct} %`, modo: { pct, incluido: false }, activo: valor.pct > 0 && !valor.incluido },
    { texto: 'IVA incluido', modo: { pct, incluido: true }, activo: valor.pct > 0 && valor.incluido },
    { texto: 'Sin IVA', modo: SIN_IVA, activo: valor.pct <= 0 },
  ];
  return (
    <div className="chips-filtro chips-iva" role="radiogroup" aria-label="IVA">
      {opciones.map((o) => (
        <button key={o.texto} type="button" role="radio" aria-checked={o.activo} className={`chip-filtro ${o.activo ? 'activo' : ''}`} onClick={() => onCambiar(o.modo)}>
          {o.texto}
        </button>
      ))}
    </div>
  );
}

/**
 * Lo que pagará el cliente y cuánto es IVA, con una barrita de dos colores:
 * lo vuestro y lo de Hacienda. `total` con IVA; `pct` 0 = sin IVA.
 */
export function LineaIva({ total, pct, sufijo = '' }: { total: number | null; pct: number; sufijo?: string }) {
  if (total === null || total <= 0) return null;
  if (pct <= 0) {
    return (
      <p className="linea-iva">
        <span>
          Sin IVA: el cliente pagará <b>{formatoEuros(total)}</b>
          {sufijo}
        </span>
      </p>
    );
  }
  const iva = ivaDentro(total, pct);
  const base = baseDe(total, pct);
  return (
    <div className="linea-iva">
      <span>
        El cliente pagará <b>{formatoEuros(total)}</b>
        {sufijo}
      </span>
      <span className="linea-iva-barra" aria-hidden="true">
        <span className="linea-iva-base" style={{ flexGrow: base }} />
        <span className="linea-iva-iva" style={{ flexGrow: iva }} />
      </span>
      <span className="linea-iva-partes">
        <span>
          <i className="linea-iva-punto linea-iva-punto-base" /> {formatoEuros(base)} para vosotros
        </span>
        <span>
          <i className="linea-iva-punto linea-iva-punto-iva" /> {formatoEuros(iva)} de IVA ({pct} %)
        </span>
      </span>
    </div>
  );
}
