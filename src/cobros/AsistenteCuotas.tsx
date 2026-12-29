import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import type { Cliente, Cobro, Id, Mes, Plan } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Modal } from '../componentes/Modal';
import { Icono } from '../componentes/Icono';
import { useEsMovil } from '../componentes/useMedia';
import { resumenPlan } from '../componentes/comunes';
import { mesActual, nombreMes, nombreMesCapital, sumarMeses } from '../logica/fechas';
import {
  aplicarDecision,
  cambioDePlan,
  centimosDeTexto,
  claveCliente,
  conIva,
  cuotaDecidida,
  cuotaFinal,
  esMarcador,
  escritoDe,
  formatoEuros,
  ivaDentro,
  ivaFinal,
  masIva,
  mensualesPropios,
  SIN_IVA,
  totalEscrito,
  tramoEn,
  type CambioCuota,
  type DecisionCuota,
  type ModoIva,
} from '../logica/cobros';
import { Monograma } from '../web/visual';
import { useCondiciones } from './Condiciones';
import { ElegirIva, ElegirMes } from './PiezasCobro';
import { BotonGuiaIva } from './GuiaIva';
import {
  DibujoDosCobros,
  DibujoOtroPrecio,
  DibujoPrecioPlan,
  DibujoSigueIgual,
  DibujoSinCuota,
  DibujoUnoAUno,
  DibujoUsarCobro,
  EcuacionIva,
  LineaMeses,
} from './dibujosIva';

/**
 * Lo que paga cada mes un cliente de redes, decidido con preguntas, una cada
 * vez: al cambiarle el plan, al cambiar el precio de un plan, al darlo de
 * alta, al archivarlo o al volver. Para cada cliente: si un cobro mensual
 * suyo es ya la cuota, cuánto le cobramos y desde qué mes, con dibujos de
 * cómo quedará. Al final, todo junto antes de guardar. Lo ya cobrado no se
 * toca nunca, y cerrar no guarda nada.
 */

type Precio = 'mantener' | 'plan' | 'otro' | 'nada';

interface Borrador {
  /** El cobro mensual suyo que pasa a ser la cuota, «no» si es otra cosa, o null sin contestar. */
  adoptar: Id | 'no' | null;
  /** Lo elegido; null sin contestar. */
  precio: Precio | null;
  desde: Mes;
  /** «Otro precio», tal y como se escribe. */
  otro: string;
  /** El IVA del precio del plan o del otro precio. */
  iva: ModoIva;
  /** Se decide luego (no se guarda nada de él). */
  saltar: boolean;
}

interface Item {
  cambio: CambioCuota;
  /** Sus cobros mensuales hechos a mano que podrían ser ya la cuota (si no tiene una con algo). */
  propios: Cobro[];
}

type Camino = 'uno' | 'plan' | 'mantener';
type Paso = 'plan' | 'grupo' | 'desde' | `cliente-${number}` | 'resumen';

/**
 * Por qué se pregunta: qué ha cambiado desde la última vez. Los precios de
 * los planes van sin IVA. `planAntes`: el plan que tenía (al cambiarle el
 * plan, el de antes; si no, el de la última vez que se decidió).
 */
function motivo(c: CambioCuota, planAntes: Plan | undefined): string {
  const antes = c.cobro?.planVisto;
  if (!c.cliente.activo) return 'Está archivado';
  if (antes && !antes.activo) return 'Vuelve a estar activo';
  if (!c.plan) return planAntes ? `Deja el plan ${planAntes.nombre}` : 'No tiene plan';
  if (planAntes && planAntes.id !== c.plan.id) return `Pasa del plan ${planAntes.nombre} al ${c.plan.nombre}`;
  if (antes && antes.planId !== c.visto.planId) return `Pasa al plan ${c.plan.nombre}`;
  if (c.plan.precio === null) return `El plan ${c.plan.nombre} no tiene precio`;
  if (antes && antes.precio !== null && antes.precio !== c.plan.precio)
    return `El plan ${c.plan.nombre} pasa de ${formatoEuros(antes.precio)} a ${formatoEuros(c.plan.precio)} al mes (sin IVA)`;
  if (antes && antes.precio === null) return `El plan ${c.plan.nombre} ya tiene precio: ${formatoEuros(c.plan.precio)} al mes (sin IVA)`;
  return `Su plan, ${c.plan.nombre}, cuesta ${formatoEuros(c.plan.precio)} al mes (sin IVA)`;
}

/** Lo que paga ahora con lo que se contesta (si un cobro suyo pasa a ser la cuota, lo de ese cobro). */
function pagaAhora(it: Item, b: Borrador): { cuota: number; iva: number } {
  const adoptado = b.adoptar && b.adoptar !== 'no' ? it.propios.find((p) => p.id === b.adoptar) : undefined;
  if (adoptado) return { cuota: cuotaFinal(adoptado), iva: ivaFinal(adoptado) };
  return { cuota: it.cambio.actual, iva: it.cambio.ivaActual };
}

