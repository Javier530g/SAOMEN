import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Cobro, Id, Mes } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Modal } from '../componentes/Modal';
import { Icono } from '../componentes/Icono';
import { mesActual, nombreMesCapital, sumarMeses } from '../logica/fechas';
import { entregaDe } from '../logica/web';
import {
  aplicarDecision,
  centimosDeTexto,
  claveDeCobro,
  clientesDeCobros,
  conIva,
  cuotaFinal,
  cuotasPorRevisar,
  desgloseIva,
  formatoEuros,
  IVA_GENERAL,
  pagaLoMismo,
  resolverCobros,
  type CambioCuota,
  type ClienteCobro,
  type DecisionCuota,
} from '../logica/cobros';
import { Monograma } from '../web/visual';

/**
 * Lo común de Cobros: los cobros tal y como cuentan (con las fechas de
 * entrega de los proyectos y sin los presupuestos sin aceptar), todos los
 * clientes de las dos partes, y la ventana que pregunta qué hacer con las
 * cuotas de redes cuando cambia el precio de un plan, el plan de un cliente o
 * se archiva.
 */

interface Valor {
  /**
   * Revisa las cuotas de esos clientes de redes (o de todos). A un cliente
   * nuevo sin cuota se le pone la de su plan desde este mes; lo demás se
   * pregunta. Con `preguntar` (al cambiar el precio de un plan, o al revisar
   * desde Cobros) se pregunta todo: a los clientes de siempre se les puede
   * dejar otro precio. Se puede llamar justo después de guardar: se mira con
   * los datos ya guardados.
   */
  revisarCuotas(clienteIds?: Id[], opciones?: { preguntar?: boolean }): void;
}

const Contexto = createContext<Valor | null>(null);

export function EstadoCobrosProvider({ children }: { children: ReactNode }) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const [pedido, setPedido] = useState<{ ids: Id[] | null; preguntar: boolean } | null>(null);
  const [preguntas, setPreguntas] = useState<CambioCuota[] | null>(null);

  // Va en un efecto para mirar los datos con lo que se acaba de guardar.
  useEffect(() => {
    if (!pedido) return;
    const ids = pedido.ids ? new Set(pedido.ids) : null;
    const cambios = cuotasPorRevisar(
      datos.clientes.filter((c) => !ids || ids.has(c.id)),
      datos.planes,
      datos.cobros,
    );
    const iva = datos.ajustes.iva.porDefecto;
    // Sin cuota y sin un cobro mensual suyo: se le pone la del plan (con IVA) sin preguntar.
    const nuevas = pedido.preguntar ? [] : cambios.filter((c) => !c.cobro && !cobroMensualPropio(datos.cobros, c.cliente.id));
    // Cambió algo pero paga lo mismo (otro plan con el mismo precio, ya no se le cobraba…): no hace falta preguntar.
    const iguales = cambios.filter(pagaLoMismo);
    for (const c of nuevas) acciones.guardarCobro(aplicarDecision(c, { tipo: 'cambiar', desde: mesActual(), iva }));
    for (const c of iguales) acciones.guardarCobro(aplicarDecision(c, { tipo: 'mantener' }));
    if (nuevas.length === 1) aviso(`${nuevas[0].cliente.nombreComercial}: cuota de ${formatoEuros(conIva(nuevas[0].nueva, iva))} al mes desde este mes`);
    else if (nuevas.length > 1) aviso(`Cuota mensual añadida a ${nuevas.length} clientes desde este mes`);
    const resto = cambios.filter((c) => !nuevas.includes(c) && !iguales.includes(c));
    setPedido(null);
    if (resto.length) setPreguntas(resto);
  }, [pedido, datos, acciones, aviso]);

  const revisarCuotas = useCallback((clienteIds?: Id[], opciones?: { preguntar?: boolean }) => setPedido({ ids: clienteIds ?? null, preguntar: !!opciones?.preguntar }), []);
  const valor = useMemo(() => ({ revisarCuotas }), [revisarCuotas]);

  return (
    <Contexto.Provider value={valor}>
      {children}
      {preguntas && <DecidirCuotas cambios={preguntas} onCerrar={() => setPreguntas(null)} />}
    </Contexto.Provider>
  );
}

