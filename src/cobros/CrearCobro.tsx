import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import type { Cobro, FechaISO, Id, Mes, MetodoPago, TramoCuota } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Modal } from '../componentes/Modal';
import { TextoAuto } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { conTecladoFisico, useEsMovil } from '../componentes/useMedia';
import { hoyISO, mesActual, mesDeFecha, nombreMes, sumarMeses } from '../logica/fechas';
import { normalizar, nuevoId } from '../logica/util';
import { centimosDeTexto, cobroPuntual, conCuotas, conMarcas, desgloseIva, formatoEuros, totalEscrito, type ClienteCobro, type Marca, type ModoIva } from '../logica/cobros';
import { Monograma } from '../web/visual';
import { useCobros } from './EstadoCobros';
import { estadoPrecioInicial, fechaMasMeses, FilasPlazos, validarPrecio, type EstadoPrecio } from './Formularios';
import { ChipsMetodo } from './comunes';
import { DibujoIguales, DibujoMedida, DibujoMensual, DibujoPagado, DibujoPendiente, DibujoUnPago } from './dibujos';
import { AsiQuedaraMeses, ayer, ChipsDia, ChipsDuracion, ElegirFecha, ElegirIva, ElegirMes, finDeMes, FraseCuota, LineaIva, Seccion, VistaPlazos } from './PiezasCobro';
import { useCondiciones } from './Condiciones';
import { diaYMes } from './visual';

/** Cómo se cobra un cobro nuevo: la misma cuota cada mes, todo de una vez o en varios pagos. */
export type TipoNuevo = 'mensual' | 'unico' | 'plazos';
type Paso = 'cliente' | 'tipo' | 'que' | 'cuando' | 'resumen';

const TIPOS: Record<TipoNuevo, { titulo: string; texto: string; Dibujo: () => ReactElement }> = {
  mensual: { titulo: 'Cada mes', texto: 'La misma cuota todos los meses: mantenimiento, hosting…', Dibujo: DibujoMensual },
  unico: { titulo: 'De una vez', texto: 'Un trabajo que se paga todo junto.', Dibujo: DibujoUnPago },
  plazos: { titulo: 'En varios pagos', texto: 'Un trabajo que se paga por partes: mitad y mitad, en plazos…', Dibujo: DibujoIguales },
};

/** Las tres tarjetas para elegir cómo se cobra, cada una con su dibujo. */
export function TiposCobro({ onElegir, valor = null }: { onElegir: (t: TipoNuevo) => void; valor?: TipoNuevo | null }) {
  return (
    <div className="tipos-cobro">
      {(Object.keys(TIPOS) as TipoNuevo[]).map((t) => {
        const { titulo, texto, Dibujo } = TIPOS[t];
        return (
          <button key={t} type="button" className={`tipo-cobro ${valor === t ? 'activo' : ''}`} aria-pressed={valor === t} onClick={() => onElegir(t)}>
            <span className="tipo-cobro-dibujo">
              <Dibujo />
            </span>
            <span className="tipo-cobro-texto">
              <b>{titulo}</b>
              <span>{texto}</span>
            </span>
            <Icono nombre="der" tam={18} />
          </button>
        );
      })}
    </div>
  );
}

const SUGERENCIAS: Record<'mensual' | 'puntual', string[]> = {
  mensual: ['Mantenimiento web', 'Hosting y dominio', 'Gestión de anuncios', 'Newsletter'],
  puntual: ['Sesión de fotos', 'Logotipo', 'Vídeo', 'Campaña'],
};

const PREGUNTA: Record<Paso, string> = {
  cliente: '¿Para quién es?',
  tipo: '¿Cómo os lo van a pagar?',
  que: '¿Qué se cobra?',
  cuando: '¿Cuándo?',
  resumen: 'Así quedará',
};

/**
 * Crear un cobro paso a paso, una pregunta cada vez: para quién, cómo lo
 * pagan, qué y cuánto, cuándo, y al final cómo quedará (donde se marca lo
 * que ya estuviera cobrado). Se salta lo que ya se sabe. Cerrar no guarda nada.
 */