/** ¿Hay que preguntar si un cobro suyo es ya la cuota? Solo si no tiene una cuota de plan con algo. */
const preguntaAdoptar = (it: Item) => it.propios.length > 0 && (!it.cambio.cobro || esMarcador(it.cambio.cobro));

/** Lo decidido para un cliente (o null si se salta), o el error que falta arreglar. */
function decisionDe(it: Item, b: Borrador): DecisionCuota | null | string {
  const nombre = it.cambio.cliente.nombreComercial;
  if (b.saltar) return null;
  if (preguntaAdoptar(it) && b.adoptar === null) return `Contesta si ${nombre} ya paga la cuota con un cobro suyo.`;
  // Lo elegido tiene que seguir teniendo sentido (si cambió el plan o lo de su cobro).
  const pagaba = pagaAhora(it, b).cuota > 0;
  if (!b.precio || (b.precio === 'plan' && it.cambio.nueva <= 0) || (b.precio === 'nada' && !pagaba)) return `Elige cuánto le cobráis a ${nombre}.`;
  if (b.precio === 'mantener') return { tipo: 'mantener' };
  if (b.precio === 'nada') return { tipo: 'nada', desde: b.desde };
  if (b.precio === 'plan') return { tipo: 'cambiar', desde: b.desde, iva: b.iva.pct };
  const escrito = centimosDeTexto(b.otro);
  if (escrito === null || escrito <= 0) return `Escribe el precio de ${nombre}, por ejemplo 270.`;
  return { tipo: 'otro', desde: b.desde, cuota: totalEscrito(escrito, b.iva), iva: b.iva.pct };
}

/** Lo que quedará de un cliente: la cuota nueva y lo que sobra (la cuota vacía, si un cobro suyo pasa a serlo). */
function resultadoDe(it: Item, b: Borrador, d: DecisionCuota): { cobro: Cobro; sobra: Cobro | null; adoptado: Cobro | null } {
  const adoptado = b.adoptar && b.adoptar !== 'no' ? (it.propios.find((p) => p.id === b.adoptar) ?? null) : null;
  const cobro = aplicarDecision(it.cambio, d, adoptado);
  const sobra = adoptado && it.cambio.cobro && it.cambio.cobro.id !== adoptado.id ? it.cambio.cobro : null;
  return { cobro, sobra, adoptado };
}

/** «363 € al mes desde enero», «Sigue con 363 € al mes», «Deja de pagar desde enero»… */
function frase(it: Item, b: Borrador, d: DecisionCuota | null | string): string {
  if (d === null) return 'Lo decidís luego';
  if (typeof d === 'string') return 'Falta contestar';
  const ahora = pagaAhora(it, b).cuota;
  const mes = d.tipo === 'mantener' ? '' : nombreMes(d.desde, d.desde.slice(0, 4) !== mesActual().slice(0, 4));
  if (d.tipo === 'mantener') return ahora > 0 ? `Sigue con ${formatoEuros(ahora)} al mes` : 'No paga cuota';
  if (d.tipo === 'nada') return ahora > 0 ? `Deja de pagar desde ${mes}` : 'No paga cuota';
  return `${formatoEuros(cuotaDecidida(it.cambio, d, ahora))} al mes desde ${mes}`;
}

