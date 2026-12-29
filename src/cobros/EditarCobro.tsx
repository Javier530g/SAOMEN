import { useMemo, useState, type FormEvent } from 'react';
import type { Cobro, Mes, MetodoPago, TramoCuota } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Modal } from '../componentes/Modal';
import { TextoAuto } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { hoyISO, mesActual, nombreMes, sumarMeses } from '../logica/fechas';
import { centimosDeTexto, conCuotas, conMarcas, cuotaEn, escritoDe, mesDeCuota, modoDe, plazosDe, textoDeCentimos, totalEscrito, type Marca, type ModoIva } from '../logica/cobros';
import { Monograma } from '../web/visual';
import { useCobros } from './EstadoCobros';
import { EditorPrecio, EditorTramos, estadoPrecioInicial, tramosAFilas, validarPrecio, validarTramos, type EstadoPrecio, type FilaTramo } from './Formularios';
import { ChipsMetodo } from './comunes';
import { DibujoMensual, DibujoVarios } from './dibujos';
import { AsiQuedaraMeses, ChipsDia, ChipsDuracion, ElegirIva, ElegirMes, LineaIva, Seccion, VistaPlazos } from './PiezasCobro';
import { estadoVisual } from './visual';
import { useCondiciones } from './Condiciones';

type TipoCobro = 'mensual' | 'puntual';

/**
 * Una cuota que se puede editar con los campos sencillos (cuota, desde,
 * hasta): un solo precio, sin fin o con fin. Si ha cambiado de precio por el
 * camino, null (se edita cada cambio).
 */
function cuotaSencilla(tramos: TramoCuota[]): { cuota: number; iva: number; inicio: Mes; meses: number | null } | null {
  const t = tramos.slice().sort((a, b) => a.desde.localeCompare(b.desde));
  if (t.length === 0 || t.length > 2 || t[0].cuota <= 0) return null;
  if (t.length === 1) return { cuota: t[0].cuota, iva: t[0].iva, inicio: t[0].desde, meses: null };
  if (t[1].cuota !== 0) return null;
  let n = 0;
  for (let m = t[0].desde; m < t[1].desde && n <= 60; m = sumarMeses(m, 1)) n++;
  return n <= 60 ? { cuota: t[0].cuota, iva: t[0].iva, inicio: t[0].desde, meses: n } : null;
}

const DE_DONDE: Record<Cobro['origen'], string> = {
  plan: 'Sale de su plan de redes: el nombre se cambia en Planes.',
  proyecto: 'Sale del proyecto web: el nombre y el cliente se cambian en el proyecto.',
  pack: 'Sale del pack de horas: el nombre y el cliente se cambian en el pack.',
  manual: '',
};

/**
 * Cambiar un cobro que ya existe (porque había un error o porque ha
 * cambiado): para quién, el nombre, cómo se cobra, la cuota, desde cuándo, el
 * día, el precio… viendo abajo cómo quedará. Cerrar no guarda nada.
 */