/** El cobro mensual que se le hizo a mano a un cliente de redes (si aún se cobra): con él, la cuota del plan se sumaría. */
function cobroMensualPropio(cobros: Cobro[], clienteId: Id): Cobro | undefined {
  return cobros.find((x) => x.parte === 'redes' && x.clienteId === clienteId && x.origen === 'manual' && x.mensual && cuotaFinal(x) > 0);
}

export function useRevisarCuotas() {
  const v = useContext(Contexto);
  if (!v) throw new Error('useRevisarCuotas debe usarse dentro de <EstadoCobrosProvider>');
  return v.revisarCuotas;
}

// ---------- Datos de Cobros ----------

export interface DatosCobros {
  /** Los que cuentan (con las fechas de entrega ya puestas). */
  vivos: Cobro[];
  /** Los de proyectos que aún son propuesta. */
  presupuestos: Cobro[];
  clientes: ClienteCobro[];
  porClave: Map<string, ClienteCobro>;
  claveDe(c: Cobro): string;
  clienteDe(c: Cobro): ClienteCobro | undefined;
  /** «Redes · Plan Crecimiento», el nombre del proyecto o del pack, o el concepto. */
  concepto(c: Cobro): string;
  /** Clientes de redes cuya cuota no cuadra con su plan (para el aviso de Cobros). */
  porRevisar: CambioCuota[];
}

export function useCobros(): DatosCobros {
  const { datos } = useDatos();
  return useMemo(() => {
    const proyectos = new Map(datos.proyectos.map((p) => [p.id, p]));
    const packs = new Map(datos.packs.map((k) => [k.id, k]));
    const planes = new Map(datos.planes.map((p) => [p.id, p]));
    const redes = new Map(datos.clientes.map((c) => [c.id, c]));
    const { vivos, presupuestos } = resolverCobros(datos.cobros, (id) => {
      const p = proyectos.get(id);
      return p && { nombre: p.nombre, estado: p.estado, entrega: entregaDe(p.id, datos.fechasWeb)?.fecha ?? null };
    });
    const clientes = clientesDeCobros(datos.clientes, datos.clientesWeb);
    const porClave = new Map(clientes.map((c) => [c.clave, c]));
    const claveDe = (c: Cobro) => claveDeCobro(c, clientes);
    const concepto = (c: Cobro): string => {
      if (c.origen === 'plan') {
        const plan = planes.get(redes.get(c.clienteId)?.planId ?? '');
        return plan ? `Redes · Plan ${plan.nombre}` : 'Redes · Cuota mensual';
      }
      if (c.origen === 'proyecto') return proyectos.get(c.refId ?? '')?.nombre ?? (c.concepto || 'Proyecto web');
      if (c.origen === 'pack') return packs.get(c.refId ?? '')?.nombre ?? (c.concepto || 'Pack de horas');
      return c.concepto.trim() || 'Cobro';
    };
    const porRevisar = cuotasPorRevisar(datos.clientes, datos.planes, datos.cobros);
    return { vivos, presupuestos, clientes, porClave, claveDe, clienteDe: (c) => porClave.get(claveDe(c)), concepto, porRevisar };
  }, [datos]);
}

// ---------- ¿Qué hacemos con las cuotas? ----------

/** Por qué se pregunta: qué ha cambiado desde la última vez. Los precios de los planes van sin IVA. */
function motivo(c: CambioCuota): string {
  const antes = c.cobro?.planVisto;
  if (!c.cliente.activo) return 'Está archivado';
  if (antes && !antes.activo) return 'Vuelve a estar activo';
  if (!c.plan) return 'Ya no tiene plan';
  if (antes && antes.planId !== c.visto.planId) return `Ha pasado al plan ${c.plan.nombre}${c.nueva ? ` (${formatoEuros(c.nueva)} al mes sin IVA)` : ''}`;
  if (c.plan.precio === null) return `El plan ${c.plan.nombre} ya no tiene precio`;
  if (antes && antes.precio !== null && antes.precio !== c.plan.precio)
    return `El plan ${c.plan.nombre} ha pasado de ${formatoEuros(antes.precio)} a ${formatoEuros(c.plan.precio)} al mes (sin IVA)`;
  return `Su plan, ${c.plan.nombre}, cuesta ${formatoEuros(c.nueva)} al mes sin IVA`;
}

/** Desde cuándo se aplica, por defecto: al empezar a cobrar, este mes; al cambiar o dejar de cobrar, el que viene. */
const mesPorDefecto = (c: CambioCuota): Mes => (c.actual === 0 ? mesActual() : sumarMeses(mesActual(), 1));