export function AsistenteCuotas({ cambios, cliente: clientePlan, onCerrar }: { cambios?: CambioCuota[]; cliente?: Cliente; onCerrar: () => void }) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const esMovil = useEsMovil();
  const cond = useCondiciones();
  const actual = mesActual();
  const modoPlan = !!clientePlan;
  const planesPorId = useMemo(() => new Map(datos.planes.map((p) => [p.id, p])), [datos.planes]);

  // Cambiar de plan: el plan que se elige (al empezar, el que tiene).
  const [planId, setPlanId] = useState<Id | null>(clientePlan?.planId ?? null);
  // Se miran los cobros de cuando se abrió: así lo que se guarda no cambia las preguntas.
  const [cobros] = useState(datos.cobros);
  const items: Item[] = useMemo(() => {
    const lista = clientePlan ? [cambioDePlan(clientePlan, planId ? planesPorId.get(planId) : undefined, cobros)] : (cambios ?? []);
    return lista.map((cambio) => ({ cambio, propios: mensualesPropios(cobros, cambio.cliente.id) }));
  }, [clientePlan, planId, planesPorId, cobros, cambios]);

  const borradorInicial = (it: Item): Borrador => {
    const nuevo = it.cambio.cliente.creadoEn.slice(0, 7) === actual && it.cambio.actual === 0 && it.propios.length === 0;
    const iva = cond.ivaDe(claveCliente('redes', it.cambio.cliente.id));
    return { adoptar: null, precio: null, desde: nuevo ? actual : sumarMeses(actual, 1), otro: '', iva, saltar: false };
  };
  const [borradores, setBorradores] = useState<Record<Id, Borrador>>({});
  const borrador = (it: Item): Borrador => borradores[it.cambio.cliente.id] ?? borradorInicial(it);
  const poner = (it: Item, cambios: Partial<Borrador>) =>
    setBorradores((x) => ({ ...x, [it.cambio.cliente.id]: { ...(x[it.cambio.cliente.id] ?? borradorInicial(it)), saltar: false, ...cambios } }));

  const [camino, setCamino] = useState<Camino | null>(null);
  const caminoReal: Camino = items.length < 2 || modoPlan ? 'uno' : (camino ?? 'uno');
  const pasos: Paso[] = useMemo(() => {
    const res: Paso[] = [];
    if (modoPlan) res.push('plan');
    if (!modoPlan && items.length >= 2) res.push('grupo');
    if (caminoReal === 'plan') {
      res.push('desde');
      items.forEach((it, i) => preguntaAdoptar(it) && res.push(`cliente-${i}`));
    } else if (caminoReal === 'uno') {
      items.forEach((_, i) => res.push(`cliente-${i}`));
    }
    res.push('resumen');
    return res;
  }, [modoPlan, items, caminoReal]);

  const [paso, setPaso] = useState<Paso>(() => (modoPlan ? 'plan' : (cambios?.length ?? 0) >= 2 ? 'grupo' : 'cliente-0'));
  const [sentido, setSentido] = useState<'adelante' | 'atras' | null>(null);
  const n = Math.max(0, pasos.indexOf(paso));
  const irA = (p: Paso) => {
    setSentido(pasos.indexOf(p) >= n ? 'adelante' : 'atras');
    setPaso(p);
  };
  const cuerpo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    cuerpo.current?.closest('.modal-cuerpo')?.scrollTo(0, 0);
  }, [paso]);

  const decisiones = items.map((it) => decisionDe(it, borrador(it)));
  const indice = paso.startsWith('cliente-') ? Number(paso.slice(8)) : -1;
  const itemPaso = indice >= 0 ? items[indice] : undefined;

  // Lo que falta contestar en este paso.
  let error: string | null = null;
  if (paso === 'grupo' && !camino) error = 'Elige cómo lo decidís.';
  if (itemPaso && typeof decisiones[indice] === 'string') error = decisiones[indice] as string;
  if (paso === 'resumen') error = (decisiones.find((d): d is string => typeof d === 'string') as string | undefined) ?? null;
  const nada = paso === 'resumen' && decisiones.every((d) => d === null) && !(modoPlan && planId !== clientePlan?.planId);

  function siguiente() {
    if (error) return;
    if (n < pasos.length - 1) irA(pasos[n + 1]);
  }

  function elegirCamino(c: Camino) {
    setCamino(c);
    if (c === 'plan' || c === 'mantener') {
      setBorradores((x) => {
        const res = { ...x };
        for (const it of items) res[it.cambio.cliente.id] = { ...(x[it.cambio.cliente.id] ?? borradorInicial(it)), precio: c, saltar: false };
        return res;
      });
    }
  }

  /** Desde el resumen, a un cliente: si se había decidido todo junto, se pasa a uno a uno (con lo elegido). */
  function revisarCliente(i: number) {
    if (caminoReal !== 'uno') setCamino('uno');
    setSentido('atras');
    setPaso(`cliente-${i}`);
  }

  function guardar() {
    if (error) return;
    const previos = new Map<Id, Cobro>();
    const nuevos: Cobro[] = [];
    const creados: Id[] = [];
    const sobran: Cobro[] = [];
    const existe = new Map(cobros.map((c) => [c.id, c]));
    items.forEach((it, i) => {
      const d = decisiones[i];
      if (d === null || typeof d === 'string') return;
      const b = borrador(it);
      // Sin plan con precio, sin cuota y sin cobrarle: no hay nada que recordar.
      if (d.tipo === 'mantener' && !it.cambio.cobro && !(b.adoptar && b.adoptar !== 'no') && it.cambio.nueva === 0) return;
      const r = resultadoDe(it, b, d);
      const antes = existe.get(r.cobro.id);
      if (antes) previos.set(antes.id, antes);
      else creados.push(r.cobro.id);
      nuevos.push(r.cobro);
      if (r.sobra) sobran.push(r.sobra);
    });
    const clienteAntes = clientePlan && planId !== clientePlan.planId ? clientePlan : null;
    if (clienteAntes) acciones.guardarCliente({ ...clienteAntes, planId });
    acciones.guardarCobros(nuevos);
    acciones.eliminarCobros(sobran.map((c) => c.id));
    const decididos = items.filter((_, i) => decisiones[i] !== null);
    const texto =
      decididos.length === 1
        ? `${decididos[0].cambio.cliente.nombreComercial}: ${clienteAntes ? `plan ${planId ? (planesPorId.get(planId)?.nombre ?? '') : 'ninguno'} · ` : ''}${frase(decididos[0], borrador(decididos[0]), decisiones[items.indexOf(decididos[0])]).toLowerCase()}`
        : clienteAntes
          ? `${clienteAntes.nombreComercial}: plan cambiado`
          : `Cuotas de ${decididos.length} clientes guardadas`;
    aviso(texto, 'ok', () => {
      if (clienteAntes) acciones.guardarCliente(clienteAntes);
      acciones.guardarCobros([...previos.values(), ...sobran]);
      acciones.eliminarCobros(creados);
    });
    onCerrar();
  }

  const titulo = modoPlan ? `Plan y cuota de ${clientePlan!.nombreComercial}` : items.length === 1 ? `Cuota de ${items[0].cambio.cliente.nombreComercial}` : 'Cuotas de redes';

  let contenido: ReactNode = null;
  let pregunta = '';
  if (paso === 'plan' && clientePlan) {
    pregunta = '¿Qué plan tiene?';
    contenido = (
      <PasoPlan
        planes={datos.planes}
        actual={clientePlan.planId}
        elegido={planId}
        onElegir={(id) => {
          setPlanId(id);
          // Con otro plan, lo de cuánto paga se vuelve a contestar.
          setBorradores({});
        }}
      />
    );
  } else if (paso === 'grupo') {
    pregunta = '¿Cómo lo decidís?';
    contenido = <PasoGrupo items={items} camino={camino} onElegir={elegirCamino} />;
  } else if (paso === 'desde') {
    pregunta = '¿Desde qué mes pagan el precio del plan?';
    const desde = borrador(items[0]).desde;
    contenido = (
      <div className="paso-crear-campos">
        <ElegirDesde
          valor={desde}
          onCambiar={(m) => setBorradores((x) => Object.fromEntries(items.map((it) => [it.cambio.cliente.id, { ...(x[it.cambio.cliente.id] ?? borradorInicial(it)), desde: m }])))}
        />
        <ListaResumen items={items} borrador={borrador} decisiones={decisiones} pendiente="Te preguntamos algo más después" />
      </div>
    );
  } else if (itemPaso) {
    const b = borrador(itemPaso);
    pregunta = preguntaAdoptar(itemPaso) ? '¿Ya le cobráis la cuota?' : '¿Cuánto le cobramos cada mes?';
    contenido = (
      <PasoCliente
        key={itemPaso.cambio.cliente.id}
        it={itemPaso}
        b={b}
        planAntes={(() => {
          const id = clientePlan ? clientePlan.planId : itemPaso.cambio.cobro?.planVisto?.planId;
          return id ? planesPorId.get(id) : undefined;
        })()}
        poner={(c) => poner(itemPaso, c)}
        decision={decisiones[indice]}
        posicion={caminoReal === 'uno' && items.length > 1 ? `${indice + 1} de ${items.length}` : null}
      />
    );
  } else if (paso === 'resumen') {
    pregunta = 'Así quedará';
    contenido = (
      <PasoResumen
        items={items}
        borrador={borrador}
        decisiones={decisiones}
        cambioPlan={modoPlan && planId !== clientePlan!.planId ? { antes: clientePlan!.planId ? planesPorId.get(clientePlan!.planId) : undefined, despues: planId ? planesPorId.get(planId) : undefined } : null}
        onCliente={revisarCliente}
      />
    );
  }

  return (
    <Modal
      abierto
      completa={esMovil}
      titulo={titulo}
      clase="crear-cobro asistente-cuotas"
      ancho={620}
      onCerrar={onCerrar}
      onAtras={n > 0 ? () => irA(pasos[n - 1]) : undefined}
      pie={
        <>
          {error && paso !== 'grupo' && <span className="pie-error pie-ayuda">{error}</span>}
          {itemPaso && !modoPlan && (
            <button
              className="boton"
              onClick={() => {
                poner(itemPaso, { saltar: true });
                if (n < pasos.length - 1) irA(pasos[n + 1]);
              }}
            >
              Luego
            </button>
          )}
          {paso === 'resumen' ? (
            <button className="boton boton-primario boton-grande" onClick={nada ? onCerrar : guardar} disabled={!!error}>
              <Icono nombre="check" tam={18} /> {nada ? 'Cerrar' : 'Guardar'}
            </button>
          ) : (
            <button className="boton boton-primario boton-grande" onClick={siguiente} disabled={!!error}>
              {pasos[n + 1] === 'resumen' ? 'Ver cómo queda' : 'Siguiente'} <Icono nombre="der" tam={18} />
            </button>
          )}
        </>
      }
    >
      <div ref={cuerpo} key={paso} className={`paso-crear ${sentido ? `entra-${sentido}` : ''}`}>
        {pasos.length > 1 && (
          <div className="progreso-crear" aria-label={`Paso ${n + 1} de ${pasos.length}`}>
            {pasos.map((p, i) => (
              <span key={p} className={i < n ? 'hecho' : i === n ? 'ahora' : ''} />
            ))}
          </div>
        )}
        <h2 className="pregunta-paso">{pregunta}</h2>
        {contenido}
      </div>
    </Modal>
  );
}

