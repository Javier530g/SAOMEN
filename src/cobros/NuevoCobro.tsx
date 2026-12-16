import { useMemo, useState, type FormEvent } from 'react';
import type { Cobro, Id, Mes, TramoCuota } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Modal } from '../componentes/Modal';
import { Campo, NumeroPasos, TextoAuto } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { conTecladoFisico } from '../componentes/useMedia';
import { hoyISO, mesActual, nombreMes, nombreMesCapital, sumarMeses } from '../logica/fechas';
import { nuevoId } from '../logica/util';
import {
  centimosDeTexto,
  cobroPuntual,
  conCuotas,
  cuotaEn,
  fechaCuota,
  formatoEuros,
  mesDeCuota,
  plazosDe,
  textoDeCentimos,
  type ClienteCobro,
} from '../logica/cobros';
import { useCobros } from './EstadoCobros';
import { EditorPrecio, EditorTramos, estadoPrecioInicial, tramosAFilas, validarPrecio, validarTramos, type EstadoPrecio, type FilaTramo } from './Formularios';
import { mesCorto } from './comunes';
import { estadoVisual, ICONO_ESTADO } from './visual';

export type TipoCobro = 'mensual' | 'puntual';

/** Meses para elegir cuándo empieza: dos años hacia atrás y dos hacia delante (y el que ya tuviera). */
function mesesInicio(tenia: Mes | null): Mes[] {
  const hoy = mesActual();
  const primero = tenia && tenia < sumarMeses(hoy, -24) ? tenia : sumarMeses(hoy, -24);
  const ultimo = tenia && tenia > sumarMeses(hoy, 24) ? tenia : sumarMeses(hoy, 24);
  const res: Mes[] = [];
  for (let m = primero; m <= ultimo; m = sumarMeses(m, 1)) res.push(m);
  return res;
}

/**
 * Una cuota que se puede editar con los campos sencillos (cuota, desde,
 * hasta): un solo precio, sin fin o con fin. Si ha cambiado de precio por el
 * camino, null (se edita cada cambio).
 */
function cuotaSencilla(tramos: TramoCuota[]): { cuota: number; inicio: Mes; meses: number | null } | null {
  const t = tramos.slice().sort((a, b) => a.desde.localeCompare(b.desde));
  if (t.length === 0 || t.length > 2 || t[0].cuota <= 0) return null;
  if (t.length === 1) return { cuota: t[0].cuota, inicio: t[0].desde, meses: null };
  if (t[1].cuota !== 0) return null;
  let n = 0;
  for (let m = t[0].desde; m < t[1].desde && n <= 60; m = sumarMeses(m, 1)) n++;
  return n <= 60 ? { cuota: t[0].cuota, inicio: t[0].desde, meses: n } : null;
}

/** Los dibujos de las dos tarjetas: meses en fila, o una barra en tramos. */
function DibujoMensual() {
  return (
    <span className="dibujo-mensual" aria-hidden="true">
      {['cobrado', 'cobrado', 'cobrado', 'hoy', 'pendiente', 'pendiente'].map((e, i) => (
        <span key={i} className={`dibujo-mes ec-${e}`} />
      ))}
    </span>
  );
}
function DibujoPuntual() {
  return (
    <span className="dibujo-puntual" aria-hidden="true">
      <span className="ec-cobrado" style={{ flexGrow: 2 }} />
      <span className="ec-hoy" style={{ flexGrow: 1 }} />
      <span className="ec-pendiente" style={{ flexGrow: 2 }} />
    </span>
  );
}

/** Las dos tarjetas grandes para elegir cómo se cobra. */
export function TiposCobro({ onElegir }: { onElegir: (t: TipoCobro) => void }) {
  return (
    <div className="tipos-cobro">
      <button type="button" className="tipo-cobro" onClick={() => onElegir('mensual')}>
        <DibujoMensual />
        <b>Cada mes</b>
        <span>La misma cuota todos los meses: mantenimiento, hosting, un servicio fijo…</span>
      </button>
      <button type="button" className="tipo-cobro" onClick={() => onElegir('puntual')}>
        <DibujoPuntual />
        <b>Una vez</b>
        <span>Un trabajo con su precio, en un solo pago o en varios plazos.</span>
      </button>
    </div>
  );
}

