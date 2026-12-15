import { useMemo, useState, type FormEvent } from 'react';
import type { Cobro, FechaISO, Id, Mes, Pago, Plazo, TramoCuota } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { Modal } from '../componentes/Modal';
import { Campo, NumeroPasos, TextoAuto } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { conTecladoFisico } from '../componentes/useMedia';
import { hoyISO, mesActual, nombreMesCapital, sumarMeses, partesFecha, diasDelMes } from '../logica/fechas';
import { nuevoId } from '../logica/util';
import {
  ajustarTotal,
  centimosDeTexto,
  cobroPuntual,
  conCuotas,
  formatoEuros,
  repartir,
  sumaPagos,
  textoDeCentimos,
  type ClienteCobro,
} from '../logica/cobros';
import { diaConMes } from '../web/comunesWeb';
import { useCobros } from './EstadoCobros';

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
  /** El precio (vacío = sin precio). */
  total: string;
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

const aPlazo = (f: FilaEditable): Plazo => ({
  id: f.id,
  fecha: f.fecha,
  importe: centimosDeTexto(f.importe) ?? 0,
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

export function estadoPrecioInicial(plazos: Plazo[], forma: Forma): EstadoPrecio {
  const total = plazos.reduce((n, p) => n + p.importe, 0);
  return {
    total: plazos.length ? textoDeCentimos(total) : '',
    forma: plazos.length ? 'medida' : forma,
    n: 3,
    inicio: plazos[0]?.fecha ?? hoyISO(),
    filas: plazos.map((p) => ({ id: p.id, fecha: p.fecha, importe: textoDeCentimos(p.importe), alEntregar: p.alEntregar, pagos: p.pagos, facturado: p.facturado })),
  };
}

/** Los plazos que salen del editor, o el motivo por el que aún no valen. null en `plazos` = sin precio. */
export function validarPrecio(e: EstadoPrecio, entrega: FechaISO | null): { plazos: Plazo[] | null; error: string | null } {
  if (!e.total.trim()) return { plazos: null, error: hayPagos(e) ? 'Ya se ha cobrado algo: ponle precio.' : null };
  const total = centimosDeTexto(e.total);
  if (total === null) return { plazos: null, error: 'Escribe el precio en euros, por ejemplo 1200 o 1200,50.' };
  if (total === 0) return { plazos: null, error: 'El precio no puede ser 0 € (si no se cobra, déjalo vacío).' };
  const cobrado = e.filas.reduce((n, f) => n + sumaPagos(f.pagos), 0);
  if (total < cobrado) return { plazos: null, error: `Ya se han cobrado ${formatoEuros(cobrado)}: el precio no puede ser menos.` };
  const filas = e.forma === 'medida' || hayPagos(e) ? e.filas : generar(e, entrega);
  if (filas.length === 0) return { plazos: null, error: 'Añade al menos un plazo.' };
  const plazos: Plazo[] = [];
  for (const [i, f] of filas.entries()) {
    const imp = centimosDeTexto(f.importe);
    if (imp === null) return { plazos: null, error: `El plazo ${i + 1} no tiene un importe válido.` };
    if (imp === 0) return { plazos: null, error: `El plazo ${i + 1} está a 0 €: quítalo.` };
    if (imp < sumaPagos(f.pagos)) return { plazos: null, error: `Del plazo ${i + 1} ya se han cobrado ${formatoEuros(sumaPagos(f.pagos))}: no puede ser menos.` };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) return { plazos: null, error: `El plazo ${i + 1} no tiene fecha.` };
    plazos.push(aPlazo(f));
  }
  const suma = plazos.reduce((n, p) => n + p.importe, 0);
  if (suma !== total) return { plazos: null, error: `Los plazos suman ${formatoEuros(suma)} y el precio es ${formatoEuros(total)}.` };
  return { plazos, error: null };
}

/**
 * El precio y cómo se cobra. Mientras no se haya cobrado nada, se elige la
 * forma (un pago, al entregar, mitad y mitad, en plazos) y los plazos se
 * calculan solos; «A mano» deja cambiar cada uno.
 */
export function EditorPrecio({
  valor,
  onCambiar,
  conEntrega = false,
  entrega = null,
  etiqueta = 'Precio',
}: {
  valor: EstadoPrecio;
  onCambiar: (e: EstadoPrecio) => void;
  /** Proyectos: se puede cobrar al entregar. */
  conEntrega?: boolean;
  /** Fecha de entrega del proyecto, si tiene. */
  entrega?: FechaISO | null;
  etiqueta?: string;
}) {
  const e = valor;
  const conPagos = hayPagos(e);
  const total = centimosDeTexto(e.total);
  const generadas = e.forma === 'medida' || conPagos ? e.filas : generar(e, entrega);
  const suma = generadas.reduce((n, f) => n + (centimosDeTexto(f.importe) ?? 0), 0);
  const formas: [Forma, string][] = conEntrega
    ? [
        ['mitad', 'Mitad y mitad'],
        ['entrega', 'Al entregar'],
        ['unico', 'Un pago'],
        ['plazos', 'En plazos'],
        ['medida', 'A mano'],
      ]
    : [
        ['unico', 'Un pago'],
        ['plazos', 'En plazos'],
        ['medida', 'A mano'],
      ];

  const cambiarForma = (forma: Forma) => {
    // Al pasar a mano se parte de lo que se estaba viendo.
    onCambiar({ ...e, forma, filas: forma === 'medida' ? generadas : e.filas });
  };
  const cambiarFila = (id: Id, cambios: Partial<FilaEditable>) => onCambiar({ ...e, filas: e.filas.map((f) => (f.id === id ? { ...f, ...cambios } : f)) });
  const ajustar = () => {
    if (total === null) return;
    const { plazos } = ajustarTotal(e.filas.map(aPlazo), total);
    const importes = new Map(plazos.map((p) => [p.id, p.importe]));
    onCambiar({ ...e, filas: e.filas.map((f) => ({ ...f, importe: textoDeCentimos(importes.get(f.id) ?? 0) })) });
  };

  return (
    <div className="editor-precio campo-completo">
      <div className="campo">
        <label className="campo-etiqueta" htmlFor="precio-total">
          {etiqueta}
        </label>
        <div className="entrada-euros">
          <input id="precio-total" inputMode="decimal" value={e.total} onChange={(ev) => onCambiar({ ...e, total: ev.target.value })} placeholder="0" />
          <span>€</span>
        </div>
      </div>

      {!e.total.trim() && e.filas.length > 0 && !conPagos && <p className="tenue pequeno">Sin precio: al guardar se quita lo que había que cobrar.</p>}

      {(e.total.trim() || conPagos) && (
        <>
          {conPagos ? (
            <p className="tenue pequeno">Ya se ha cobrado algo: los plazos se cambian a mano (lo cobrado no se toca).</p>
          ) : (
            <div className="chips-filtro" role="radiogroup" aria-label="Cómo se cobra">
              {formas.map(([f, texto]) => (
                <button key={f} type="button" role="radio" aria-checked={e.forma === f} className={`chip-filtro ${e.forma === f ? 'activo' : ''}`} onClick={() => cambiarForma(f)}>
                  {texto}
                </button>
              ))}
            </div>
          )}

          {e.forma !== 'medida' && !conPagos && (
            <div className="editor-precio-opciones">
              {e.forma !== 'entrega' && (
                <label className="campo-linea">
                  <span>{e.forma === 'unico' ? 'Fecha del pago' : e.forma === 'mitad' ? 'Primera mitad' : 'Primer plazo'}</span>
                  <input type="date" value={e.inicio} onChange={(ev) => ev.target.value && onCambiar({ ...e, inicio: ev.target.value })} />
                </label>
              )}
              {e.forma === 'plazos' && <NumeroPasos etiqueta="Plazos" valor={e.n} min={2} max={24} onCambiar={(n) => onCambiar({ ...e, n })} />}
            </div>
          )}

          {e.forma === 'medida' || conPagos ? (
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
                      <input
                        type="date"
                        aria-label={`Fecha del plazo ${i + 1}`}
                        value={f.fecha}
                        onChange={(ev) => ev.target.value && cambiarFila(f.id, { fecha: ev.target.value })}
                      />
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
                      <button
                        type="button"
                        className="boton-icono"
                        aria-label={`Quitar el plazo ${i + 1}`}
                        onClick={() => onCambiar({ ...e, filas: e.filas.filter((x) => x.id !== f.id) })}
                      >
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
                  <Icono nombre="mas" tam={16} /> Añadir plazo
                </button>
                {total !== null && suma !== total && (
                  <>
                    <span className="peligro-texto pequeno">
                      Suman {formatoEuros(suma)} de {formatoEuros(total)}
                    </span>
                    {e.filas.length > 0 && (
                      <button type="button" className="boton boton-pequeno" onClick={ajustar}>
                        Cuadrar con el último plazo
                      </button>
                    )}
                  </>
                )}
              </li>
            </ul>
          ) : (
            total !== null &&
            total > 0 && (
              <ul className="vista-plazos">
                {generadas.map((f, i) => (
                  <li key={f.id}>
                    <span className="tenue">{generadas.length > 1 ? `Plazo ${i + 1}` : 'Pago'}</span>
                    <span>{f.alEntregar ? (entrega ? `Al entregar · ${diaConMes(entrega)}` : 'Al entregar') : diaConMes(f.fecha)}</span>
                    <b>{formatoEuros(centimosDeTexto(f.importe) ?? 0)}</b>
                  </li>
                ))}
                {e.forma !== 'unico' && generadas.some((f) => f.alEntregar) && !entrega && (
                  <li className="tenue pequeno vista-plazos-nota">
                    Aún no tiene fecha de entrega: mientras tanto cuenta el {diaConMes(fechaMasMeses(e.inicio, 1)).toLowerCase()}. Al ponerle fecha de entrega, se mueve sola.
                  </li>
                )}
              </ul>
            )
          )}
        </>
      )}
    </div>
  );
}

// ---------- Cuotas mensuales ----------

export interface FilaTramo {
  id: Id;
  desde: Mes;
  cuota: string;
}

const tramosAFilas = (tramos: TramoCuota[]): FilaTramo[] => tramos.map((t) => ({ id: nuevoId(), desde: t.desde, cuota: textoDeCentimos(t.cuota) }));

function validarTramos(filas: FilaTramo[]): { tramos: TramoCuota[] | null; error: string | null } {
  const tramos: TramoCuota[] = [];
  for (const f of filas) {
    const cuota = centimosDeTexto(f.cuota);
    if (cuota === null) return { tramos: null, error: 'Alguna cuota no tiene un importe válido (0 si ese mes deja de cobrarse).' };
    tramos.push({ desde: f.desde, cuota });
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

function EditorTramos({ filas, onCambiar }: { filas: FilaTramo[]; onCambiar: (f: FilaTramo[]) => void }) {
  const meses = useMemo(() => mesesTramo(filas), [filas]);
  const ordenadas = filas.slice().sort((a, b) => a.desde.localeCompare(b.desde));
  return (
    <div className="campo-completo editor-tramos">
      <span className="campo-etiqueta">Cuánto paga al mes</span>
      <ul className="lista-filas-plazo">
        {ordenadas.map((f, i) => (
          <li key={f.id} className="fila-editar-plazo">
            <span className="tenue pequeno">{i === 0 ? 'Desde' : 'Y desde'}</span>
            <select value={f.desde} aria-label="Desde el mes" onChange={(e) => onCambiar(filas.map((x) => (x.id === f.id ? { ...x, desde: e.target.value } : x)))}>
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
            {centimosDeTexto(f.cuota) === 0 && <span className="tenue pequeno">no se cobra</span>}
            <button type="button" className="boton-icono" aria-label="Quitar" onClick={() => onCambiar(filas.filter((x) => x.id !== f.id))}>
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
              onCambiar([...filas, { id: nuevoId(), desde, cuota: ultima?.cuota ?? '' }]);
            }}
          >
            <Icono nombre="mas" tam={16} /> {ordenadas.length ? 'Cambio de precio' : 'Añadir cuota'}
          </button>
          {ordenadas.length > 0 && centimosDeTexto(ordenadas.at(-1)!.cuota) !== 0 && (
            <button
              type="button"
              className="boton boton-suave boton-pequeno"
              onClick={() => onCambiar([...filas, { id: nuevoId(), desde: sumarMeses(mesActual(), 1), cuota: '0' }])}
            >
              Dejar de cobrar
            </button>
          )}
        </li>
      </ul>
      <p className="tenue pequeno">Lo que ya se ha cobrado no se toca. Con 0 €, desde ese mes no se cobra.</p>
    </div>
  );
}

// ---------- Formulario de un cobro ----------

type Tipo = 'puntual' | 'mensual';

/**
 * Nuevo cobro (suelto, a mano) o cambiar uno: los plazos y su precio, o la
 * cuota mensual. Los de un proyecto, un pack o un plan no cambian de cliente
 * ni de concepto (salen de ahí). Cerrar no guarda nada.
 */
export function FormularioCobro({
  cobro,
  cliente,
  onCerrar,
  onCreado,
}: {
  /** El que se cambia (el guardado, no el que se ve). Sin él, uno nuevo. */
  cobro?: Cobro;
  /** Para uno nuevo: el cliente ya elegido. */
  cliente?: ClienteCobro;
  onCerrar: () => void;
  onCreado?: (id: Id) => void;
}) {
  const { datos, acciones } = useDatos();
  const c = useCobros();
  const esNuevo = !cobro;
  const [clave, setClave] = useState(cliente?.clave ?? (cobro ? c.claveDe(cobro) : ''));
  const [concepto, setConcepto] = useState(cobro?.concepto ?? '');
  const [tipo, setTipo] = useState<Tipo>(cobro?.mensual ? 'mensual' : 'puntual');
  const [precio, setPrecio] = useState<EstadoPrecio>(() => estadoPrecioInicial(cobro && !cobro.mensual ? cobro.plazos : [], cobro?.origen === 'proyecto' ? 'mitad' : 'unico'));
  const [filasTramo, setFilasTramo] = useState<FilaTramo[]>(() =>
    cobro?.mensual ? tramosAFilas(cobro.tramos) : [{ id: nuevoId(), desde: mesActual(), cuota: '' }],
  );
  const [dia, setDia] = useState(cobro?.dia ?? 1);
  const [notas, setNotas] = useState(cobro?.notas ?? '');

  const proyecto = cobro?.origen === 'proyecto' ? datos.proyectos.find((p) => p.id === cobro.refId) : undefined;
  const entrega = proyecto ? (datos.fechasWeb.filter((f) => f.proyectoId === proyecto.id && f.tipo === 'entrega').sort((a, b) => a.fecha.localeCompare(b.fecha)).find((f) => !f.hecho)?.fecha ?? null) : null;
  const manual = !cobro || cobro.origen === 'manual';
  const conPagos = !!cobro?.plazos.some((p) => p.pagos.length > 0);
  const elegido = c.porClave.get(clave);
  const opciones = c.clientes.filter((x) => x.activo || x.clave === clave);

  const vPrecio = tipo === 'puntual' ? validarPrecio(precio, entrega) : null;
  const vTramos = tipo === 'mensual' ? validarTramos(filasTramo) : null;
  const error =
    (esNuevo && !elegido && 'Elige un cliente.') ||
    (manual && !concepto.trim() && 'Escribe qué se cobra.') ||
    (vPrecio && (vPrecio.error || (!vPrecio.plazos && 'Ponle precio.'))) ||
    (vTramos && (vTramos.error || (esNuevo && !vTramos.tramos?.some((t) => t.cuota > 0) && 'Ponle la cuota.'))) ||
    null;

  function guardar(e: FormEvent) {
    e.preventDefault();
    if (error) return;
    const base: Cobro =
      cobro ??
      cobroPuntual(
        {
          id: nuevoId(),
          parte: elegido!.redesId ? 'redes' : 'web',
          clienteId: (elegido!.redesId ?? elegido!.webId)!,
          origen: 'manual',
          refId: null,
          concepto: '',
        },
        [],
      );
    const comun = { ...base, concepto: manual ? concepto.trim() : base.concepto, notas };
    const guardado: Cobro =
      tipo === 'mensual'
        ? conCuotas({ ...comun, mensual: true, plazos: base.mensual ? base.plazos : [] }, vTramos!.tramos!, dia)
        : { ...comun, mensual: false, plazos: vPrecio!.plazos!, tramos: [] };
    acciones.guardarCobro(guardado);
    onCerrar();
    if (esNuevo) onCreado?.(guardado.id);
  }

  const titulo = esNuevo ? 'Nuevo cobro' : cobro.origen === 'plan' ? `Cuota de ${c.clienteDe(cobro)?.nombre ?? 'redes'}` : `Cobro: ${c.concepto(cobro)}`;

  return (
    <Modal
      abierto
      titulo={titulo}
      onCerrar={onCerrar}
      ancho={600}
      pie={
        <>
          {error && <span className="pie-error">{error}</span>}
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" form="form-cobro" type="submit" disabled={!!error}>
            {esNuevo ? 'Crear cobro' : 'Guardar'}
          </button>
        </>
      }
    >
      <form id="form-cobro" className="formulario" onSubmit={guardar}>
        {esNuevo ? (
          <Campo etiqueta="Cliente *">
            <select value={clave} onChange={(e) => setClave(e.target.value)} autoFocus={conTecladoFisico() && !cliente}>
              {!clave && <option value="">Elige un cliente</option>}
              {opciones.map((x) => (
                <option key={x.clave} value={x.clave}>
                  {x.nombre}
                  {x.redesId && x.webId ? ' (redes y web)' : x.webId ? ' (web)' : ''}
                </option>
              ))}
            </select>
          </Campo>
        ) : (
          <p className="campo-completo tenue">
            {c.clienteDe(cobro)?.nombre}
            {!manual && ` · sale de ${cobro.origen === 'plan' ? 'su plan de redes' : cobro.origen === 'proyecto' ? 'el proyecto' : 'el pack de horas'}`}
          </p>
        )}
        {manual && (
          <Campo etiqueta="Qué se cobra *">
            <input value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Sesión de fotos, campaña, mantenimiento web…" />
          </Campo>
        )}
        {manual && (
          <div className="campo campo-completo">
            <span className="campo-etiqueta">Se cobra</span>
            <div className="segmentado">
              <button type="button" className={tipo === 'puntual' ? 'activo' : ''} disabled={conPagos && cobro?.mensual} onClick={() => setTipo('puntual')}>
                Una vez o en plazos
              </button>
              <button type="button" className={tipo === 'mensual' ? 'activo' : ''} disabled={conPagos && !cobro?.mensual} onClick={() => setTipo('mensual')}>
                Cada mes
              </button>
            </div>
          </div>
        )}
        {tipo === 'puntual' ? (
          <EditorPrecio valor={precio} onCambiar={setPrecio} conEntrega={!!proyecto} entrega={entrega} etiqueta={manual ? 'Importe *' : 'Precio *'} />
        ) : (
          <>
            <EditorTramos filas={filasTramo} onCambiar={setFilasTramo} />
            <Campo etiqueta="Día de cobro" ayuda="Si el mes es más corto, el último día">
              <select value={dia} onChange={(e) => setDia(Number(e.target.value))}>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    Día {d}
                  </option>
                ))}
              </select>
            </Campo>
          </>
        )}
        <Campo etiqueta="Notas" ancho="completo">
          <TextoAuto value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Lo que haga falta recordar (sin datos bancarios)" />
        </Campo>
      </form>
    </Modal>
  );
}