// ---------- Pasos ----------

/** Cuántas piezas trae un plan, en puntitos: cuadrados las publicaciones y redondos las historias. */
function DibujoPlan({ plan }: { plan: Plan }) {
  const { publicaciones, historias } = plan.incluye;
  const tope = (x: number) => Math.min(x, 10);
  return (
    <span className="dibujo-plan" aria-hidden="true">
      {Array.from({ length: tope(publicaciones) }, (_, i) => (
        <i key={`p${i}`} className="dp-pub" />
      ))}
      {Array.from({ length: tope(historias) }, (_, i) => (
        <i key={`h${i}`} className="dp-his" />
      ))}
    </span>
  );
}

function PasoPlan({ planes, actual, elegido, onElegir }: { planes: Plan[]; actual: Id | null; elegido: Id | null; onElegir: (id: Id | null) => void }) {
  return (
    <div className="opciones-planes" role="radiogroup" aria-label="Plan">
      {planes.map((p) => (
        <button key={p.id} type="button" role="radio" aria-checked={elegido === p.id} className={`opcion-plan ${elegido === p.id ? 'activo' : ''}`} onClick={() => onElegir(p.id)}>
          <span className="opcion-plan-arriba">
            <b>{p.nombre}</b>
            {p.id === actual && <span className="etiqueta-ahora">Ahora</span>}
          </span>
          <DibujoPlan plan={p} />
          <span className="tenue pequeno">{resumenPlan(p)}</span>
          <span className="opcion-plan-precio">{p.precio !== null ? <><b>{formatoEuros(p.precio)}</b> + IVA al mes</> : <span className="tenue">Aún sin precio</span>}</span>
        </button>
      ))}
      <button type="button" role="radio" aria-checked={elegido === null} className={`opcion-plan opcion-plan-ninguno ${elegido === null ? 'activo' : ''}`} onClick={() => onElegir(null)}>
        <span className="opcion-plan-arriba">
          <b>Sin plan</b>
          {actual === null && <span className="etiqueta-ahora">Ahora</span>}
        </span>
        <span className="tenue pequeno">No tiene piezas fijas cada mes.</span>
      </button>
    </div>
  );
}

