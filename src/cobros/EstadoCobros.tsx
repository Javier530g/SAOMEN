import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Cobro, Id, Mes } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Modal } from '../componentes/Modal';
import { mesActual, nombreMesCapital, sumarMeses } from '../logica/fechas';
import { entregaDe } from '../logica/web';
import {
  aplicarDecision,
  claveDeCobro,
  clientesDeCobros,
  cuotasPorRevisar,
  formatoEuros,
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
   * Revisa las cuotas de esos clientes de redes (o de todos). Las que faltan
   * se añaden solas desde este mes; si algo ha cambiado, se pregunta.
   * Se puede llamar justo después de guardar: se mira con los datos ya guardados.
   */
  revisarCuotas(clienteIds?: Id[]): void;
}

const Contexto = createContext<Valor | null>(null);

export function EstadoCobrosProvider({ children }: { children: ReactNode }) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const [pedido, setPedido] = useState<{ ids: Id[] | null } | null>(null);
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
    const nuevas = cambios.filter((c) => !c.cobro);
    // Cambió algo pero paga lo mismo (otro plan con el mismo precio, ya no se le cobraba…): no hace falta preguntar.
    const iguales = cambios.filter((c) => c.cobro && c.actual === c.nueva);
    for (const c of nuevas) acciones.guardarCobro(aplicarDecision(c, { tipo: 'cambiar', desde: mesActual() }));
    for (const c of iguales) acciones.guardarCobro(aplicarDecision(c, { tipo: 'mantener' }));
    if (nuevas.length === 1) aviso(`${nuevas[0].cliente.nombreComercial}: cuota de ${formatoEuros(nuevas[0].nueva)} al mes desde este mes`);
    else if (nuevas.length > 1) aviso(`Cuota mensual añadida a ${nuevas.length} clientes desde este mes`);
    const resto = cambios.filter((c) => c.cobro && c.actual !== c.nueva);
    setPedido(null);
    if (resto.length) setPreguntas(resto);
  }, [pedido, datos, acciones, aviso]);

  const revisarCuotas = useCallback((clienteIds?: Id[]) => setPedido({ ids: clienteIds ?? null }), []);
  const valor = useMemo(() => ({ revisarCuotas }), [revisarCuotas]);

  return (
    <Contexto.Provider value={valor}>
      {children}
      {preguntas && <DecidirCuotas cambios={preguntas} onCerrar={() => setPreguntas(null)} />}
    </Contexto.Provider>
  );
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

/** Por qué se pregunta: qué ha cambiado desde la última vez. */
function motivo(c: CambioCuota): string {
  const antes = c.cobro?.planVisto;
  if (!c.cliente.activo) return 'Está archivado';
  if (antes && !antes.activo) return 'Vuelve a estar activo';
  if (!c.plan) return 'Ya no tiene plan';
  if (antes && antes.planId !== c.visto.planId) return `Ha pasado al plan ${c.plan.nombre}${c.nueva ? ` (${formatoEuros(c.nueva)} al mes)` : ''}`;
  if (c.plan.precio === null) return `El plan ${c.plan.nombre} ya no tiene precio`;
  if (antes && antes.precio !== null && antes.precio !== c.plan.precio)
    return `El plan ${c.plan.nombre} ha pasado de ${formatoEuros(antes.precio)} a ${formatoEuros(c.plan.precio)} al mes`;
  return `Su plan, ${c.plan.nombre}, cuesta ${formatoEuros(c.nueva)} al mes`;
}

/** Desde cuándo se aplica, por defecto: al empezar a cobrar, este mes; al cambiar o dejar de cobrar, el que viene. */
const mesPorDefecto = (c: CambioCuota): Mes => (c.actual === 0 ? mesActual() : sumarMeses(mesActual(), 1));

/** Meses que se pueden elegir: desde hace un año hasta dentro de un año. */
function mesesElegibles(): Mes[] {
  const hoy = mesActual();
  return Array.from({ length: 25 }, (_, i) => sumarMeses(hoy, i - 12));
}