const DE_DONDE: Record<Cobro['origen'], string> = {
  plan: 'Sale de su plan de redes: el nombre se cambia en Planes.',
  proyecto: 'Sale del proyecto web: el nombre y el cliente se cambian en el proyecto.',
  pack: 'Sale del pack de horas: el nombre y el cliente se cambian en el pack.',
  manual: '',
};

/** Cambiar un cobro: el mismo formulario que para crearlo, ya relleno. */
export function EditarCobro({ cobro, onCerrar }: { cobro: Cobro; onCerrar: () => void }) {
  return <NuevoCobro cobro={cobro} onCerrar={onCerrar} />;
}

/**
 * Un cobro nuevo, en dos pasos: primero cómo se cobra (cada mes o una vez),
 * con dos tarjetas grandes; después los datos, viendo cómo quedará. Con
 * `cobro`, el mismo formulario sirve para cambiarlo (el nombre, el cliente,
 * la cuota, desde cuándo, el día, el precio…). Cerrar no guarda nada.
 */
export function NuevoCobro({
  cliente,
  tipo: tipoInicial,
  cobro,
  onCerrar,
  onCreado,
}: {
  /** El cliente ya elegido (desde su página). */
  cliente?: ClienteCobro;
  /** Para empezar ya en el segundo paso. */
  tipo?: TipoCobro;
  /** El que se cambia (el guardado, no el que se ve). */
  cobro?: Cobro;
  onCerrar: () => void;
  onCreado?: (id: Id) => void;
}) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const c = useCobros();
  const hoy = hoyISO();
  const actual = mesActual();
  const editando = !!cobro;
  const manual = !cobro || cobro.origen === 'manual';
  const conPagos = !!cobro?.plazos.some((p) => p.pagos.length > 0);
  const claveOriginal = cobro ? c.claveDe(cobro) : '';
  const sencilla = cobro?.mensual ? cuotaSencilla(cobro.tramos) : null;
  // Una cuota con cambios de precio por el camino se edita cambio a cambio.
  const [porTramos] = useState(!!cobro?.mensual && cobro.tramos.length > 0 && !sencilla);

  const [tipo, setTipo] = useState<TipoCobro | null>(cobro ? (cobro.mensual ? 'mensual' : 'puntual') : (tipoInicial ?? null));
  const [clave, setClave] = useState(cliente?.clave ?? claveOriginal);
  const [concepto, setConcepto] = useState(cobro?.concepto ?? '');
  const [cuota, setCuota] = useState(sencilla ? textoDeCentimos(sencilla.cuota) : '');
  const [inicio, setInicio] = useState<Mes>(sencilla?.inicio ?? actual);
  const [dia, setDia] = useState(cobro?.dia ?? 1);
  const [conFin, setConFin] = useState(!!sencilla?.meses);
  const [nMeses, setNMeses] = useState(sencilla?.meses ?? 12);
  const [filasTramo, setFilasTramo] = useState<FilaTramo[]>(() => (cobro?.mensual ? tramosAFilas(cobro.tramos) : []));
  const [precio, setPrecio] = useState<EstadoPrecio>(() => estadoPrecioInicial(cobro && !cobro.mensual ? cobro.plazos : [], cobro?.origen === 'proyecto' ? 'mitad' : 'unico'));
  const [notas, setNotas] = useState(cobro?.notas ?? '');
  const meses = useMemo(() => mesesInicio(sencilla?.inicio ?? null), [sencilla?.inicio]);
  const base = useMemo(() => cobro ?? cobroPuntual({ id: nuevoId(), parte: 'web', clienteId: '', origen: 'manual', refId: null, concepto: '' }, []), [cobro]);

  // Proyectos: lo de «al entregar» va con la fecha de entrega.
  const proyecto = cobro?.origen === 'proyecto' ? datos.proyectos.find((p) => p.id === cobro.refId) : undefined;
  const entrega = proyecto
    ? (datos.fechasWeb
        .filter((f) => f.proyectoId === proyecto.id && f.tipo === 'entrega')
        .sort((a, b) => a.fecha.localeCompare(b.fecha))
        .find((f) => !f.hecho)?.fecha ?? null)
    : null;

  const elegido = c.porClave.get(clave);
  const opciones = c.clientes.filter((x) => x.activo || x.clave === clave);
  const centimos = centimosDeTexto(cuota);
  const vPrecio = tipo === 'puntual' ? validarPrecio(precio, entrega) : null;
  const vTramos = tipo === 'mensual' && porTramos ? validarTramos(filasTramo) : null;
  const tramos: TramoCuota[] | null =
    tipo !== 'mensual'
      ? null
      : porTramos
        ? vTramos!.tramos
        : centimos && centimos > 0
          ? [{ desde: inicio, cuota: centimos }, ...(conFin ? [{ desde: sumarMeses(inicio, nMeses), cuota: 0 }] : [])]
          : null;

  const error =
    (manual && !elegido && 'Elige el cliente.') ||
    (manual && !concepto.trim() && 'Escribe qué se cobra.') ||
    (tipo === 'mensual' && !porTramos && (centimos === null || centimos <= 0) && (cuota.trim() ? 'Escribe la cuota en euros, por ejemplo 250.' : 'Ponle la cuota al mes.')) ||
    (vTramos?.error ?? null) ||
    (vPrecio && (vPrecio.error || (!vPrecio.plazos && 'Ponle el precio.'))) ||
    null;

  // Cómo quedaría (sin cliente ni nombre todavía): sirve para verlo antes de guardar.
  const resultado: Cobro | null =
    tipo === 'mensual' && tramos
      ? conCuotas({ ...base, mensual: true, plazos: base.mensual ? base.plazos : [] }, tramos, dia)
      : tipo === 'puntual' && vPrecio?.plazos
        ? { ...base, mensual: false, plazos: vPrecio.plazos, tramos: [] }
        : null;

  function guardar(e: FormEvent) {
    e.preventDefault();
    if (error || !resultado) return;
    const otroCliente = manual && elegido && elegido.clave !== claveOriginal;
    const final: Cobro = {
      ...resultado,
      ...(otroCliente ? { parte: elegido.redesId ? ('redes' as const) : ('web' as const), clienteId: (elegido.redesId ?? elegido.webId)! } : {}),
      concepto: manual ? concepto.trim() : resultado.concepto,
      notas,
    };
    acciones.guardarCobro(final);
    onCerrar();
    if (cobro) aviso('Cambios guardados', 'ok', () => acciones.guardarCobro(cobro));
    else onCreado?.(final.id);
  }

  // ---------- Paso 1: cómo se cobra ----------
  if (!tipo) {
    return (
      <Modal
        abierto
        titulo={cliente ? `Nuevo cobro para ${cliente.nombre}` : 'Nuevo cobro'}
        onCerrar={onCerrar}
        ancho={560}
        pie={
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
        }
      >
        <div className="elegir-tipo-cobro">
          <p className="elegir-tipo-pregunta">¿Cómo os lo van a pagar?</p>
          <TiposCobro onElegir={setTipo} />
          <p className="tenue pequeno">
            Las cuotas de los planes de redes y los precios de los proyectos y packs web salen solos: no hace falta crearlos aquí.
          </p>
        </div>
      </Modal>
    );
  }

  // ---------- Paso 2: los datos ----------
  const n = conFin ? nMeses : 12;
  const fin = sumarMeses(inicio, nMeses - 1);
  const vista = Array.from({ length: Math.min(n, 12) }, (_, i) => sumarMeses(inicio, i));
  const casillas = new Map(resultado?.mensual ? plazosDe(resultado, sumarMeses(inicio, 11)).map((p) => [mesDeCuota(p.id), p]) : []);

  // Meses ya pasados que se quedan por cobrar: al crearlo, todos los vencidos;
  // al cambiarlo, los que salen de más.
  const vencidos = (x: Cobro) => plazosDe(x, actual).filter((p) => estadoVisual(p, hoy) === 'retrasado').length;
  let pasados = 0;
  if (!editando) while ((!conFin || pasados < nMeses) && fechaCuota(sumarMeses(inicio, pasados), dia) < hoy) pasados++;
  const deMas = editando && resultado?.mensual ? vencidos(resultado) - vencidos(cobro.mensual ? cobro : { ...cobro, mensual: true, plazos: [] }) : 0;
  // Lo cobrado de meses que, con el cambio, se quedan fuera.
  const fuera = resultado?.mensual ? resultado.plazos.filter((p) => p.pagos.length > 0 && cuotaEn(resultado, mesDeCuota(p.id) ?? '') <= 0).map((p) => mesDeCuota(p.id)!) : [];
  const cambiaCuotaCobrada = editando && cobro.mensual && !!sencilla && !porTramos && conPagos && centimos !== null && centimos > 0 && centimos !== sencilla.cuota;

  const titulo = editando ? 'Editar cobro' : tipo === 'mensual' ? 'Cobro cada mes' : 'Cobro de una vez';

  return (
    <Modal
      abierto
      titulo={titulo}
      onCerrar={onCerrar}
      onAtras={editando || tipoInicial ? undefined : () => setTipo(null)}
      ancho={600}
      pie={
        <>
          {error && <span className="pie-error">{error}</span>}
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" form="form-nuevo-cobro" type="submit" disabled={!!error}>
            {editando ? 'Guardar' : 'Crear cobro'}
          </button>
        </>
      }
    >
      <form id="form-nuevo-cobro" className="formulario" onSubmit={guardar}>
        {!manual && cobro && (
          <p className="aviso-suave campo-completo origen-cobro-editar">
            <b>{c.clienteDe(cobro)?.nombre ?? 'Cliente borrado'}</b> · {c.concepto(cobro)}
            <span className="tenue">{DE_DONDE[cobro.origen]}</span>
          </p>
        )}
        {manual && !cliente && (
          <Campo etiqueta="Cliente *">
            <select value={clave} onChange={(e) => setClave(e.target.value)} autoFocus={!editando && conTecladoFisico()}>
              {!clave && <option value="">Elige un cliente</option>}
              {opciones.map((x) => (
                <option key={x.clave} value={x.clave}>
                  {x.nombre}
                  {x.redesId && x.webId ? ' (redes y web)' : x.webId ? ' (web)' : ''}
                </option>
              ))}
            </select>
          </Campo>
        )}
        {manual && (
          <Campo etiqueta="Qué se cobra *">
            <input
              value={concepto}
              onChange={(e) => setConcepto(e.target.value)}
              placeholder={tipo === 'mensual' ? 'Mantenimiento web, hosting, gestión de anuncios…' : 'Sesión de fotos, campaña, logotipo…'}
              autoFocus={!editando && !!cliente && conTecladoFisico()}
            />
          </Campo>
        )}
        {editando && manual && !conPagos && (
          <div className="campo campo-completo">
            <span className="campo-etiqueta">Se cobra</span>
            <div className="segmentado" role="radiogroup" aria-label="Cómo se cobra">
              <button type="button" role="radio" aria-checked={tipo === 'mensual'} className={tipo === 'mensual' ? 'activo' : ''} onClick={() => setTipo('mensual')}>
                Cada mes
              </button>
              <button type="button" role="radio" aria-checked={tipo === 'puntual'} className={tipo === 'puntual' ? 'activo' : ''} onClick={() => setTipo('puntual')}>
                Una vez
              </button>
            </div>
          </div>
        )}

        {tipo === 'mensual' && porTramos && (
          <>
            <EditorTramos filas={filasTramo} onCambiar={setFilasTramo} />
            <CampoDia dia={dia} onCambiar={setDia} />
          </>
        )}

        {tipo === 'mensual' && !porTramos && (
          <>
            <div className="campo">
              <label className="campo-etiqueta" htmlFor="cuota-nueva">
                Cuota al mes *
              </label>
              <div className="entrada-euros entrada-euros-grande">
                <input id="cuota-nueva" inputMode="decimal" value={cuota} onChange={(e) => setCuota(e.target.value)} placeholder="0" />
                <span>€</span>
              </div>
            </div>
            <Campo etiqueta="Empieza en">
              <select id="inicio-cuota" value={inicio} onChange={(e) => setInicio(e.target.value)}>
                {meses.map((m) => (
                  <option key={m} value={m}>
                    {nombreMesCapital(m)}
                    {m === actual ? ' (este mes)' : ''}
                  </option>
                ))}
              </select>
            </Campo>
            <CampoDia dia={dia} onCambiar={setDia} />
            <div className="campo">
              <span className="campo-etiqueta">Hasta</span>
              <div className="segmentado">
                <button type="button" className={!conFin ? 'activo' : ''} onClick={() => setConFin(false)}>
                  Sin fecha de fin
                </button>
                <button type="button" className={conFin ? 'activo' : ''} onClick={() => setConFin(true)}>
                  Unos meses
                </button>
              </div>
            </div>
            {conFin && <NumeroPasos etiqueta="meses" valor={nMeses} min={1} max={60} onCambiar={setNMeses} />}

            <div className="campo-completo vista-cuotas">
              <span className="campo-etiqueta">Así quedará</span>
              <div className="calendario-cuotas-meses">
                {vista.map((m) => {
                  const p = casillas.get(m);
                  const fecha = fechaCuota(m, dia);
                  const e = p ? estadoVisual(p, hoy) : fecha < hoy ? 'retrasado' : fecha === hoy ? 'hoy' : 'pendiente';
                  const importe = p ? p.importe : centimos;
                  return (
                    <span key={m} className={`casilla-mes ec-${e} ${m === actual ? 'actual' : ''}`}>
                      <span className="casilla-mes-nombre">{mesCorto(m)}</span>
                      <span className="casilla-mes-icono">
                        <Icono nombre={ICONO_ESTADO[e]} tam={15} />
                      </span>
                      <span className="casilla-mes-importe">{e === 'nada' ? 'no' : importe ? formatoEuros(importe).replace(/ €$/, '') : '—'}</span>
                    </span>
                  );
                })}
              </div>
              <p className="vista-cuotas-frase">
                {centimos ? <b>{formatoEuros(centimos)}</b> : 'La cuota'} {dia === 31 ? 'el último día' : `el día ${dia}`} de cada mes, desde {nombreMes(inicio)}
                {conFin ? (
                  <>
                    {' '}
                    hasta {nombreMes(fin)} ({nMeses === 1 ? '1 mes' : `${nMeses} meses`}
                    {centimos ? <>: {formatoEuros(centimos * nMeses)} en total</> : null}).
                  </>
                ) : (
                  ', sin fecha de fin.'
                )}
              </p>
            </div>
          </>
        )}

        {tipo === 'mensual' && (pasados > 0 || deMas > 0 || fuera.length > 0 || cambiaCuotaCobrada) && (
          <div className="campo-completo avisos-editar-cobro">
            {pasados > 0 && (
              <p className="aviso-suave">
                {pasados === 1 ? 'El primer mes ya ha pasado y saldrá' : `Los ${pasados} primeros meses ya han pasado y saldrán`} por cobrar. Si ya está pagado o no se
                cobra, tócalo después en su calendario.
              </p>
            )}
            {deMas > 0 && (
              <p className="aviso-suave">
                Con este cambio, {deMas === 1 ? 'un mes ya pasado sale' : `${deMas} meses ya pasados salen`} por cobrar. Si ya está pagado o no se cobra, tócalo después
                en su calendario.
              </p>
            )}
            {fuera.length > 0 && (
              <p className="aviso-suave">
                Lo cobrado de {fuera.map((m) => nombreMes(m)).join(', ')} se queda apuntado. Si era de otro mes, toca ese mes en el calendario y pásalo al que toca.
              </p>
            )}
            {cambiaCuotaCobrada && (
              <p className="aviso-suave">
                La cuota nueva vale para todos los meses, también los ya cobrados: si alguno se pagó con la de antes, quedará la diferencia por cobrar. Si el precio ha
                cambiado a partir de un mes, usa mejor «Cambiar cuota» en la ficha del cobro.
              </p>
            )}
          </div>
        )}

        {tipo === 'puntual' && (
          <EditorPrecio valor={precio} onCambiar={setPrecio} conEntrega={!!proyecto} entrega={entrega} etiqueta="Precio *" />
        )}

        <Campo etiqueta="Notas" ancho="completo">
          <TextoAuto value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Lo que haga falta recordar (sin datos bancarios)" />
        </Campo>
      </form>
    </Modal>
  );
}

function CampoDia({ dia, onCambiar }: { dia: number; onCambiar: (d: number) => void }) {
  return (
    <Campo etiqueta="Se cobra el">
      <select value={dia} onChange={(e) => onCambiar(Number(e.target.value))}>
        {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
          <option key={d} value={d}>
            {d === 31 ? 'Último día del mes' : `Día ${d}`}
          </option>
        ))}
      </select>
    </Campo>
  );
}
