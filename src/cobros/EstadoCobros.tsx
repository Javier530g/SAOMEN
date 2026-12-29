import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Cliente, Cobro, Id } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { entregaDe } from '../logica/web';
import { aplicarDecision, claveDeCobro, clientesDeCobros, cuotasPorRevisar, pagaLoMismo, resolverCobros, type CambioCuota, type ClienteCobro } from '../logica/cobros';
import { AsistenteCuotas } from './AsistenteCuotas';

/**
 * Lo común de Cobros: los cobros tal y como cuentan (con las fechas de
 * entrega de los proyectos y sin los presupuestos sin aceptar), todos los
 * clientes de las dos partes, y el asistente que pregunta qué paga cada
 * cliente de redes cuando cambia su plan, el precio del plan o se archiva.
 */

interface Valor {
  /**
   * Revisa las cuotas de esos clientes de redes (o de todos) y pregunta lo
   * que haya cambiado (el plan, su precio, si se archiva o vuelve…). Lo que no
   * cambia lo que paga se apunta sin preguntar. Se puede llamar justo después
   * de guardar: se mira con los datos ya guardados.
   */
  revisarCuotas(clienteIds?: Id[]): void;
  /** Cambiar el plan de un cliente y decidir lo que paga, con preguntas. */
  cambiarPlan(clienteId: Id): void;
}

const Contexto = createContext<Valor | null>(null);

type Abierto = { tipo: 'revisar'; cambios: CambioCuota[] } | { tipo: 'plan'; cliente: Cliente };

export function EstadoCobrosProvider({ children }: { children: ReactNode }) {
  const { datos, acciones } = useDatos();
  const [pedido, setPedido] = useState<{ ids: Id[] | null } | null>(null);
  const [abierto, setAbierto] = useState<Abierto | null>(null);

  // Va en un efecto para mirar los datos con lo que se acaba de guardar.
  useEffect(() => {
    if (!pedido) return;
    const ids = pedido.ids ? new Set(pedido.ids) : null;
    const cambios = cuotasPorRevisar(
      datos.clientes.filter((c) => !ids || ids.has(c.id)),
      datos.planes,
      datos.cobros,
    );
    // Cambió algo pero paga lo mismo (otro plan con el mismo precio, ya no se le cobraba…): no hace falta preguntar.
    const iguales = cambios.filter(pagaLoMismo);
    if (iguales.length) acciones.guardarCobros(iguales.map((c) => aplicarDecision(c, { tipo: 'mantener' })));
    const resto = cambios.filter((c) => !iguales.includes(c));
    setPedido(null);
    if (resto.length) setAbierto({ tipo: 'revisar', cambios: resto });
  }, [pedido, datos, acciones]);

  const revisarCuotas = useCallback((clienteIds?: Id[]) => setPedido({ ids: clienteIds ?? null }), []);
  const cambiarPlan = useCallback(
    (clienteId: Id) => {
      const cliente = datos.clientes.find((c) => c.id === clienteId);
      if (cliente) setAbierto({ tipo: 'plan', cliente });
    },
    [datos.clientes],
  );
  const valor = useMemo(() => ({ revisarCuotas, cambiarPlan }), [revisarCuotas, cambiarPlan]);

  return (
    <Contexto.Provider value={valor}>
      {children}
      {abierto?.tipo === 'revisar' && <AsistenteCuotas cambios={abierto.cambios} onCerrar={() => setAbierto(null)} />}
      {abierto?.tipo === 'plan' && <AsistenteCuotas cliente={abierto.cliente} onCerrar={() => setAbierto(null)} />}
    </Contexto.Provider>
  );
}

export function useRevisarCuotas() {
  const v = useContext(Contexto);
  if (!v) throw new Error('useRevisarCuotas debe usarse dentro de <EstadoCobrosProvider>');
  return v.revisarCuotas;
}

export function useCambiarPlan() {
  const v = useContext(Contexto);
  if (!v) throw new Error('useCambiarPlan debe usarse dentro de <EstadoCobrosProvider>');
  return v.cambiarPlan;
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