function DecidirCuotas({ cambios, onCerrar }: { cambios: CambioCuota[]; onCerrar: () => void }) {
  const { acciones } = useDatos();
  const aviso = useAviso();
  const [decisiones, setDecisiones] = useState<Record<Id, DecisionCuota>>(() =>
    Object.fromEntries(cambios.map((c) => [c.cliente.id, { tipo: 'cambiar', desde: mesPorDefecto(c) }])),
  );
  const meses = useMemo(mesesElegibles, []);
  const poner = (id: Id, d: DecisionCuota) => setDecisiones((x) => ({ ...x, [id]: d }));
  const todos = (tipo: 'mantener' | 'cambiar') =>
    setDecisiones(Object.fromEntries(cambios.map((c) => [c.cliente.id, tipo === 'mantener' ? { tipo } : { tipo, desde: mesPorDefecto(c) }])));

  function guardar() {
    for (const c of cambios) acciones.guardarCobro(aplicarDecision(c, decisiones[c.cliente.id]));
    aviso(cambios.length === 1 ? 'Cuota guardada' : 'Cuotas guardadas');
    onCerrar();
  }

  return (
    <Modal
      abierto
      titulo={cambios.length === 1 ? `Cuota de ${cambios[0].cliente.nombreComercial}` : 'Cuotas de redes'}
      onCerrar={onCerrar}
      ancho={600}
      pie={
        <>
          <button className="boton" onClick={onCerrar}>
            Decidir luego
          </button>
          <button className="boton boton-primario" onClick={guardar}>
            Guardar
          </button>
        </>
      }
    >
      <div className="decidir-cuotas">
        <p className="tenue">
          {cambios.length === 1 ? 'Ha cambiado algo de este cliente.' : 'Ha cambiado algo de estos clientes.'} Elige qué pasa con lo que pagan cada mes:
          lo que ya se ha cobrado no se toca.
        </p>
        {cambios.length > 1 && (
          <div className="decidir-todos">
            <button className="boton boton-pequeno" onClick={() => todos('mantener')}>
              Todos: dejarlo como está
            </button>
            <button className="boton boton-pequeno" onClick={() => todos('cambiar')}>
              Todos: cambiarlo
            </button>
          </div>
        )}
        <ul className="lista-decidir">
          {cambios.map((c) => {
            const d = decisiones[c.cliente.id];
            const desde = d.tipo === 'cambiar' ? d.desde : mesPorDefecto(c);
            return (
              <li key={c.cliente.id} className="fila-decidir">
                <div className="fila-decidir-cliente">
                  <Monograma cliente={{ nombre: c.cliente.nombreComercial, color: c.cliente.color }} tam={36} />
                  <div>
                    <b>{c.cliente.nombreComercial}</b>
                    <span className="tenue pequeno">
                      {motivo(c)}. {c.actual > 0 ? `Ahora paga ${formatoEuros(c.actual)} al mes.` : 'Ahora no paga cuota.'}
                    </span>
                  </div>
                </div>
                <div className="segmentado segmentado-decidir" role="radiogroup" aria-label={`Cuota de ${c.cliente.nombreComercial}`}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={d.tipo === 'mantener'}
                    className={d.tipo === 'mantener' ? 'activo' : ''}
                    onClick={() => poner(c.cliente.id, { tipo: 'mantener' })}
                  >
                    {c.actual > 0 ? `Seguir con ${formatoEuros(c.actual)}` : 'No cobrarle'}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={d.tipo === 'cambiar'}
                    className={d.tipo === 'cambiar' ? 'activo' : ''}
                    onClick={() => poner(c.cliente.id, { tipo: 'cambiar', desde })}
                  >
                    {c.nueva > 0 ? `${c.actual > 0 ? 'Pasar a' : 'Cobrarle'} ${formatoEuros(c.nueva)}` : 'Dejar de cobrar'}
                  </button>
                </div>
                {d.tipo === 'cambiar' && (
                  <label className="decidir-desde">
                    <span>Desde</span>
                    <select value={d.desde} onChange={(e) => poner(c.cliente.id, { tipo: 'cambiar', desde: e.target.value })}>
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