export function EditarCobro({ cobro, onCerrar }: { cobro: Cobro; onCerrar: () => void }) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const c = useCobros();
  const hoy = hoyISO();
  const actual = mesActual();
  const manual = cobro.origen === 'manual';
  const conPagos = cobro.plazos.some((p) => p.pagos.length > 0);
  const claveOriginal = c.claveDe(cobro);
  const sencilla = cobro.mensual ? cuotaSencilla(cobro.tramos) : null;
  // Una cuota con cambios de precio por el camino se edita cambio a cambio.
  const [porTramos] = useState(cobro.mensual && cobro.tramos.length > 0 && !sencilla);

  // Lo nuevo, con el IVA de siempre de este cliente.
  const cond = useCondiciones();
  const ivaNuevo = cond.ivaDe(claveOriginal);
  const [tipo, setTipo] = useState<TipoCobro>(cobro.mensual ? 'mensual' : 'puntual');
  const [clave, setClave] = useState(claveOriginal);
  const [concepto, setConcepto] = useState(cobro.concepto);
  // La cuota se escribe como se puso: sin IVA (y se suma), con el IVA incluido o sin IVA.
  const [ivaCuota, setIvaCuota] = useState<ModoIva>(() => (sencilla ? modoDe(sencilla.cuota, sencilla.iva) : ivaNuevo));
  const [cuota, setCuota] = useState(() => (sencilla ? textoDeCentimos(escritoDe(sencilla.cuota, modoDe(sencilla.cuota, sencilla.iva))) : ''));
  const [inicio, setInicio] = useState<Mes>(sencilla?.inicio ?? actual);
  const [dia, setDia] = useState(cobro.dia || 1);
  const [meses, setMeses] = useState<number | null>(sencilla?.meses ?? null);
  const [filasTramo, setFilasTramo] = useState<FilaTramo[]>(() => (cobro.mensual ? tramosAFilas(cobro.tramos) : []));
  const [precio, setPrecio] = useState<EstadoPrecio>(() => estadoPrecioInicial(cobro.mensual ? [] : cobro.plazos, cobro.origen === 'proyecto' ? 'mitad' : 'unico', ivaNuevo));
  const [notas, setNotas] = useState(cobro.notas);
  // Lo que se toca en «Así quedará»: meses o plazos ya cobrados, meses que no se cobran.
  const [marcas, setMarcas] = useState<ReadonlyMap<string, Marca>>(new Map());
  const [metodo, setMetodo] = useState<MetodoPago | null>(() => cond.metodoDe(claveOriginal));
  const cambiarTipo = (t: TipoCobro) => {
    setTipo(t);
    setMarcas(new Map());
  };
  /** Los plazos se marcan por su posición: si se quita uno, los de después se corren. */
  const cambiarPrecio = (nuevo: EstadoPrecio) => {
    if (marcas.size && nuevo.filas.length < precio.filas.length) {
      const quitada = precio.filas.findIndex((f) => !nuevo.filas.some((x) => x.id === f.id));
      if (quitada >= 0) {
        const n = new Map<string, Marca>();
        for (const [k, v] of marcas) {
          const i = Number(k);
          if (i < quitada) n.set(k, v);
          else if (i > quitada) n.set(String(i - 1), v);
        }
        setMarcas(n);
      }
    }
    setPrecio(nuevo);
  };
  // Los meses para elegir el inicio: dos años atrás y dos adelante (y el que ya tuviera).
  const minMes = useMemo(() => (sencilla && sencilla.inicio < sumarMeses(actual, -24) ? sencilla.inicio : sumarMeses(actual, -24)), [sencilla, actual]);
  const maxMes = useMemo(() => (sencilla && sencilla.inicio > sumarMeses(actual, 24) ? sencilla.inicio : sumarMeses(actual, 24)), [sencilla, actual]);

  // Proyectos: lo de «al entregar» va con la fecha de entrega.
  const proyecto = cobro.origen === 'proyecto' ? datos.proyectos.find((p) => p.id === cobro.refId) : undefined;
  const entrega = proyecto
    ? (datos.fechasWeb
        .filter((f) => f.proyectoId === proyecto.id && f.tipo === 'entrega')
        .sort((a, b) => a.fecha.localeCompare(b.fecha))
        .find((f) => !f.hecho)?.fecha ?? null)
    : null;

  // Un proyecto que aún es propuesta no se cobra: no se marca nada como cobrado.
  const esPresupuesto = c.presupuestos.some((x) => x.id === cobro.id);
  const elegido = c.porClave.get(clave);
  const opciones = c.clientes.filter((x) => x.activo || x.clave === clave);
  const centimos = centimosDeTexto(cuota);
  // Lo que pagará al mes, con el IVA.
  const cuotaTotal = centimos !== null ? totalEscrito(centimos, ivaCuota) : null;
  const vPrecio = tipo === 'puntual' ? validarPrecio(precio, entrega) : null;
  const vTramos = tipo === 'mensual' && porTramos ? validarTramos(filasTramo) : null;
  const tramos: TramoCuota[] | null =
    tipo !== 'mensual'
      ? null
      : porTramos
        ? vTramos!.tramos
        : centimos && centimos > 0
          ? [{ desde: inicio, cuota: cuotaTotal!, iva: ivaCuota.pct }, ...(meses ? [{ desde: sumarMeses(inicio, meses), cuota: 0, iva: 0 }] : [])]
          : null;

  const error =
    (manual && !elegido && 'Elige el cliente.') ||
    (manual && !concepto.trim() && 'Escribe qué se cobra.') ||
    (tipo === 'mensual' && !porTramos && (centimos === null || centimos <= 0) && (cuota.trim() ? 'Escribe la cuota en euros, por ejemplo 250.' : 'Ponle la cuota al mes.')) ||
    (vTramos?.error ?? null) ||
    (vPrecio && (vPrecio.error || (!vPrecio.plazos && 'Ponle el precio.'))) ||
    null;

  // Cómo quedaría, sin y con lo marcado.
  const resultado: Cobro | null =
    tipo === 'mensual' && tramos
      ? conCuotas({ ...cobro, mensual: true, plazos: cobro.mensual ? cobro.plazos : [] }, tramos, dia)
      : tipo === 'puntual' && vPrecio?.plazos
        ? { ...cobro, mensual: false, plazos: vPrecio.plazos, tramos: [] }
        : null;
  const final: Cobro | null = resultado && !esPresupuesto ? conMarcas(resultado, marcas, hoy, metodo) : resultado;
  const hayCobradas = [...marcas.values()].includes('cobrado');

  function guardar(e: FormEvent) {
    e.preventDefault();
    if (error || !final) return;
    const otroCliente = manual && elegido && elegido.clave !== claveOriginal;
    const listo: Cobro = {
      ...final,
      ...(otroCliente ? { parte: elegido.redesId ? ('redes' as const) : ('web' as const), clienteId: (elegido.redesId ?? elegido.webId)! } : {}),
      concepto: manual ? concepto.trim() : final.concepto,
      notas,
    };
    acciones.guardarCobro(listo);
    onCerrar();
    aviso('Cambios guardados', 'ok', () => acciones.guardarCobro(cobro));
  }

  // Meses ya pasados que, con el cambio, salen por cobrar.
  const vencidos = (x: Cobro) => plazosDe(x, actual).filter((p) => estadoVisual(p, hoy) === 'retrasado').length;
  const deMas = final?.mensual ? vencidos(final) - vencidos(cobro.mensual ? cobro : { ...cobro, mensual: true, plazos: [] }) : 0;
  // Lo cobrado de meses que, con el cambio, se quedan fuera.
  const fuera = final?.mensual ? final.plazos.filter((p) => p.pagos.length > 0 && cuotaEn(final, mesDeCuota(p.id) ?? '') <= 0).map((p) => mesDeCuota(p.id)!) : [];
  const cambiaCuotaCobrada = cobro.mensual && !!sencilla && !porTramos && conPagos && cuotaTotal !== null && cuotaTotal > 0 && cuotaTotal !== sencilla.cuota;

  return (
    <Modal
      abierto
      titulo="Editar cobro"
      clase="editar-cobro"
      onCerrar={onCerrar}
      ancho={600}
      pie={
        <>
          {error && <span className="pie-error">{error}</span>}
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" form="form-editar-cobro" type="submit" disabled={!!error}>
            Guardar
          </button>
        </>
      }
    >
      <form id="form-editar-cobro" className="paso-crear-campos" onSubmit={guardar}>
        {!manual ? (
          <div className="cabeza-editar">
            <Monograma cliente={c.clienteDe(cobro)} tam={40} />
            <span className="cabeza-editar-texto">
              <b>{c.concepto(cobro)}</b>
              <span className="tenue">{c.clienteDe(cobro)?.nombre ?? 'Cliente borrado'}</span>
            </span>
            <span className="cabeza-editar-nota">
              <Icono nombre="enlace" tam={14} /> {DE_DONDE[cobro.origen]}
            </span>
          </div>
        ) : (
          <Seccion icono="clientes" titulo="Para quién y qué">
            <div className="cabeza-editar cabeza-editar-manual">
              <Monograma cliente={elegido} tam={40} />
              <div className="cabeza-editar-campos">
                <select aria-label="Cliente" value={clave} onChange={(e) => setClave(e.target.value)}>
                  {!clave && <option value="">Elige un cliente</option>}
                  {opciones.map((x) => (
                    <option key={x.clave} value={x.clave}>
                      {x.nombre}
                      {x.redesId && x.webId ? ' (redes y web)' : x.webId ? ' (web)' : ''}
                    </option>
                  ))}
                </select>
                <input aria-label="Qué se cobra" value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Qué se cobra" />
              </div>
            </div>
          </Seccion>
        )}

        {manual && !conPagos && (
          <Seccion icono="euro" titulo="¿Cómo se cobra?">
            <div className="formas-pago formas-pago-2" role="radiogroup" aria-label="Cómo se cobra">
              <button type="button" role="radio" aria-checked={tipo === 'mensual'} className={`forma-pago ${tipo === 'mensual' ? 'activo' : ''}`} onClick={() => cambiarTipo('mensual')}>
                <DibujoMensual />
                <b>Cada mes</b>
                <span>la misma cuota</span>
              </button>
              <button type="button" role="radio" aria-checked={tipo === 'puntual'} className={`forma-pago ${tipo === 'puntual' ? 'activo' : ''}`} onClick={() => cambiarTipo('puntual')}>
                <DibujoVarios />
                <b>Una vez</b>
                <span>en uno o varios pagos</span>
              </button>
            </div>
          </Seccion>
        )}

        {tipo === 'mensual' && porTramos && (
          <>
            <EditorTramos filas={filasTramo} onCambiar={setFilasTramo} ivaNuevo={ivaNuevo} />
            <Seccion icono="euro" titulo="¿Qué día del mes se cobra?">
              <ChipsDia dia={dia} onCambiar={setDia} />
            </Seccion>
          </>
        )}

        {tipo === 'mensual' && !porTramos && (
          <>
            <Seccion icono="euro" titulo="¿Cuánto al mes?">
              <div className="entrada-euros entrada-euros-enorme">
                <input aria-label="Cuota al mes" inputMode="decimal" value={cuota} onChange={(e) => setCuota(e.target.value)} placeholder="0" />
                <span>€ al mes</span>
              </div>
              <ElegirIva
                valor={ivaCuota}
                onCambiar={setIvaCuota}
                bloqueado={conPagos && cobro.mensual ? 'Ya hay meses cobrados. Para cobrar con IVA desde un mes, usa «Cambiar cuota».' : null}
              />
              <LineaIva total={cuotaTotal} pct={ivaCuota.pct} sufijo=" al mes" />
            </Seccion>
            <Seccion icono="calendario" titulo="¿Desde qué mes?">
              <ElegirMes valor={inicio} onCambiar={setInicio} min={minMes} max={maxMes} />
            </Seccion>
            <Seccion icono="euro" titulo="¿Qué día del mes se cobra?">
              <ChipsDia dia={dia} onCambiar={setDia} />
            </Seccion>
            <Seccion icono="reloj" titulo="¿Hasta cuándo?">
              <ChipsDuracion meses={meses} inicio={inicio} onCambiar={setMeses} />
            </Seccion>
          </>
        )}

        {tipo === 'mensual' && (
          <Seccion icono="cuadricula" titulo="Así quedará">
            {!porTramos ? (
              <AsiQuedaraMeses
                resultado={resultado}
                final={final}
                inicio={inicio}
                meses={meses}
                dia={dia}
                centimos={cuotaTotal}
                marcas={marcas}
                onMarcas={setMarcas}
                pista={false}
                presupuesto={esPresupuesto}
              />
            ) : (
              final && (
                <AsiQuedaraMeses
                  resultado={resultado}
                  final={final}
                  inicio={[...final.tramos].sort((a, b) => a.desde.localeCompare(b.desde))[0]?.desde ?? actual}
                  meses={null}
                  dia={dia}
                  centimos={null}
                  marcas={marcas}
                  onMarcas={setMarcas}
                  pista={false}
                  conFrase={false}
                />
              )
            )}
            {final && <p className="etiqueta-pista">Toca un mes para marcarlo cobrado o que no se cobre. Los meses con pagos se cambian en su calendario.</p>}
          </Seccion>
        )}

        {tipo === 'mensual' && (deMas > 0 || fuera.length > 0 || cambiaCuotaCobrada) && (
          <div className="campo-completo avisos-editar-cobro">
            {deMas > 0 && (
              <p className="aviso-suave">
                <Icono nombre="alerta" tam={16} />
                <span>
                  Con este cambio, {deMas === 1 ? 'un mes ya pasado sale' : `${deMas} meses ya pasados salen`} por cobrar. Si ya está pagado o no se cobra, tócalo en «Así
                  quedará».
                </span>
              </p>
            )}
            {fuera.length > 0 && (
              <p className="aviso-suave">
                <Icono nombre="alerta" tam={16} />
                <span>
                  Lo cobrado de {fuera.map((m) => nombreMes(m)).join(', ')} se queda apuntado. Si era de otro mes, toca ese mes en el calendario y pásalo al que toca.
                </span>
              </p>
            )}
            {cambiaCuotaCobrada && (
              <p className="aviso-suave">
                <Icono nombre="alerta" tam={16} />
                <span>
                  La cuota nueva vale para todos los meses, también los ya cobrados: si alguno se pagó con la de antes, quedará la diferencia por cobrar. Si el precio ha
                  cambiado a partir de un mes, usa mejor «Cambiar cuota» en la ficha del cobro.
                </span>
              </p>
            )}
          </div>
        )}

        {tipo === 'puntual' && (
          <EditorPrecio
            valor={precio}
            onCambiar={cambiarPrecio}
            conEntrega={!!proyecto}
            entrega={entrega}
            etiqueta="¿Cuánto en total?"
            fechaPagada={!esPresupuesto && marcas.get('0') === 'cobrado' && !resultado?.plazos[0]?.pagos.length}
            sinVista
          />
        )}

        {tipo === 'puntual' && final && !final.mensual && resultado && (
          <Seccion icono="cuadricula" titulo="Así quedará">
            <VistaPlazos
              plazos={final.plazos}
              fijos={resultado.plazos.map((p) => esPresupuesto || p.pagos.length > 0)}
              presupuesto={esPresupuesto}
              onTocar={(i) => {
                const n = new Map(marcas);
                if (n.get(String(i)) === 'cobrado') n.delete(String(i));
                else n.set(String(i), 'cobrado');
                setMarcas(n);
              }}
            />
            {!esPresupuesto && resultado.plazos.some((p) => !p.pagos.length) && <p className="etiqueta-pista">Toca un pago si ya os lo han hecho.</p>}
          </Seccion>
        )}

        {hayCobradas && (
          <Seccion icono="cartera" titulo="¿Cómo os lo pagaron? (lo ya cobrado)">
            <ChipsMetodo valor={metodo} onCambiar={setMetodo} />
          </Seccion>
        )}

        <Seccion icono="notas" titulo="Notas">
          <TextoAuto aria-label="Notas" value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Lo que haga falta recordar (sin datos bancarios)" />
        </Seccion>
      </form>
    </Modal>
  );
}