/** Meses que se pueden elegir: desde hace un año hasta dentro de un año. */
function mesesElegibles(): Mes[] {
  const hoy = mesActual();
  return Array.from({ length: 25 }, (_, i) => sumarMeses(hoy, i - 12));
}

/** Lo que se elige para un cliente: dejarlo, el precio del plan u otro precio (escrito como diga el IVA de arriba). */
interface Eleccion {
  tipo: 'mantener' | 'cambiar' | 'otro';
  desde: Mes;
  otro: string;
}

function DecidirCuotas({ cambios, onCerrar }: { cambios: CambioCuota[]; onCerrar: () => void }) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const propios = useMemo(() => new Map(cambios.map((c) => [c.cliente.id, cobroMensualPropio(datos.cobros, c.cliente.id)])), [cambios, datos.cobros]);
  // Lo de siempre se queda como está si ya paga algo (o tiene su propio cobro mensual): así no se cambia nada sin querer.
  const porDefecto = (c: CambioCuota): Eleccion => ({
    tipo: c.nueva > 0 && c.actual === 0 && !propios.get(c.cliente.id) ? 'cambiar' : c.nueva === 0 && c.actual > 0 ? 'cambiar' : 'mantener',
    desde: mesPorDefecto(c),
    otro: '',
  });
  const [elecciones, setElecciones] = useState<Record<Id, Eleccion>>(() => Object.fromEntries(cambios.map((c) => [c.cliente.id, porDefecto(c)])));
  const pctNuevo = datos.ajustes.iva.porDefecto || IVA_GENERAL;
  const [iva, setIva] = useState(datos.ajustes.iva.porDefecto);
  const meses = useMemo(mesesElegibles, []);
  const poner = (id: Id, cambios: Partial<Eleccion>) => setElecciones((x) => ({ ...x, [id]: { ...x[id], ...cambios } }));
  const todos = (tipo: 'mantener' | 'cambiar') => setElecciones(Object.fromEntries(cambios.map((c) => [c.cliente.id, { ...elecciones[c.cliente.id], tipo }])));

  /** Lo decidido para un cliente, o el error si «otro precio» no vale. */
  function decision(c: CambioCuota): DecisionCuota | string {
    const e = elecciones[c.cliente.id];
    if (e.tipo === 'mantener') return { tipo: 'mantener' };
    if (e.tipo === 'cambiar') return { tipo: 'cambiar', desde: e.desde, iva };
    const escrito = centimosDeTexto(e.otro);
    if (escrito === null || escrito <= 0) return `Escribe el precio de ${c.cliente.nombreComercial}, por ejemplo 270.`;
    return { tipo: 'otro', desde: e.desde, cuota: conIva(escrito, iva), iva };
  }
  const decisiones = cambios.map(decision);
  const error = decisiones.find((d): d is string => typeof d === 'string') ?? null;

  function guardar() {
    if (error) return;
    cambios.forEach((c, i) => acciones.guardarCobro(aplicarDecision(c, decisiones[i] as DecisionCuota)));
    aviso(cambios.length === 1 ? 'Cuota guardada' : 'Cuotas guardadas');
    onCerrar();
  }

  const conPlan = cambios.some((c) => c.nueva > 0);

  return (
    <Modal
      abierto
      titulo={cambios.length === 1 ? `Cuota de ${cambios[0].cliente.nombreComercial}` : 'Cuotas de redes'}
      onCerrar={onCerrar}
      ancho={620}
      pie={
        <>
          {error && <span className="pie-error">{error}</span>}
          <button className="boton" onClick={onCerrar}>
            Decidir luego
          </button>
          <button className="boton boton-primario" onClick={guardar} disabled={!!error}>
            Guardar
          </button>
        </>
      }
    >
      <div className="decidir-cuotas">
        <p className="tenue">
          {cambios.length === 1 ? 'Ha cambiado algo de este cliente.' : 'Ha cambiado algo de estos clientes.'} Elige qué pasa con lo que pagan cada mes: lo que ya se ha
          cobrado no se toca. A los clientes de siempre les puedes dejar <b>otro precio</b>.
        </p>
        {conPlan && (
          <div className="decidir-iva">
            <span className="campo-etiqueta">Los precios nuevos</span>
            <div className="chips-filtro chips-iva" role="radiogroup" aria-label="IVA de los precios nuevos">
              <button type="button" role="radio" aria-checked={iva > 0} className={`chip-filtro ${iva > 0 ? 'activo' : ''}`} onClick={() => setIva(pctNuevo)}>
                + IVA {pctNuevo} %
              </button>
              <button type="button" role="radio" aria-checked={iva === 0} className={`chip-filtro ${iva === 0 ? 'activo' : ''}`} onClick={() => setIva(0)}>
                Sin IVA
              </button>
            </div>
          </div>
        )}
        {cambios.length > 1 && (
          <div className="decidir-todos">
            <button className="boton boton-pequeno" onClick={() => todos('mantener')}>
              Todos: dejarlo como está
            </button>
            <button className="boton boton-pequeno" onClick={() => todos('cambiar')}>
              Todos: el precio del plan
            </button>
          </div>
        )}
        <ul className="lista-decidir">
          {cambios.map((c) => {
            const e = elecciones[c.cliente.id];
            const propio = propios.get(c.cliente.id);
            const delPlan = conIva(c.nueva, iva);
            const escrito = centimosDeTexto(e.otro);
            const opciones: { tipo: Eleccion['tipo']; texto: string }[] = [
              { tipo: 'mantener', texto: c.actual > 0 ? `Seguir con ${formatoEuros(c.actual)}` : 'No cobrarle' },
              { tipo: 'cambiar', texto: c.nueva > 0 ? `${c.actual > 0 ? 'Pasar a' : 'Cobrarle'} ${formatoEuros(delPlan)}` : 'Dejar de cobrar' },
              ...(c.cliente.activo ? [{ tipo: 'otro' as const, texto: 'Otro precio' }] : []),
            ];
            return (
              <li key={c.cliente.id} className="fila-decidir">
                <div className="fila-decidir-cliente">
                  <Monograma cliente={{ nombre: c.cliente.nombreComercial, color: c.cliente.color }} tam={36} />
                  <div>
                    <b>{c.cliente.nombreComercial}</b>
                    <span className="tenue pequeno">
                      {motivo(c)}. {c.actual > 0 ? `Ahora paga ${formatoEuros(c.actual)} al mes${c.ivaActual > 0 ? ' con IVA' : ''}.` : 'Ahora no paga cuota.'}
                    </span>
                  </div>
                </div>
                {propio && c.actual === 0 && (
                  <p className="aviso-suave aviso-decidir">
                    <Icono nombre="alerta" tam={16} />
                    <span>
                      Ya tiene «{propio.concepto || 'Cobro mensual'}» de {formatoEuros(cuotaFinal(propio))} al mes. Si le cobras el plan, se sumará a ese cobro.
                    </span>
                  </p>
                )}
                <div className="chips-filtro opciones-decidir" role="radiogroup" aria-label={`Cuota de ${c.cliente.nombreComercial}`}>
                  {opciones.map((o) => (
                    <button
                      key={o.tipo}
                      type="button"
                      role="radio"
                      aria-checked={e.tipo === o.tipo}
                      className={`chip-filtro ${e.tipo === o.tipo ? 'activo' : ''}`}
                      onClick={() => poner(c.cliente.id, { tipo: o.tipo })}
                    >
                      {o.texto}
                    </button>
                  ))}
                </div>
                {e.tipo === 'otro' && (
                  <div className="decidir-otro">
                    <div className="entrada-euros">
                      <input
                        inputMode="decimal"
                        aria-label={`Precio al mes de ${c.cliente.nombreComercial}`}
                        value={e.otro}
                        onChange={(ev) => poner(c.cliente.id, { otro: ev.target.value })}
                        placeholder="0"
                        autoFocus
                      />
                      <span>€ al mes{iva > 0 ? ' + IVA' : ''}</span>
                    </div>
                    {escrito !== null && escrito > 0 && (
                      <span className="tenue pequeno">
                        Pagará <b>{formatoEuros(conIva(escrito, iva))}</b>
                        {iva > 0 ? ` (${desgloseIva(conIva(escrito, iva), iva)})` : ' (sin IVA)'}
                      </span>
                    )}
                  </div>
                )}
                {e.tipo !== 'mantener' && (
                  <label className="decidir-desde">
                    <span>Desde</span>
                    <select value={e.desde} onChange={(ev) => poner(c.cliente.id, { desde: ev.target.value })}>
                      {meses.map((m) => (
                        <option key={m} value={m}>
                          {nombreMesCapital(m)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}
