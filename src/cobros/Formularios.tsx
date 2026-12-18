import { useMemo, type ReactElement } from 'react';
import type { FechaISO, Id, Mes, Pago, Plazo, TramoCuota } from '../modelo/tipos';
import { NumeroPasos } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { hoyISO, mesActual, nombreMesCapital, sumarMeses, partesFecha, diasDelMes } from '../logica/fechas';
import { nuevoId } from '../logica/util';
import { ajustarTotal, centimosDeTexto, escritoDe, formatoEuros, modoDe, repartir, sumaPagos, textoDeCentimos, totalEscrito, type ModoIva } from '../logica/cobros';
import { diaConMes } from '../web/comunesWeb';
import { DibujoEntrega, DibujoIguales, DibujoMedida, DibujoMitadEntrega, DibujoUnPago } from './dibujos';
import { ElegirIva, LineaIva } from './PiezasCobro';

// ---------- Precio y plazos (cobros sueltos, proyectos y packs) ----------

/** Cómo se cobra: en un pago, al entregar, mitad al empezar y mitad al entregar, en varios plazos o a mano. */
export type Forma = 'unico' | 'entrega' | 'mitad' | 'plazos' | 'medida';

export interface FilaEditable {
  id: Id;
  fecha: FechaISO;
  importe: string;
  alEntregar: boolean;
  pagos: Pago[];
  facturado: boolean;
}

export interface EstadoPrecio {
  /** El precio (vacío = sin precio), escrito como diga `iva`. */
  total: string;
  /** Cómo van escritos el precio y los plazos: sin IVA (se suma), con el IVA incluido o sin IVA. */
  iva: ModoIva;
  forma: Forma;
  /** En varios plazos: cuántos. */
  n: number;
  /** Fecha del primer pago (o del único). */
  inicio: FechaISO;
  filas: FilaEditable[];
}

/** El mismo día dentro de `n` meses (o el último del mes si es más corto). */
export function fechaMasMeses(f: FechaISO, n: number): FechaISO {
  const [a, m, d] = partesFecha(f);
  const mes = sumarMeses(`${a}-${String(m).padStart(2, '0')}`, n);
  return `${mes}-${String(Math.min(d, diasDelMes(mes))).padStart(2, '0')}`;
}

const fila = (fecha: FechaISO, importe: number, alEntregar = false): FilaEditable => ({
  id: nuevoId(),
  fecha,
  importe: textoDeCentimos(importe),
  alEntregar,
  pagos: [],
  facturado: false,
});

const hayPagos = (e: EstadoPrecio) => e.filas.some((f) => f.pagos.length > 0);

/** Una fila tal y como se guarda: con lo que paga el cliente (con el IVA, si lleva). */
const aPlazo = (f: FilaEditable, iva: ModoIva): Plazo => ({
  id: f.id,
  fecha: f.fecha,
  importe: totalEscrito(centimosDeTexto(f.importe) ?? 0, iva),
  iva: iva.pct,
  pagos: f.pagos,
  facturado: f.facturado,
  alEntregar: f.alEntregar,
});

/** Los plazos de una forma de pago (para las que no son «a mano»). */
function generar(e: EstadoPrecio, entrega: FechaISO | null): FilaEditable[] {
  const total = centimosDeTexto(e.total);
  if (!total || e.forma === 'medida') return e.filas;
  const alEntregar = entrega ?? fechaMasMeses(e.inicio, 1);
  switch (e.forma) {
    case 'unico':
      return [fila(e.inicio, total)];
    case 'entrega':
      return [fila(alEntregar, total, true)];
    case 'mitad': {
      const [a, b] = repartir(total, 2);
      return [fila(e.inicio, a), fila(alEntregar, b, true)];
    }
    case 'plazos':
      return repartir(total, e.n).map((imp, i) => fila(fechaMasMeses(e.inicio, i), imp));
  }
}

/**
 * El editor con unos plazos que ya hay (o vacío, para uno nuevo con el IVA
 * de siempre). Los importes se escriben como se pusieron: sin IVA (300 € + IVA),
 * con el IVA incluido (un precio redondo) o sin IVA.
 */