export function CrearCobro({
  cliente,
  tipo: tipoInicial,
  onCerrar,
  onCreado,
}: {
  /** El cliente ya elegido (desde su ficha). */
  cliente?: ClienteCobro;
  /** Cómo se cobra, si ya se ha elegido. */
  tipo?: TipoNuevo;
  onCerrar: () => void;
  onCreado?: (id: Id) => void;
}) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const c = useCobros();
  const esMovil = useEsMovil();
  const hoy = hoyISO();
  const actual = mesActual();

  const pasos: Paso[] = [...(cliente ? [] : ['cliente' as const]), ...(tipoInicial ? [] : ['tipo' as const]), 'que', 'cuando', 'resumen'];
  const [paso, setPaso] = useState<Paso>(pasos[0]);
  // Cada paso entra deslizándose: desde la derecha al avanzar y desde la izquierda al volver.
  const [sentido, setSentido] = useState<'adelante' | 'atras' | null>(null);
  const n = pasos.indexOf(paso);
  const irA = (p: Paso) => {
    setSentido(pasos.indexOf(p) > n ? 'adelante' : 'atras');
    setPaso(p);
  };
  const cuerpo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    cuerpo.current?.closest('.modal-cuerpo')?.scrollTo(0, 0);
  }, [paso]);

  const [clave, setClave] = useState(cliente?.clave ?? '');
  const [tipoElegido, setTipoElegido] = useState<TipoNuevo | null>(tipoInicial ?? null);
  const tipo = tipoElegido ?? 'mensual';
  const [concepto, setConcepto] = useState('');
  const [importe, setImporte] = useState('');
  // Se escribe sin IVA y se le suma (lo normal), con el IVA incluido o sin IVA: lo de siempre de ese cliente.
  const cond = useCondiciones();
  const [iva, setIva] = useState<ModoIva>(() => cond.ivaDe(cliente?.clave));
  // Cada mes
  const [inicio, setInicio] = useState<Mes>(actual);
  const [dia, setDia] = useState(1);
  const [meses, setMeses] = useState<number | null>(null);
  // De una vez
  const [pagado, setPagado] = useState<boolean | null>(null);
  const [fecha, setFecha] = useState<FechaISO>(hoy);
  // En varios pagos
  const [reparto, setReparto] = useState<'iguales' | 'medida'>('iguales');
  const [nPagos, setNPagos] = useState(2);
  const [primera, setPrimera] = useState<FechaISO>(hoy);
  const [medida, setMedida] = useState<EstadoPrecio | null>(null);
  // Al final
  const [marcas, setMarcas] = useState<{ firma: string; m: ReadonlyMap<string, Marca> }>({ firma: '', m: new Map() });
  const [metodo, setMetodo] = useState<MetodoPago | null>(() => cond.metodoDe(cliente?.clave));
  const [notas, setNotas] = useState('');
  const [conNota, setConNota] = useState(false);

  const elegido = c.porClave.get(clave);
  const centimos = centimosDeTexto(importe);
  /** Lo que pagará el cliente (con el IVA). */
  const totalCliente = centimos !== null ? totalEscrito(centimos, iva) : null;
  const base = useMemo(() => cobroPuntual({ id: nuevoId(), parte: 'web', clienteId: '', origen: 'manual', refId: null, concepto: '' }, []), []);

  // A medida se parte de los pagos iguales (y se vuelve a partir si cambia el precio).
  const inicialMedida = useMemo(
    () => {
      // Los plazos, escritos como el precio (sin IVA, con él incluido o sin IVA).
      const partes = validarPrecio({ total: importe, iva: { pct: 0, incluido: false }, forma: 'plazos', n: nPagos, inicio: primera, filas: [] }, null).plazos ?? [];
      return { ...estadoPrecioInicial(partes, 'medida', iva), iva };
    },
    [importe, nPagos, primera, iva],
  );
  const precio: EstadoPrecio | null =
    tipo === 'unico'
      ? { total: importe, iva, forma: 'unico', n: 1, inicio: fecha, filas: [] }
      : tipo === 'plazos'
        ? reparto === 'medida'
          ? { ...(medida ?? inicialMedida), total: importe, iva }
          : { total: importe, iva, forma: 'plazos', n: nPagos, inicio: primera, filas: [] }
        : null;
  const firmaPrecio = precio
    ? JSON.stringify([precio.total, precio.iva, precio.forma, precio.n, precio.inicio, precio.filas.map((f) => [f.id, f.fecha, f.importe])])
    : '';
  const vPrecio = useMemo(() => (precio ? validarPrecio(precio, null) : null), [firmaPrecio]);

  const tramos: TramoCuota[] | null =
    tipo === 'mensual' && centimos && centimos > 0
      ? [{ desde: inicio, cuota: totalCliente!, iva: iva.pct }, ...(meses ? [{ desde: sumarMeses(inicio, meses), cuota: 0, iva: 0 }] : [])]
      : null;
  const resultado: Cobro | null = tramos
    ? conCuotas({ ...base, mensual: true, plazos: [] }, tramos, dia)
    : vPrecio?.plazos
      ? { ...base, mensual: false, plazos: vPrecio.plazos, tramos: [] }
      : null;

  // Lo marcado al final vale mientras no cambien los pagos (los plazos se marcan por su posición).
  const firma = tipo === 'mensual' ? 'mensual' : `${tipo}:${firmaPrecio}`;
  const marcasVivas: ReadonlyMap<string, Marca> =
    tipo === 'unico' ? new Map(pagado ? [['0', 'cobrado' as const]] : []) : marcas.firma === firma ? marcas.m : new Map();
  const ponerMarcas = (m: ReadonlyMap<string, Marca>) => setMarcas({ firma, m });
  const final = resultado ? conMarcas(resultado, marcasVivas, hoy, metodo) : null;
  const hayCobradas = [...marcasVivas.values()].includes('cobrado');

  const errorQue =
    (!concepto.trim() && 'Escribe qué se cobra.') ||
    ((centimos === null || centimos <= 0) &&
      (importe.trim() ? 'Escribe el importe en euros, por ejemplo 250.' : tipo === 'mensual' ? 'Pon la cuota al mes.' : 'Pon el precio.')) ||
    null;
  const errorCuando =
    (tipo === 'unico' && pagado === null && 'Dinos si ya os lo han pagado.') ||
    (tipo === 'unico' && pagado && fecha > hoy && 'Si ya está pagado, la fecha no puede ser después de hoy.') ||
    (vPrecio?.error ?? null);
  const error = paso === 'cliente' ? (elegido ? null : 'Elige el cliente.') : paso === 'que' ? errorQue : paso === 'cuando' ? errorCuando : paso === 'resumen' ? (final ? null : errorQue || errorCuando) : null;

  const siguiente = (e?: FormEvent) => {
    e?.preventDefault();
    if (!error) irA(pasos[n + 1]);
  };

  function crear() {
    if (!final || !elegido || errorQue || errorCuando) return;
    const listo: Cobro = {
      ...final,
      parte: elegido.redesId ? 'redes' : 'web',
      clienteId: (elegido.redesId ?? elegido.webId)!,
      concepto: concepto.trim(),
      notas: notas.trim() ? notas : '',
    };
    acciones.guardarCobro(listo);
    onCerrar();
    aviso('Cobro creado', 'ok', () => acciones.eliminarCobro(listo.id));
    onCreado?.(listo.id);
  }

  // ---------- Cada paso ----------
  let contenido: ReactNode;
  if (paso === 'cliente') {
    contenido = (
      <PasoCliente
        clave={clave}
        onElegir={(k) => {
          // Con otro cliente, su IVA y su forma de pago de siempre.
          if (k !== clave) {
            setIva(cond.ivaDe(k));
            setMetodo(cond.metodoDe(k));
            setMedida(null);
          }
          setClave(k);
          irA(pasos[n + 1]);
        }}
      />
    );
  } else if (paso === 'tipo') {
    contenido = (
      <>
        <TiposCobro
          valor={tipoElegido}
          onElegir={(t) => {
            setTipoElegido(t);
            irA(pasos[n + 1]);
          }}
        />
        <p className="tenue pequeno">Las cuotas de los planes de redes y los precios de los proyectos y packs web salen solos: no hace falta crearlos aquí.</p>
      </>
    );
  } else if (paso === 'que') {
    const anteriores = datos.cobros
      .filter((x) => x.origen === 'manual' && x.mensual === (tipo === 'mensual') && x.concepto.trim())
      .sort((a, b) => b.actualizadoEn.localeCompare(a.actualizadoEn))
      .map((x) => x.concepto.trim());
    const vistas = new Set<string>();
    const sugerencias = [...anteriores, ...SUGERENCIAS[tipo === 'mensual' ? 'mensual' : 'puntual']]
      .filter((s) => {
        const k = normalizar(s);
        if (vistas.has(k)) return false;
        vistas.add(k);
        return true;
      })
      .slice(0, 6);
    contenido = (
      <form id="paso-crear-cobro" className="paso-crear-campos" onSubmit={siguiente}>
        <div className="campo">
          <input
            className="entrada-grande"
            aria-label="Qué se cobra"
            value={concepto}
            onChange={(e) => setConcepto(e.target.value)}
            placeholder={tipo === 'mensual' ? 'Mantenimiento web, hosting…' : 'Sesión de fotos, logotipo…'}
            autoFocus={conTecladoFisico()}
            enterKeyHint="next"
          />
          <div className="chips-filtro sugerencias-concepto" aria-label="Ideas">
            {sugerencias.map((s) => (
              <button key={s} type="button" className={`chip-filtro ${normalizar(s) === normalizar(concepto.trim()) ? 'activo' : ''}`} onClick={() => setConcepto(s)}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="campo">
          <label className="pregunta-secundaria" htmlFor="importe-nuevo">
            {tipo === 'mensual' ? '¿Cuánto al mes?' : '¿Cuánto en total?'}
          </label>
          <div className="entrada-euros entrada-euros-enorme">
            <input
              id="importe-nuevo"
              inputMode="decimal"
              value={importe}
              onChange={(e) => {
                setImporte(e.target.value);
                setMedida(null);
              }}
              placeholder="0"
              enterKeyHint="next"
            />
            <span>€{tipo === 'mensual' ? ' al mes' : ''}</span>
          </div>
          <ElegirIva valor={iva} onCambiar={(m) => (setIva(m), setMedida(null))} />
          <LineaIva total={totalCliente} pct={iva.pct} sufijo={tipo === 'mensual' ? ' al mes' : ''} />
        </div>
      </form>
    );
  } else if (paso === 'cuando') {
    contenido = (
      <form id="paso-crear-cobro" className="paso-crear-campos" onSubmit={siguiente}>
        {tipo === 'mensual' && (
          <>
            <Seccion icono="calendario" titulo="¿Desde qué mes?">
              <ElegirMes valor={inicio} onCambiar={setInicio} min={sumarMeses(actual, -24)} max={sumarMeses(actual, 24)} />
              {inicio < actual && <p className="nota-paso">Empieza en un mes que ya ha pasado: en el último paso podrás marcar lo que ya os hayan pagado.</p>}
            </Seccion>
            <Seccion icono="euro" titulo="¿Qué día del mes se cobra?">
              <ChipsDia dia={dia} onCambiar={setDia} />
            </Seccion>
            <Seccion icono="reloj" titulo="¿Hasta cuándo?">
              <ChipsDuracion meses={meses} inicio={inicio} onCambiar={setMeses} />
            </Seccion>
          </>
        )}

        {tipo === 'unico' && (
          <>
            <Seccion icono="euro" titulo="¿Ya os lo han pagado?">
              <div className="opciones-grandes">
                <Opcion activo={pagado === false} Dibujo={DibujoPendiente} titulo="Aún no" texto="Queda por cobrar para el día que toque." onClick={() => setPagado(false)} />
                <Opcion
                  activo={pagado === true}
                  Dibujo={DibujoPagado}
                  titulo="Sí, ya está pagado"
                  texto="Queda apuntado como cobrado."
                  onClick={() => {
                    setPagado(true);
                    if (fecha > hoy) setFecha(hoy);
                  }}
                />
              </div>
            </Seccion>
            {pagado !== null && (
              <Seccion icono="calendario" titulo={pagado ? '¿Qué día os lo pagaron?' : '¿Cuándo os lo van a pagar?'}>
                <ElegirFecha
                  valor={fecha}
                  onCambiar={setFecha}
                  max={pagado ? hoy : undefined}
                  rapidas={
                    pagado
                      ? [
                          ['Hoy', hoy],
                          ['Ayer', ayer(hoy)],
                        ]
                      : [
                          ['Hoy', hoy],
                          ['A fin de mes', finDeMes(hoy)],
                          ['Dentro de un mes', fechaMasMeses(hoy, 1)],
                        ]
                  }
                />
                <DosFechas fecha={fecha} pagado={pagado} />
              </Seccion>
            )}
            {pagado && (
              <Seccion icono="cartera" titulo="¿Cómo os lo pagaron?">
                <ChipsMetodo valor={metodo} onCambiar={setMetodo} />
              </Seccion>
            )}
          </>
        )}

        {tipo === 'plazos' && (
          <>
            <Seccion icono="cuadricula" titulo="¿Cómo se reparte?">
              <div className="opciones-grandes">
                <Opcion activo={reparto === 'iguales'} Dibujo={DibujoIguales} titulo="Partes iguales" texto="Un pago cada mes, todos iguales." onClick={() => setReparto('iguales')} />
                <Opcion activo={reparto === 'medida'} Dibujo={DibujoMedida} titulo="A medida" texto="Tú pones el día y el importe de cada pago." onClick={() => setReparto('medida')} />
              </div>
            </Seccion>
            {reparto === 'iguales' ? (
              <>
                <Seccion icono="lista" titulo="¿En cuántos pagos?">
                  <div className="chips-filtro" role="radiogroup" aria-label="Cuántos pagos">
                    {[2, 3, 4, 6].map((k) => (
                      <button
                        key={k}
                        type="button"
                        role="radio"
                        aria-checked={nPagos === k}
                        className={`chip-filtro ${nPagos === k ? 'activo' : ''}`}
                        onClick={() => {
                          setNPagos(k);
                          setMedida(null);
                        }}
                      >
                        {k === 2 ? '2 · mitad y mitad' : k}
                      </button>
                    ))}
                    <OtroNumero valor={nPagos} fijos={[2, 3, 4, 6]} onCambiar={(k) => (setNPagos(k), setMedida(null))} />
                  </div>
                </Seccion>
                <Seccion icono="calendario" titulo="¿Cuándo es el primer pago?">
                  <ElegirFecha
                    valor={primera}
                    onCambiar={(f) => (setPrimera(f), setMedida(null))}
                    rapidas={[
                      ['Hoy', hoy],
                      ['El día 1 que viene', `${sumarMeses(actual, 1)}-01`],
                    ]}
                  />
                </Seccion>
                {vPrecio?.plazos && (
                  <p className="nota-paso nota-paso-clara">
                    <b>
                      {vPrecio.plazos.length} pagos de {formatoEuros(vPrecio.plazos[0].importe)}
                    </b>
                    {vPrecio.plazos.some((p) => p.importe !== vPrecio.plazos![0].importe) ? ' (el último cuadra los céntimos)' : ''}: {listaFechas(vPrecio.plazos.map((p) => p.fecha))}.
                  </p>
                )}
              </>
            ) : (
              <Seccion icono="editar" titulo="Cada pago">
                <FilasPlazos valor={precio!} onCambiar={(e) => setMedida(e)} />
              </Seccion>
            )}
          </>
        )}
      </form>
    );
  } else {
    // ---------- Así quedará ----------
    const tocables = tipo === 'plazos' && !!final && !final.mensual;
    contenido = (
      <div className="paso-crear-campos">
        <div className="resumen-crear">
          <FilaResumen onClick={!cliente ? () => irA('cliente') : undefined} etiqueta="Para">
            <Monograma cliente={elegido} tam={28} />
            <b>{elegido?.nombre}</b>
          </FilaResumen>
          <FilaResumen onClick={() => irA('que')} etiqueta="Qué">
            <b>{concepto.trim()}</b>
            <span className="resumen-crear-importe">
              {totalCliente ? formatoEuros(totalCliente) : ''}
              {tipo === 'mensual' ? ' al mes' : tipo === 'plazos' && resultado ? ` en ${resultado.plazos.length} pagos` : ''}
              <span className="desglose-iva">{(totalCliente && desgloseIva(totalCliente, iva.pct)) || 'Sin IVA'}</span>
            </span>
          </FilaResumen>
          <FilaResumen onClick={() => irA('cuando')} etiqueta="Cuándo">
            <span>
              {tipo === 'mensual' ? (
                <FraseCuota centimos={null} dia={dia} inicio={inicio} meses={meses} />
              ) : tipo === 'unico' ? (
                pagado ? (
                  <>Pagado el {diaYMes(fecha)}</>
                ) : (
                  <>Toca cobrarlo el {diaYMes(fecha)}</>
                )
              ) : (
                resultado && <>{listaFechas(resultado.plazos.map((p) => p.fecha))}</>
              )}
            </span>
          </FilaResumen>
        </div>

        <div className="campo">
          <span className="campo-etiqueta">
            Mes a mes {(tipo === 'mensual' || tocables) && <span className="etiqueta-pista">· toca lo que ya esté cobrado</span>}
          </span>
          {tipo === 'mensual' ? (
            <AsiQuedaraMeses
              resultado={resultado}
              final={final}
              inicio={inicio}
              meses={meses}
              dia={dia}
              centimos={totalCliente}
              marcas={marcasVivas}
              onMarcas={ponerMarcas}
              pista
              conFrase={false}
            />
          ) : (
            final &&
            !final.mensual && (
              <VistaPlazos
                plazos={final.plazos}
                fijos={final.plazos.map(() => tipo === 'unico')}
                presupuesto={false}
                onTocar={(i) => {
                  const k = String(i);
                  const m = new Map(marcasVivas);
                  if (m.get(k) === 'cobrado') m.delete(k);
                  else m.set(k, 'cobrado');
                  ponerMarcas(m);
                }}
              />
            )
          )}
        </div>

        {hayCobradas && tipo !== 'unico' && (
          <div className="campo">
            <span className="campo-etiqueta">¿Cómo os lo pagaron? (lo ya cobrado)</span>
            <ChipsMetodo valor={metodo} onCambiar={setMetodo} />
          </div>
        )}

        {conNota ? (
          <div className="campo">
            <label className="campo-etiqueta" htmlFor="nota-cobro-nuevo">
              Nota
            </label>
            <TextoAuto id="nota-cobro-nuevo" value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Lo que haga falta recordar (sin datos bancarios)" autoFocus />
          </div>
        ) : (
          <button type="button" className="boton boton-suave boton-pequeno anadir-nota" onClick={() => setConNota(true)}>
            <Icono nombre="notas" tam={16} /> Añadir una nota
          </button>
        )}
      </div>
    );
  }

  const conPie = paso !== 'cliente' && paso !== 'tipo';
  return (
    <Modal
      abierto
      completa={esMovil}
      titulo="Nuevo cobro"
      clase="crear-cobro"
      ancho={600}
      onCerrar={onCerrar}
      onAtras={n > 0 ? () => irA(pasos[n - 1]) : undefined}
      pie={
        conPie ? (
          <>
            {error && <span className="pie-error">{error}</span>}
            {paso === 'resumen' ? (
              <button className="boton boton-primario boton-grande" onClick={crear} disabled={!!error}>
                <Icono nombre="check" tam={18} /> Crear cobro
              </button>
            ) : (
              <button className="boton boton-primario boton-grande" type="submit" form="paso-crear-cobro" disabled={!!error}>
                Siguiente <Icono nombre="der" tam={18} />
              </button>
            )}
          </>
        ) : undefined
      }
    >
      <div ref={cuerpo} key={paso} className={`paso-crear ${sentido ? `entra-${sentido}` : ''}`}>
        <div className="progreso-crear" aria-label={`Paso ${n + 1} de ${pasos.length}`}>
          {pasos.map((p, i) => (
            <span key={p} className={i < n ? 'hecho' : i === n ? 'ahora' : ''} />
          ))}
        </div>
        <h2 className="pregunta-paso">
          {PREGUNTA[paso]}
          {paso === 'tipo' && cliente && <span className="tenue"> · {cliente.nombre}</span>}
        </h2>
        {contenido}
      </div>
    </Modal>
  );
}

// ---------- Piezas de los pasos ----------

function PasoCliente({ clave, onElegir }: { clave: string; onElegir: (clave: string) => void }) {
  const c = useCobros();
  const [busca, setBusca] = useState('');
  const activos = c.clientes.filter((x) => x.activo).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const q = normalizar(busca.trim());
  const lista = q ? activos.filter((x) => normalizar(`${x.nombre} ${x.sector}`).includes(q)) : activos;
  return (
    <div className="elegir-lista">
      {activos.length > 8 && (
        <div className="buscador">
          <Icono nombre="buscar" tam={18} />
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente" aria-label="Buscar cliente" autoFocus={conTecladoFisico()} />
        </div>
      )}
      {lista.map((x) => (
        <button key={x.clave} type="button" className={`elegir-cliente ${x.clave === clave ? 'activo' : ''}`} onClick={() => onElegir(x.clave)}>
          <Monograma cliente={x} tam={40} />
          <span className="elegir-texto">
            <b>{x.nombre}</b>
            <span className="tenue">
              {x.redesId && x.webId ? 'Redes y web' : x.webId ? 'Web' : 'Redes'}
              {x.sector ? ` · ${x.sector}` : ''}
            </span>
          </span>
          <Icono nombre="der" tam={18} />
        </button>
      ))}
      {lista.length === 0 && <p className="tenue">Ningún cliente se llama así.</p>}
    </div>
  );
}

function Opcion({ activo, Dibujo, titulo, texto, onClick }: { activo: boolean; Dibujo: () => ReactElement; titulo: string; texto: string; onClick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={activo} className={`opcion-grande ${activo ? 'activo' : ''}`} onClick={onClick}>
      <Dibujo />
      <b>{titulo}</b>
      <span>{texto}</span>
    </button>
  );
}

function FilaResumen({ etiqueta, onClick, children }: { etiqueta: string; onClick?: () => void; children: ReactNode }) {
  const dentro = (
    <>
      <span className="resumen-crear-etiqueta">{etiqueta}</span>
      <span className="resumen-crear-valor">{children}</span>
      {onClick && (
        <span className="resumen-crear-cambiar">
          <Icono nombre="lapiz" tam={15} />
          <span>Cambiar</span>
        </span>
      )}
    </>
  );
  return onClick ? (
    <button type="button" className="resumen-crear-fila" onClick={onClick}>
      {dentro}
    </button>
  ) : (
    <div className="resumen-crear-fila">{dentro}</div>
  );
}

/** Las dos fechas que cuentan en un pago de una vez: de qué mes es y cuándo llega el dinero. */
function DosFechas({ fecha, pagado }: { fecha: FechaISO; pagado: boolean }) {
  return (
    <div className="dos-fechas">
      <span className="dos-fechas-una">
        <Icono nombre="calendario" tam={15} /> Cuenta en <b>{nombreMes(mesDeFecha(fecha), false)}</b>
      </span>
      {pagado ? (
        <span className="dos-fechas-una ec-cobrado">
          <Icono nombre="check" tam={15} /> Llegó el <b>{diaYMes(fecha)}</b>
        </span>
      ) : (
        <span className="dos-fechas-una ec-pendiente">
          <Icono nombre="euro" tam={15} /> Por cobrar
        </span>
      )}
    </div>
  );
}

/** «Otro» número que no está entre los chips: se abre un − n + al tocarlo. */
function OtroNumero({ valor, fijos, onCambiar }: { valor: number; fijos: number[]; onCambiar: (n: number) => void }) {
  const [abierto, setAbierto] = useState(!fijos.includes(valor));
  const activo = abierto || !fijos.includes(valor);
  return activo ? (
    <span className="otro-numero">
      <button type="button" className="boton-icono" aria-label="Un pago menos" onClick={() => onCambiar(Math.max(2, valor - 1))}>
        −
      </button>
      <b>{valor}</b>
      <button type="button" className="boton-icono" aria-label="Un pago más" onClick={() => onCambiar(Math.min(24, valor + 1))}>
        +
      </button>
    </span>
  ) : (
    <button
      type="button"
      className="chip-filtro"
      onClick={() => {
        setAbierto(true);
        if (fijos.includes(valor)) onCambiar(Math.min(24, Math.max(...fijos) + 1));
      }}
    >
      Otro
    </button>
  );
}

// ---------- Fechas ----------

/** «16 dic, 16 ene y 16 feb» (con muchos, el primero y el último). */
function listaFechas(fechas: FechaISO[]): string {
  const d = fechas.map(diaYMes);
  if (d.length <= 1) return d.join('');
  if (d.length > 4) return `del ${d[0]} al ${d[d.length - 1]}`;
  return `${d.slice(0, -1).join(', ')} y ${d[d.length - 1]}`;
}

