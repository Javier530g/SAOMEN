import { useMemo, useState, type FormEvent } from 'react';
import type { Cobro, Id, Mes } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { Modal } from '../componentes/Modal';
import { Campo, NumeroPasos, TextoAuto } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { conTecladoFisico } from '../componentes/useMedia';
import { hoyISO, mesActual, nombreMes, nombreMesCapital, sumarMeses } from '../logica/fechas';
import { nuevoId } from '../logica/util';
import { centimosDeTexto, cobroPuntual, fechaCuota, formatoEuros, type ClienteCobro } from '../logica/cobros';
import { useCobros } from './EstadoCobros';
import { EditorPrecio, estadoPrecioInicial, validarPrecio, type EstadoPrecio } from './Formularios';
import { mesCorto } from './comunes';

export type TipoCobro = 'mensual' | 'puntual';

/** Meses para elegir cuándo empieza: dos años hacia atrás y dos hacia delante. */
function mesesInicio(): Mes[] {
  const hoy = mesActual();
  const res: Mes[] = [];
  for (let m = sumarMeses(hoy, -24); m <= sumarMeses(hoy, 24); m = sumarMeses(m, 1)) res.push(m);
  return res;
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

/**
 * Un cobro nuevo, en dos pasos: primero cómo se cobra (cada mes o una vez),
 * con dos tarjetas grandes; después los datos, viendo cómo quedará. Cerrar
 * no crea nada.
 */
export function NuevoCobro({
  cliente,
  tipo: tipoInicial,
  onCerrar,
  onCreado,
}: {
  /** El cliente ya elegido (desde su página). */
  cliente?: ClienteCobro;
  /** Para empezar ya en el segundo paso. */
  tipo?: TipoCobro;
  onCerrar: () => void;
  onCreado?: (id: Id) => void;
}) {
  const { acciones } = useDatos();
  const c = useCobros();
  const hoy = hoyISO();
  const actual = mesActual();
  const [tipo, setTipo] = useState<TipoCobro | null>(tipoInicial ?? null);
  const [clave, setClave] = useState(cliente?.clave ?? '');
  const [concepto, setConcepto] = useState('');
  const [cuota, setCuota] = useState('');
  const [inicio, setInicio] = useState<Mes>(actual);
  const [dia, setDia] = useState(1);
  const [conFin, setConFin] = useState(false);
  const [nMeses, setNMeses] = useState(12);
  const [precio, setPrecio] = useState<EstadoPrecio>(() => estadoPrecioInicial([], 'unico'));
  const [notas, setNotas] = useState('');
  const meses = useMemo(mesesInicio, []);

  const elegido = c.porClave.get(clave);
  const opciones = c.clientes.filter((x) => x.activo || x.clave === clave);
  const centimos = centimosDeTexto(cuota);
  const vPrecio = tipo === 'puntual' ? validarPrecio(precio, null) : null;
  const error =
    (!elegido && 'Elige el cliente.') ||
    (!concepto.trim() && 'Escribe qué se cobra.') ||
    (tipo === 'mensual' && (centimos === null || centimos <= 0) && (cuota.trim() ? 'Escribe la cuota en euros, por ejemplo 250.' : 'Ponle la cuota al mes.')) ||
    (vPrecio && (vPrecio.error || (!vPrecio.plazos && 'Ponle el precio.'))) ||
    null;

  function crear(e: FormEvent) {
    e.preventDefault();
    if (error || !elegido || !tipo) return;
    const base = cobroPuntual(
      {
        id: nuevoId(),
        parte: elegido.redesId ? 'redes' : 'web',
        clienteId: (elegido.redesId ?? elegido.webId)!,
        origen: 'manual',
        refId: null,
        concepto: concepto.trim(),
      },
      tipo === 'puntual' ? vPrecio!.plazos! : [],
    );
    const nuevo: Cobro =
      tipo === 'mensual'
        ? {
            ...base,
            mensual: true,
            tramos: [{ desde: inicio, cuota: centimos! }, ...(conFin ? [{ desde: sumarMeses(inicio, nMeses), cuota: 0 }] : [])],
            dia,
            notas,
          }
        : { ...base, notas };
    acciones.guardarCobro(nuevo);
    onCerrar();
    onCreado?.(nuevo.id);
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
  const vista = Array.from({ length: Math.min(n, 12) }, (_, i) => sumarMeses(inicio, i));
  // Cuántas cuotas habrían vencido ya (si empieza antes de este mes).
  let pasados = 0;
  while ((!conFin || pasados < nMeses) && fechaCuota(sumarMeses(inicio, pasados), dia) < hoy) pasados++;
  const fin = sumarMeses(inicio, nMeses - 1);

  return (
    <Modal
      abierto
      titulo={tipo === 'mensual' ? 'Cobro cada mes' : 'Cobro de una vez'}
      onCerrar={onCerrar}
      onAtras={tipoInicial ? undefined : () => setTipo(null)}
      ancho={600}
      pie={
        <>
          {error && <span className="pie-error">{error}</span>}
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" form="form-nuevo-cobro" type="submit" disabled={!!error}>
            Crear cobro
          </button>
        </>
      }
    >
      <form id="form-nuevo-cobro" className="formulario" onSubmit={crear}>
        {!cliente && (
          <Campo etiqueta="Cliente *">
            <select value={clave} onChange={(e) => setClave(e.target.value)} autoFocus={conTecladoFisico()}>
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
        <Campo etiqueta="Qué se cobra *">
          <input
            value={concepto}
            onChange={(e) => setConcepto(e.target.value)}
            placeholder={tipo === 'mensual' ? 'Mantenimiento web, hosting, gestión de anuncios…' : 'Sesión de fotos, campaña, logotipo…'}
            autoFocus={!!cliente && conTecladoFisico()}
          />
        </Campo>

        {tipo === 'mensual' ? (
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
              <select value={inicio} onChange={(e) => setInicio(e.target.value)}>
                {meses.map((m) => (
                  <option key={m} value={m}>
                    {nombreMesCapital(m)}
                    {m === actual ? ' (este mes)' : ''}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Se cobra el">
              <select value={dia} onChange={(e) => setDia(Number(e.target.value))}>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    {d === 31 ? 'Último día del mes' : `Día ${d}`}
                  </option>
                ))}
              </select>
            </Campo>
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
                  const fecha = fechaCuota(m, dia);
                  const e = fecha < hoy ? 'retrasado' : fecha === hoy ? 'hoy' : 'pendiente';
                  return (
                    <span key={m} className={`casilla-mes ec-${e} ${m === actual ? 'actual' : ''}`}>
                      <span className="casilla-mes-nombre">{mesCorto(m)}</span>
                      <span className="casilla-mes-icono">
                        <Icono nombre={e === 'retrasado' ? 'alerta' : 'euro'} tam={15} />
                      </span>
                      <span className="casilla-mes-importe">{centimos ? formatoEuros(centimos).replace(/ €$/, '') : '—'}</span>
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
              {pasados > 0 && (
                <p className="aviso-suave">
                  {pasados === 1 ? 'El primer mes ya ha pasado y saldrá' : `Los ${pasados} primeros meses ya han pasado y saldrán`} por cobrar. Si ya está pagado o no se
                  cobra, tócalo después en su calendario.
                </p>
              )}
            </div>
          </>
        ) : (
          <EditorPrecio valor={precio} onCambiar={setPrecio} etiqueta="Precio *" />
        )}

        <Campo etiqueta="Notas" ancho="completo">
          <TextoAuto value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Lo que haga falta recordar (sin datos bancarios)" />
        </Campo>
      </form>
    </Modal>
  );
}