export function estadoPrecioInicial(plazos: Plazo[], forma: Forma, ivaNuevo: ModoIva): EstadoPrecio {
  const total = plazos.reduce((n, p) => n + p.importe, 0);
  const iva = plazos.length ? modoDe(total, plazos.find((p) => p.iva > 0)?.iva ?? 0) : ivaNuevo;
  const filas = plazos.map((p) => ({
    id: p.id,
    fecha: p.fecha,
    importe: textoDeCentimos(escritoDe(p.importe, iva)),
    alEntregar: p.alEntregar,
    pagos: p.pagos,
    facturado: p.facturado,
  }));
  return {
    total: plazos.length ? textoDeCentimos(filas.reduce((n, f) => n + (centimosDeTexto(f.importe) ?? 0), 0)) : '',
    iva,
    forma: plazos.length ? 'medida' : forma,
    n: 3,
    inicio: plazos[0]?.fecha ?? hoyISO(),
    filas,
  };
}

/** Los plazos que salen del editor, o el motivo por el que aún no valen. null en `plazos` = sin precio. */
export function validarPrecio(e: EstadoPrecio, entrega: FechaISO | null): { plazos: Plazo[] | null; error: string | null } {
  if (!e.total.trim()) return { plazos: null, error: hayPagos(e) ? 'Ya se ha cobrado algo: ponle precio.' : null };
  const total = centimosDeTexto(e.total);
  if (total === null) return { plazos: null, error: 'Escribe el precio en euros, por ejemplo 1200 o 1200,50.' };
  if (total === 0) return { plazos: null, error: 'El precio no puede ser 0 € (si no se cobra, déjalo vacío).' };
  const cobrado = e.filas.reduce((n, f) => n + sumaPagos(f.pagos), 0);
  if (totalEscrito(total, e.iva) < cobrado) return { plazos: null, error: `Ya se han cobrado ${formatoEuros(cobrado)}: el precio no puede ser menos.` };
  const filas = e.forma === 'medida' || hayPagos(e) ? e.filas : generar(e, entrega);
  if (filas.length === 0) return { plazos: null, error: 'Añade al menos un plazo.' };
  const plazos: Plazo[] = [];
  for (const [i, f] of filas.entries()) {
    const imp = centimosDeTexto(f.importe);
    if (imp === null) return { plazos: null, error: `El plazo ${i + 1} no tiene un importe válido.` };
    if (imp === 0) return { plazos: null, error: `El plazo ${i + 1} está a 0 €: quítalo.` };
    if (totalEscrito(imp, e.iva) < sumaPagos(f.pagos)) return { plazos: null, error: `Del plazo ${i + 1} ya se han cobrado ${formatoEuros(sumaPagos(f.pagos))}: no puede ser menos.` };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) return { plazos: null, error: `El plazo ${i + 1} no tiene fecha.` };
    plazos.push(aPlazo(f, e.iva));
  }
  // Se compara como está escrito (con el IVA de cada plazo pueden bailar los céntimos).
  const suma = filas.reduce((n, f) => n + (centimosDeTexto(f.importe) ?? 0), 0);
  if (suma !== total) return { plazos: null, error: `Los plazos suman ${formatoEuros(suma)} y el precio es ${formatoEuros(total)}.` };
  return { plazos, error: null };
}

/** Las formas de cobrar un precio, con su dibujo. */
const FORMAS: Record<Forma, { texto: string; ayuda: string; Dibujo: () => ReactElement }> = {
  mitad: { texto: 'Mitad y mitad', ayuda: 'al empezar y al entregar', Dibujo: DibujoMitadEntrega },
  entrega: { texto: 'Al entregar', ayuda: 'todo junto, al final', Dibujo: DibujoEntrega },
  unico: { texto: 'Un pago', ayuda: 'todo de una vez', Dibujo: DibujoUnPago },
  plazos: { texto: 'En plazos', ayuda: 'iguales, uno cada mes', Dibujo: DibujoIguales },
  medida: { texto: 'A medida', ayuda: 'tú pones cada pago', Dibujo: DibujoMedida },
};