function Opcion({ activo, Dibujo, titulo, texto, onClick }: { activo: boolean; Dibujo: () => ReactElement; titulo: string; texto: ReactNode; onClick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={activo} className={`opcion-grande ${activo ? 'activo' : ''}`} onClick={onClick}>
      <Dibujo />
      <b>{titulo}</b>
      <span>{texto}</span>
    </button>
  );
}

function PasoGrupo({ items, camino, onElegir }: { items: Item[]; camino: Camino | null; onElegir: (c: Camino) => void }) {
  const planes = new Set(items.map((it) => it.cambio.plan?.id ?? ''));
  const plan = planes.size === 1 ? items[0].cambio.plan : undefined;
  const antes = items[0].cambio.cobro?.planVisto?.precio;
  const todosConPlan = items.every((it) => it.cambio.nueva > 0);
  const todosPagan = items.every((it) => it.cambio.actual > 0);
  return (
    <div className="paso-crear-campos">
      <div className="grupo-cabecera">
        {plan && plan.precio !== null && (
          <p className="grupo-precio">
            Plan <b>{plan.nombre}</b>:{' '}
            {antes !== undefined && antes !== null && antes !== plan.precio ? (
              <span className="grupo-precio-cambio">
                <s>{formatoEuros(antes)}</s>
                <Icono nombre="der" tam={14} />
                <b>{formatoEuros(plan.precio)}</b>
              </span>
            ) : (
              <b>{formatoEuros(plan.precio)}</b>
            )}{' '}
            al mes, sin IVA
          </p>
        )}
        <p className="tenue">
          {items.length} clientes con algo que decidir. Lo ya cobrado no se toca.
        </p>
        <div className="grupo-clientes">
          {items.map((it) => (
            <span key={it.cambio.cliente.id} className="grupo-cliente">
              <Monograma cliente={{ nombre: it.cambio.cliente.nombreComercial, color: it.cambio.cliente.color }} tam={28} />
              <span>{it.cambio.cliente.nombreComercial}</span>
            </span>
          ))}
        </div>
      </div>
      <div className="opciones-grandes" role="radiogroup" aria-label="Cómo lo decidís">
        <Opcion activo={camino === 'uno'} Dibujo={DibujoUnoAUno} titulo="Uno a uno" texto="Para cada cliente: lo que paga ahora y qué hacemos. Lo más claro." onClick={() => onElegir('uno')} />
        {todosConPlan && (
          <Opcion
            activo={camino === 'plan'}
            Dibujo={() => <DibujoPrecioPlan empieza={!todosPagan} />}
            titulo="Todos al precio del plan"
            texto="Todos pasan a lo que dice su plan, desde el mes que elijáis."
            onClick={() => onElegir('plan')}
          />
        )}
        {todosPagan && (
          <Opcion
            activo={camino === 'mantener'}
            Dibujo={DibujoSigueIgual}
            titulo="Todos siguen igual"
            texto="Nadie cambia lo que paga: el precio nuevo, para los clientes nuevos."
            onClick={() => onElegir('mantener')}
          />
        )}
      </div>
    </div>
  );
}

/** «Este mes», «El que viene» u otro mes cualquiera. */
function ElegirDesde({ valor, onCambiar, deja = false }: { valor: Mes; onCambiar: (m: Mes) => void; deja?: boolean }) {
  const actual = mesActual();
  const siguiente = sumarMeses(actual, 1);
  const [otro, setOtro] = useState(valor !== actual && valor !== siguiente);
  const corto = (m: Mes) => nombreMes(m, false);
  return (
    <div className="elegir-desde">
      <div className="chips-filtro" role="radiogroup" aria-label={deja ? 'Desde qué mes deja de pagar' : 'Desde qué mes'}>
        <button type="button" role="radio" aria-checked={!otro && valor === actual} className={`chip-filtro ${!otro && valor === actual ? 'activo' : ''}`} onClick={() => (setOtro(false), onCambiar(actual))}>
          Este mes · {corto(actual)}
        </button>
        <button type="button" role="radio" aria-checked={!otro && valor === siguiente} className={`chip-filtro ${!otro && valor === siguiente ? 'activo' : ''}`} onClick={() => (setOtro(false), onCambiar(siguiente))}>
          El que viene · {corto(siguiente)}
        </button>
        <button type="button" role="radio" aria-checked={otro} className={`chip-filtro ${otro ? 'activo' : ''}`} onClick={() => setOtro(true)}>
          Otro mes
        </button>
      </div>
      {otro && <ElegirMes valor={valor} onCambiar={onCambiar} min={sumarMeses(actual, -12)} max={sumarMeses(actual, 24)} />}
    </div>
  );
}