/** Elegir cómo se cobra: tarjetas pequeñas, cada una con su dibujo. */
export function FormasPago({ formas, valor, onCambiar }: { formas: Forma[]; valor: Forma | null; onCambiar: (f: Forma) => void }) {
  return (
    <div className="formas-pago" role="radiogroup" aria-label="Cómo se cobra">
      {formas.map((f) => {
        const { texto, ayuda, Dibujo } = FORMAS[f];
        return (
          <button key={f} type="button" role="radio" aria-checked={valor === f} className={`forma-pago ${valor === f ? 'activo' : ''}`} onClick={() => onCambiar(f)}>
            <Dibujo />
            <b>{texto}</b>
            <span>{ayuda}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Cómo quedan los plazos (sin tocar): una ficha por pago, con su importe y su día. */
export function VistaPrecio({ filas, entrega, iva }: { filas: FilaEditable[]; entrega: FechaISO | null; iva: ModoIva }) {
  return (
    <div className="tira-plazos-pasos vista-precio">
      {filas.map((f, i) => (
        <span key={f.id} className="paso-plazo ec-pendiente">
          <span className="paso-plazo-cabeza">
            <span className="paso-plazo-icono">
              <Icono nombre={f.alEntregar ? 'entrega' : 'euro'} tam={13} />
            </span>
            {filas.length > 1 ? `Plazo ${i + 1}` : f.alEntregar ? 'Al entregar' : 'Pago único'}
          </span>
          <b>{formatoEuros(totalEscrito(centimosDeTexto(f.importe) ?? 0, iva))}</b>
          <span className="paso-plazo-cuando">{f.alEntregar ? (entrega ? `Al entregar · ${diaConMes(entrega)}` : 'Al entregar') : diaConMes(f.fecha)}</span>
        </span>
      ))}
    </div>
  );
}

/** Cada plazo a mano: su día y su importe (y, en proyectos, si va al entregar). */
export function FilasPlazos({
  valor: e,
  onCambiar,
  conEntrega = false,
  entrega = null,
}: {
  valor: EstadoPrecio;
  onCambiar: (e: EstadoPrecio) => void;
  conEntrega?: boolean;
  entrega?: FechaISO | null;
}) {
  const total = centimosDeTexto(e.total);
  const suma = e.filas.reduce((n, f) => n + (centimosDeTexto(f.importe) ?? 0), 0);
  const cambiarFila = (id: Id, cambios: Partial<FilaEditable>) => onCambiar({ ...e, filas: e.filas.map((f) => (f.id === id ? { ...f, ...cambios } : f)) });
  // Se cuadra como está escrito: lo cobrado de cada plazo, pasado a lo escrito.
  const ajustar = () => {
    if (total === null) return;
    const escritos = e.filas.map((f): Plazo => {
      const cobrado = sumaPagos(f.pagos);
      return { ...aPlazo(f, { pct: 0, incluido: false }), pagos: cobrado ? [{ fecha: f.fecha, importe: escritoDe(cobrado, e.iva), metodo: null }] : [] };
    });
    const { plazos } = ajustarTotal(escritos, total);
    const importes = new Map(plazos.map((p) => [p.id, p.importe]));
    onCambiar({ ...e, filas: e.filas.map((f) => ({ ...f, importe: textoDeCentimos(importes.get(f.id) ?? 0) })) });
  };
  return (
    <ul className="lista-filas-plazo">
      {e.filas.map((f, i) => {
        const cobrado = sumaPagos(f.pagos);
        return (
          <li key={f.id} className="fila-editar-plazo">
            <span className="fila-editar-plazo-n">{i + 1}</span>
            {conEntrega && (
              <label className="interruptor interruptor-pequeno">
                <input type="checkbox" checked={f.alEntregar} onChange={(ev) => cambiarFila(f.id, { alEntregar: ev.target.checked, fecha: ev.target.checked && entrega ? entrega : f.fecha })} />
                <span>Al entregar</span>
              </label>
            )}
            {f.alEntregar && entrega ? (
              <span className="tenue pequeno fila-editar-plazo-fecha">{diaConMes(entrega)}</span>
            ) : (
              <input type="date" aria-label={`Fecha del plazo ${i + 1}`} value={f.fecha} onChange={(ev) => ev.target.value && cambiarFila(f.id, { fecha: ev.target.value })} />
            )}
            <div className="entrada-euros entrada-euros-pequena">
              <input inputMode="decimal" aria-label={`Importe del plazo ${i + 1}`} value={f.importe} onChange={(ev) => cambiarFila(f.id, { importe: ev.target.value })} />
              <span>€</span>
            </div>
            {cobrado > 0 ? (
              <span className="fila-editar-plazo-cobrado" title="Lo que ya se ha cobrado de este plazo">
                {formatoEuros(cobrado)} cobrado
              </span>
            ) : (
              <button type="button" className="boton-icono" aria-label={`Quitar el plazo ${i + 1}`} onClick={() => onCambiar({ ...e, filas: e.filas.filter((x) => x.id !== f.id) })}>
                <Icono nombre="cerrar" tam={16} />
              </button>
            )}
          </li>
        );
      })}
      <li className="fila-editar-plazo-pie">
        <button
          type="button"
          className="boton boton-suave boton-pequeno"
          onClick={() => {
            const ultima = e.filas.at(-1);
            const falta = total !== null ? Math.max(0, total - suma) : 0;
            onCambiar({ ...e, filas: [...e.filas, fila(ultima ? fechaMasMeses(ultima.fecha, 1) : hoyISO(), falta)] });
          }}
        >
          <Icono nombre="mas" tam={16} /> Añadir un pago
        </button>
        {total !== null && suma !== total && (
          <>
            <span className="peligro-texto pequeno">
              Suman {formatoEuros(suma)} de {formatoEuros(total)}
            </span>
            {e.filas.length > 0 && (
              <button type="button" className="boton boton-pequeno" onClick={ajustar}>
                Cuadrar con el último
              </button>
            )}
          </>
        )}
      </li>
    </ul>
  );
}

/**
 * El precio y cómo se cobra. Mientras no se haya cobrado nada, se elige la
 * forma (un pago, al entregar, mitad y mitad, en plazos), cada una con su
 * dibujo, y los plazos se calculan solos; «A medida» deja cambiar cada uno.
 */
export function EditorPrecio({
  valor,
  onCambiar,
  conEntrega = false,
  entrega = null,
  etiqueta = 'Precio',
  fechaPagada = false,
  sinVista = false,
}: {
  valor: EstadoPrecio;
  onCambiar: (e: EstadoPrecio) => void;
  /** Proyectos: se puede cobrar al entregar. */
  conEntrega?: boolean;
  /** Fecha de entrega del proyecto, si tiene. */
  entrega?: FechaISO | null;
  etiqueta?: string;
  /** En un pago que ya está cobrado: la fecha es la del pago (no puede ser después de hoy). */
  fechaPagada?: boolean;
  /** Sin las fichas de cómo quedan los plazos (quien lo usa ya los enseña). */
  sinVista?: boolean;
}) {
  const e = valor;
  const conPagos = hayPagos(e);
  const total = centimosDeTexto(e.total);
  const generadas = e.forma === 'medida' || conPagos ? e.filas : generar(e, entrega);
  const formas: Forma[] = conEntrega ? ['mitad', 'entrega', 'unico', 'plazos', 'medida'] : ['unico', 'plazos', 'medida'];
  // Al pasar a medida se parte de lo que se estaba viendo.
  const cambiarForma = (forma: Forma) => onCambiar({ ...e, forma, filas: forma === 'medida' ? generadas : e.filas });
  const notaEntrega = e.forma !== 'unico' && e.forma !== 'medida' && generadas.some((f) => f.alEntregar) && !entrega;

  return (
    <div className="editor-precio campo-completo">
      <div className="campo">
        <label className="campo-etiqueta" htmlFor="precio-total">
          {etiqueta}
        </label>
        <div className="entrada-euros entrada-euros-grande">
          <input id="precio-total" inputMode="decimal" value={e.total} onChange={(ev) => onCambiar({ ...e, total: ev.target.value })} placeholder="0" />
          <span>€</span>
        </div>
        <ElegirIva valor={e.iva} onCambiar={(iva) => onCambiar({ ...e, iva })} bloqueado={conPagos ? 'Ya hay algo cobrado: el IVA se queda como está.' : null} />
        <LineaIva total={total !== null ? generadas.reduce((n, f) => n + totalEscrito(centimosDeTexto(f.importe) ?? 0, e.iva), 0) || totalEscrito(total, e.iva) : null} pct={e.iva.pct} />
      </div>

      {!e.total.trim() && e.filas.length > 0 && !conPagos && <p className="tenue pequeno">Sin precio: al guardar se quita lo que había que cobrar.</p>}

      {(e.total.trim() || conPagos) && (
        <>
          {conPagos ? (
            <p className="tenue pequeno">Ya se ha cobrado algo: los pagos se cambian uno a uno (lo cobrado no se toca).</p>
          ) : (
            <div className="campo campo-formas">
              <span className="campo-etiqueta">¿Cómo lo pagan?</span>
              <FormasPago formas={formas} valor={e.forma} onCambiar={cambiarForma} />
            </div>
          )}

          {e.forma !== 'medida' && !conPagos && (
            <div className="editor-precio-opciones">
              {e.forma !== 'entrega' && (
                <label className="campo-linea">
                  <span>{e.forma === 'unico' ? (fechaPagada ? 'Qué día os lo pagaron' : 'Cuándo toca cobrarlo') : e.forma === 'mitad' ? 'Primera mitad, el' : 'Primer plazo, el'}</span>
                  <input
                    type="date"
                    value={e.inicio}
                    max={fechaPagada && e.forma === 'unico' ? hoyISO() : undefined}
                    onChange={(ev) => ev.target.value && onCambiar({ ...e, inicio: ev.target.value })}
                  />
                </label>
              )}
              {e.forma === 'plazos' && <NumeroPasos etiqueta="plazos, uno cada mes" valor={e.n} min={2} max={24} onCambiar={(n) => onCambiar({ ...e, n })} />}
            </div>
          )}

          {e.forma === 'medida' || conPagos ? (
            <FilasPlazos valor={e} onCambiar={onCambiar} conEntrega={conEntrega} entrega={entrega} />
          ) : (
            !sinVista && total !== null && total > 0 && <VistaPrecio filas={generadas} entrega={entrega} iva={e.iva} />
          )}
          {notaEntrega && (
            <p className="tenue pequeno">
              Aún no tiene fecha de entrega: mientras tanto cuenta el {diaConMes(fechaMasMeses(e.inicio, 1)).toLowerCase()}. Al ponerle fecha de entrega, se mueve sola.
            </p>
          )}
        </>
      )}
    </div>
  );
}

// ---------- Cuotas mensuales ----------

/** Un precio desde un mes, escrito como diga su IVA (cada cambio de precio lleva el suyo). */
export interface FilaTramo {
  id: Id;
  desde: Mes;
  cuota: string;
  iva: ModoIva;
}

export const tramosAFilas = (tramos: TramoCuota[]): FilaTramo[] =>
  tramos.map((t) => {
    const iva = modoDe(t.cuota, t.iva);
    return { id: nuevoId(), desde: t.desde, cuota: textoDeCentimos(escritoDe(t.cuota, iva)), iva };
  });

export function validarTramos(filas: FilaTramo[]): { tramos: TramoCuota[] | null; error: string | null } {
  const tramos: TramoCuota[] = [];
  for (const f of filas) {
    const cuota = centimosDeTexto(f.cuota);
    if (cuota === null) return { tramos: null, error: 'Alguna cuota no tiene un importe válido (0 si ese mes deja de cobrarse).' };
    tramos.push({ desde: f.desde, cuota: totalEscrito(cuota, f.iva), iva: cuota > 0 ? f.iva.pct : 0 });
  }
  if (new Set(tramos.map((t) => t.desde)).size !== tramos.length) return { tramos: null, error: 'Hay dos precios desde el mismo mes.' };
  return { tramos: tramos.sort((a, b) => a.desde.localeCompare(b.desde)), error: null };
}

/** Meses para elegir: desde dos años antes del primero que haya hasta dos años por delante. */
function mesesTramo(filas: FilaTramo[]): Mes[] {
  const hoy = mesActual();
  const primero = filas.reduce((m, f) => (f.desde < m ? f.desde : m), sumarMeses(hoy, -24));
  const res: Mes[] = [];
  for (let m = primero; m <= sumarMeses(hoy, 24); m = sumarMeses(m, 1)) res.push(m);
  return res;
}

/** El IVA de un cambio de precio, en pequeño: «+ IVA», «IVA incl.» o «Sin IVA». */
function SelectorIvaFila({ valor, pctNuevo, onCambiar }: { valor: ModoIva; pctNuevo: number; onCambiar: (m: ModoIva) => void }) {
  const pct = valor.pct || pctNuevo || 21;
  const actual = valor.pct <= 0 ? 'sin' : valor.incluido ? 'incluido' : 'mas';
  return (
    <select
      className="selector-iva-fila"
      aria-label="IVA"
      value={actual}
      onChange={(e) => onCambiar(e.target.value === 'sin' ? { pct: 0, incluido: false } : { pct, incluido: e.target.value === 'incluido' })}
    >
      <option value="mas">+ IVA {pct} %</option>
      <option value="incluido">IVA incl.</option>
      <option value="sin">Sin IVA</option>
    </select>
  );
}

export function EditorTramos({ filas, onCambiar, ivaNuevo }: { filas: FilaTramo[]; onCambiar: (f: FilaTramo[]) => void; ivaNuevo: ModoIva }) {
  const meses = useMemo(() => mesesTramo(filas), [filas]);
  const ordenadas = filas.slice().sort((a, b) => a.desde.localeCompare(b.desde));
  return (
    <div className="campo-completo editor-tramos">
      <span className="campo-etiqueta">Cuánto paga al mes</span>
      <ul className="lista-filas-plazo">
        {ordenadas.map((f, i) => (
          <li key={f.id} className="fila-editar-plazo fila-tramo">
            <span className="tenue pequeno tramo-desde">{i === 0 ? 'Desde' : 'Y desde'}</span>
            <select className="tramo-mes" value={f.desde} aria-label="Desde el mes" onChange={(e) => onCambiar(filas.map((x) => (x.id === f.id ? { ...x, desde: e.target.value } : x)))}>
              {meses.map((m) => (
                <option key={m} value={m}>
                  {nombreMesCapital(m)}
                </option>
              ))}
            </select>
            <div className="entrada-euros entrada-euros-pequena">
              <input inputMode="decimal" aria-label="Cuota al mes" value={f.cuota} onChange={(e) => onCambiar(filas.map((x) => (x.id === f.id ? { ...x, cuota: e.target.value } : x)))} />
              <span>€</span>
            </div>
            {centimosDeTexto(f.cuota) === 0 ? (
              <span className="tenue pequeno tramo-iva">no se cobra</span>
            ) : (
              <SelectorIvaFila valor={f.iva} pctNuevo={ivaNuevo.pct} onCambiar={(iva) => onCambiar(filas.map((x) => (x.id === f.id ? { ...x, iva } : x)))} />
            )}
            <button type="button" className="boton-icono tramo-quitar" aria-label="Quitar" onClick={() => onCambiar(filas.filter((x) => x.id !== f.id))}>
              <Icono nombre="cerrar" tam={16} />
            </button>
          </li>
        ))}
        <li className="fila-editar-plazo-pie">
          <button
            type="button"
            className="boton boton-suave boton-pequeno"
            onClick={() => {
              const ultima = ordenadas.at(-1);
              const desde = ultima ? sumarMeses(ultima.desde > mesActual() ? ultima.desde : mesActual(), 1) : mesActual();
              onCambiar([...filas, { id: nuevoId(), desde, cuota: ultima?.cuota ?? '', iva: ivaNuevo }]);
            }}
          >
            <Icono nombre="mas" tam={16} /> {ordenadas.length ? 'Cambio de precio' : 'Añadir cuota'}
          </button>
          {ordenadas.length > 0 && centimosDeTexto(ordenadas.at(-1)!.cuota) !== 0 && (
            <button
              type="button"
              className="boton boton-suave boton-pequeno"
              onClick={() => onCambiar([...filas, { id: nuevoId(), desde: sumarMeses(mesActual(), 1), cuota: '0', iva: ivaNuevo }])}
            >
              Dejar de cobrar
            </button>
          )}
        </li>
      </ul>
      <p className="tenue pequeno">Lo que ya se ha cobrado no se toca. Con 0 €, desde ese mes no se cobra. Cada precio lleva su IVA: lo de antes del IVA, «Sin IVA».</p>
    </div>
  );
}