function PasoCliente({
  it,
  b,
  planAntes,
  poner,
  decision,
  posicion,
}: {
  it: Item;
  b: Borrador;
  planAntes: Plan | undefined;
  poner: (c: Partial<Borrador>) => void;
  decision: DecisionCuota | null | string;
  posicion: string | null;
}) {
  const { cambio } = it;
  const cliente = cambio.cliente;
  const actual = mesActual();
  const adoptar = preguntaAdoptar(it);
  const listo = !adoptar || b.adoptar !== null;
  const ahora = pagaAhora(it, b);
  const pagaba = ahora.cuota > 0;
  const delPlan = conIva(cambio.nueva, b.iva.pct);
  const d = typeof decision === 'object' ? decision : null;
  const r = d && d.tipo !== 'mantener' ? resultadoDe(it, b, d) : null;
  const antes = r?.adoptado ?? cambio.cobro;
  const modoIvaPlan: ModoIva = b.iva.pct > 0 ? masIva(b.iva.pct) : SIN_IVA;
  const escrito = centimosDeTexto(b.otro);
  const inicio = antes?.tramos.length ? antes.tramos.reduce((a, x) => (x.desde < a ? x.desde : a), antes.tramos[0].desde) : null;

  return (
    <div className="paso-crear-campos">
      <div className="cliente-cuota-cabecera">
        <Monograma cliente={{ nombre: cliente.nombreComercial, color: cliente.color }} tam={44} />
        <div>
          <b>
            {cliente.nombreComercial}
            {posicion && <span className="tenue"> · {posicion}</span>}
          </b>
          <span className="tenue pequeno">{motivo(cambio, planAntes)}.</span>
        </div>
        <span className={`cliente-cuota-ahora ${pagaba ? '' : 'sin'}`}>
          <span className="tenue pequeno">Ahora</span>
          <b>{pagaba ? formatoEuros(ahora.cuota) : 'nada'}</b>
          <span className="tenue pequeno">{pagaba ? (ahora.iva > 0 ? 'al mes, con IVA' : 'al mes, sin IVA') : 'de cuota'}</span>
        </span>
      </div>

      {adoptar && (
        <section className="seccion-paso">
          <p className="tenue pequeno">
            {it.propios.length === 1 ? 'Tiene un cobro mensual hecho a mano.' : `Tiene ${it.propios.length} cobros mensuales hechos a mano.`} Si es su cuota, se usa ese
            (con todo lo cobrado) y no se le cobra dos veces.
          </p>
          <div className="opciones-grandes" role="radiogroup" aria-label="¿Es su cuota?">
            {it.propios.map((p) => (
              <Opcion
                key={p.id}
                activo={b.adoptar === p.id}
                Dibujo={DibujoUsarCobro}
                titulo={`Sí: «${p.concepto.trim() || 'Cobro mensual'}»`}
                texto={`${formatoEuros(cuotaFinal(p))} al mes. Pasa a ser su cuota del plan.`}
                onClick={() => poner({ adoptar: p.id, precio: b.adoptar === p.id || b.precio === 'plan' || b.precio === 'otro' ? b.precio : null })}
              />
            ))}
            <Opcion
              activo={b.adoptar === 'no'}
              Dibujo={DibujoDosCobros}
              titulo="No, es otra cosa"
              texto="Se le cobrarán los dos: ese cobro y la cuota del plan."
              onClick={() => poner({ adoptar: 'no', precio: b.adoptar === 'no' || b.precio === 'plan' || b.precio === 'otro' ? b.precio : null })}
            />
          </div>
        </section>
      )}

      {listo && (
        <section className="seccion-paso">
          {adoptar && <h3 className="pregunta-secundaria">¿Cuánto le cobramos cada mes?</h3>}
          <div className="opciones-grandes" role="radiogroup" aria-label={`Cuota de ${cliente.nombreComercial}`}>
            {pagaba && (
              <Opcion activo={b.precio === 'mantener'} Dibujo={DibujoSigueIgual} titulo="Sigue igual" texto={`${formatoEuros(ahora.cuota)} al mes, como ahora.`} onClick={() => poner({ precio: 'mantener' })} />
            )}
            {cambio.nueva > 0 && (
              <Opcion
                activo={b.precio === 'plan'}
                Dibujo={() => <DibujoPrecioPlan empieza={!pagaba} />}
                titulo={pagaba ? 'El precio del plan' : 'Cobrarle el plan'}
                texto={`${formatoEuros(delPlan)} al mes${b.iva.pct > 0 ? ' con IVA' : ''}.`}
                onClick={() => poner({ precio: 'plan' })}
              />
            )}
            <Opcion activo={b.precio === 'otro'} Dibujo={DibujoOtroPrecio} titulo="Otro precio" texto={pagaba ? 'Una subida pequeña, un precio especial…' : 'Un precio solo para este cliente.'} onClick={() => poner({ precio: 'otro' })} />
            {pagaba ? (
              <Opcion activo={b.precio === 'nada'} Dibujo={() => <DibujoSinCuota />} titulo="Dejar de cobrarle" texto="Desde un mes ya no paga cuota." onClick={() => poner({ precio: 'nada' })} />
            ) : (
              <Opcion activo={b.precio === 'mantener'} Dibujo={() => <DibujoSinCuota pagaba={false} />} titulo="No le cobramos cuota" texto="Por ahora no paga nada cada mes." onClick={() => poner({ precio: 'mantener' })} />
            )}
          </div>

          {b.precio === 'plan' && (
            <div className="detalle-precio">
              <div className="chips-filtro chips-iva" role="radiogroup" aria-label="IVA">
                {[
                  { texto: `+ IVA ${b.iva.pct || 21} %`, activo: b.iva.pct > 0, modo: masIva(b.iva.pct || 21) },
                  { texto: 'Sin IVA', activo: b.iva.pct <= 0, modo: SIN_IVA },
                ].map((o) => (
                  <button key={o.texto} type="button" role="radio" aria-checked={o.activo} className={`chip-filtro ${o.activo ? 'activo' : ''}`} onClick={() => poner({ iva: o.modo })}>
                    {o.texto}
                  </button>
                ))}
              </div>
              <EcuacionIva total={delPlan} pct={modoIvaPlan.pct} sufijo=" al mes" />
            </div>
          )}

          {b.precio === 'otro' && (
            <div className="detalle-precio">
              <div className="entrada-euros entrada-euros-enorme">
                <input
                  inputMode="decimal"
                  aria-label={`Precio al mes de ${cliente.nombreComercial}`}
                  value={b.otro}
                  onChange={(e) => poner({ otro: e.target.value })}
                  placeholder={pagaba ? String(Math.round(escritoDe(ahora.cuota, b.iva) / 100)) : '0'}
                />
                <span>€ al mes{b.iva.pct > 0 ? (b.iva.incluido ? ' con IVA' : ' + IVA') : ''}</span>
              </div>
              <ElegirIva valor={b.iva} onCambiar={(iva) => poner({ iva })} />
              {escrito !== null && escrito > 0 && <EcuacionIva total={totalEscrito(escrito, b.iva)} pct={b.iva.pct} sufijo=" al mes" />}
            </div>
          )}

          {b.precio === 'mantener' && pagaba && ahora.iva === 0 && (
            <p className="tenue pequeno">Sigue sin IVA, como hasta ahora. Si queréis ponérselo, elegid «Otro precio».</p>
          )}
        </section>
      )}

      {listo && (b.precio === 'plan' || b.precio === 'otro' || b.precio === 'nada') && (
        <section className="seccion-paso">
          <h3 className="pregunta-secundaria">{b.precio === 'nada' ? '¿Desde qué mes deja de pagar?' : pagaba ? '¿Desde qué mes paga lo nuevo?' : '¿Desde qué mes le cobramos?'}</h3>
          <ElegirDesde valor={b.desde} onCambiar={(desde) => poner({ desde })} deja={b.precio === 'nada'} />
          {r && <LineaMeses antes={antes} despues={r.cobro} desde={b.desde} />}
          <p className="tenue pequeno">
            {b.precio === 'nada'
              ? `${nombreMesCapital(sumarMeses(b.desde, -1), false)} es el último mes que paga.`
              : b.desde <= actual && !pagaba
                ? `${nombreMesCapital(b.desde, false)} ya ha empezado: su cuota sale ya por cobrar.`
                : b.desde <= actual
                  ? 'Los meses de antes no cambian. Lo ya cobrado se queda; si faltara algo, sale lo que falta.'
                  : 'Los meses de antes no cambian.'}
            {inicio && b.desde < inicio && b.precio !== 'nada' ? ` Ojo: empieza antes que ahora (${nombreMes(inicio)}), así que habrá más meses por cobrar.` : ''}
          </p>
        </section>
      )}

      {d && d.tipo === 'mantener' && r === null && b.adoptar && b.adoptar !== 'no' && (
        <p className="aviso-suave">
          <Icono nombre="enlace" tam={16} />
          <span>«{it.propios.find((p) => p.id === b.adoptar)?.concepto || 'Cobro mensual'}» pasa a ser su cuota del plan, con todo lo cobrado.</span>
        </p>
      )}
      <BotonGuiaIva clase="guia-iva-paso" />
    </div>
  );
}

/**
 * Cada cliente con lo que pagará. Bajo la cifra, lo vuestro: así no se
 * confunde una subida con el IVA (300 € sin IVA → 399,30 € son 330 € + IVA).
 * `pendiente`: qué decir de los que aún tienen algo que contestar (si no, «Falta contestar», en rojo).
 */
function ListaResumen({
  items,
  borrador,
  decisiones,
  onCliente,
  pendiente,
}: {
  items: Item[];
  borrador: (it: Item) => Borrador;
  decisiones: (DecisionCuota | null | string)[];
  onCliente?: (i: number) => void;
  pendiente?: string;
}) {
  return (
    <ul className="lista-resumen-cuotas">
      {items.map((it, i) => {
        const b = borrador(it);
        const d = decisiones[i];
        const paga = pagaAhora(it, b);
        const ahora = paga.cuota;
        const despues = typeof d === 'object' && d !== null ? cuotaDecidida(it.cambio, d, ahora) : null;
        const pct = typeof d === 'object' && d !== null ? (d.tipo === 'cambiar' || d.tipo === 'otro' ? d.iva : d.tipo === 'mantener' ? paga.iva : 0) : 0;
        const cambia = despues !== null && despues !== ahora;
        const dentro = (
          <>
            <Monograma cliente={{ nombre: it.cambio.cliente.nombreComercial, color: it.cambio.cliente.color }} tam={36} />
            <span className="resumen-cuota-texto">
              <b>{it.cambio.cliente.nombreComercial}</b>
              {typeof d === 'string' && pendiente ? (
                <span className="tenue">{pendiente}</span>
              ) : (
                <span className={typeof d === 'string' ? 'peligro-texto' : d === null ? 'tenue' : ''}>{frase(it, b, d)}</span>
              )}
              {b.adoptar && b.adoptar !== 'no' && <span className="tenue pequeno">Usa su cobro «{it.propios.find((p) => p.id === b.adoptar)?.concepto || 'mensual'}»</span>}
            </span>
            {despues !== null && (
              <span className={`resumen-cuota-cifras ${cambia ? 'cambia' : ''}`}>
                {cambia && ahora > 0 && <s>{formatoEuros(ahora)}</s>}
                <b>{despues > 0 ? formatoEuros(despues) : '—'}</b>
                {despues > 0 && <span className="resumen-cuota-base">{pct > 0 ? `${formatoEuros(despues - ivaDentro(despues, pct))} + IVA` : 'sin IVA'}</span>}
              </span>
            )}
            {onCliente && <Icono nombre="lapiz" tam={15} />}
          </>
        );
        return (
          <li key={it.cambio.cliente.id}>
            {onCliente ? (
              <button type="button" className="resumen-cuota" onClick={() => onCliente(i)}>
                {dentro}
              </button>
            ) : (
              <div className="resumen-cuota">{dentro}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function PasoResumen({
  items,
  borrador,
  decisiones,
  cambioPlan,
  onCliente,
}: {
  items: Item[];
  borrador: (it: Item) => Borrador;
  decisiones: (DecisionCuota | null | string)[];
  cambioPlan: { antes: Plan | undefined; despues: Plan | undefined } | null;
  onCliente: (i: number) => void;
}) {
  const solo = items.length === 1 ? items[0] : null;
  const d = solo ? decisiones[0] : null;
  const r = solo && d && typeof d === 'object' ? resultadoDe(solo, borrador(solo), d) : null;
  const mes = mesActual();
  const tramo = r ? (tramoEn(r.cobro, d && typeof d === 'object' && d.tipo !== 'mantener' ? d.desde : mes) ?? null) : null;
  return (
    <div className="paso-crear-campos">
      {cambioPlan && (
        <div className="resumen-plan">
          <span className="resumen-plan-caja">
            <span className="tenue pequeno">Antes</span>
            <b>{cambioPlan.antes?.nombre ?? 'Sin plan'}</b>
          </span>
          <Icono nombre="der" tam={18} />
          <span className="resumen-plan-caja nuevo">
            <span className="tenue pequeno">Ahora</span>
            <b>{cambioPlan.despues?.nombre ?? 'Sin plan'}</b>
          </span>
        </div>
      )}
      <ListaResumen items={items} borrador={borrador} decisiones={decisiones} onCliente={onCliente} />
      {solo && r && tramo && tramo.cuota > 0 && <EcuacionIva total={tramo.cuota} pct={tramo.iva} sufijo=" al mes" />}
      {solo && r && d && typeof d === 'object' && d.tipo !== 'mantener' && <LineaMeses antes={r.adoptado ?? solo.cambio.cobro} despues={r.cobro} desde={d.desde} />}
      <p className="tenue pequeno">Lo ya cobrado no se toca. Toca un cliente para cambiar lo suyo.</p>
    </div>
  );
}
