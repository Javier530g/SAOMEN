import type {
  EstadoPieza,
  FechaISO,
  Id,
  Mes,
  Pieza,
  Plan,
  TipoPieza,
} from '../modelo/tipos';
import { ESTADOS_PIEZA } from '../modelo/tipos';
import { ETIQUETA_TIPO } from '../modelo/catalogo';
import { aISO, diaSemana, diasDelMes, enesimoDiaSemana, fechaCorta, hoyISO, mesDeFecha, nombreMes, partesFecha, partesMes, semanasDelMes } from './fechas';
import { ahora, normalizar, nuevoId } from './util';

/** Crea una pieza vacía con valores por defecto. */
export function nuevaPieza(
  datos: Pick<Pieza, 'clienteId' | 'mes' | 'tipo'> & Partial<Pieza>,
): Pieza {
  const t = ahora();
  return {
    id: nuevoId(),
    titulo: '',
    fecha: null,
    hora: null,
    estado: 'pendiente',
    objetivo: '',
    contenido: '',
    guion: '',
    copy: '',
    enlaceMaterial: '',
    musica: '',
    cantidad: 1,
    numSlides: datos.tipo === 'carrusel' ? 5 : 0,
    grabar: false,
    noSeGraba: false,
    subidoEn: null,
    responsable: null,
    notas: '',
    orden: 0,
    creadoEn: t,
    actualizadoEn: t,
    ...datos,
  };
}

/**
 * Si hay que grabarla: los reels sí, salvo que se marque que no (ya está el
 * contenido); las historias, solo si se marca.
 */
export const seGraba = (p: Pick<Pieza, 'tipo' | 'grabar' | 'noSeGraba'>) =>
  (p.tipo === 'reel' && !p.noSeGraba) || (p.tipo === 'historia' && p.grabar);

/**
 * Lo que cambia al decir si se graba o no (el campo depende del tipo). Si deja
 * de grabarse estando «Grabado», vuelve a pendiente: ese paso desaparece.
 */
export function cambiosGrabar(p: Pick<Pieza, 'tipo' | 'estado'>, siSeGraba: boolean): Partial<Pieza> {
  const campo: Partial<Pieza> = p.tipo === 'reel' ? { noSeGraba: !siSeGraba } : { grabar: siSeGraba };
  return !siSeGraba && p.estado === 'grabado' ? { ...campo, estado: 'pendiente' } : campo;
}

const HISTORIA_GRABADA: readonly EstadoPieza[] = ['pendiente', 'grabado', 'editado', 'subido'];
const HISTORIA: readonly EstadoPieza[] = ['pendiente', 'editado', 'subido'];
const REEL_SIN_GRABAR: readonly EstadoPieza[] = ['pendiente', 'editado', 'programado', 'subido'];

/**
 * Pasos de estado de una pieza. Las historias no se programan; las historias y
 * los reels que no se graban se saltan «Grabado». Si la pieza está en un
 * estado que no le toca (p. ej. se cambió de tipo), se ofrecen todos para
 * poder corregirlo.
 */
export function estadosDe(p: Pick<Pieza, 'tipo' | 'grabar' | 'noSeGraba' | 'estado'>): readonly EstadoPieza[] {
  const pasos =
    p.tipo === 'historia'
      ? p.grabar
        ? HISTORIA_GRABADA
        : HISTORIA
      : p.tipo === 'reel' && p.noSeGraba
        ? REEL_SIN_GRABAR
        : ESTADOS_PIEZA;
  return pasos.includes(p.estado) ? pasos : ESTADOS_PIEZA;
}

/** Título para mostrar: si no tiene, el tipo. */
export function tituloVisible(p: Pieza): string {
  return p.titulo.trim() || `${ETIQUETA_TIPO[p.tipo]} sin título`;
}

/** Reparte n elementos de forma uniforme sobre una lista de días. */
export function repartir(dias: FechaISO[], n: number): FechaISO[] {
  if (n <= 0 || dias.length === 0) return [];
  return Array.from({ length: n }, (_, i) => dias[Math.floor(((i + 0.5) * dias.length) / n)]);
}

/** Publicaciones del feed (reel, carrusel o publicación) o historias. */
export type GrupoPieza = 'publicacion' | 'historia';
export const grupoDe = (t: TipoPieza): GrupoPieza => (t === 'historia' ? 'historia' : 'publicacion');
const GRUPOS: { grupo: GrupoPieza; clave: keyof Plan['incluye']; tipoNuevo: TipoPieza }[] = [
  { grupo: 'publicacion', clave: 'publicaciones', tipoNuevo: 'reel' },
  { grupo: 'historia', clave: 'historias', tipoNuevo: 'historia' },
];

/** Huecos (grupo + fecha) que el plan prevé para un mes, ordenados por fecha. */
export function huecosDelPlan(plan: Plan, mes: Mes): { grupo: GrupoPieza; fecha: FechaISO }[] {
  const huecos: { grupo: GrupoPieza; fecha: FechaISO }[] = [];
  const [a, m] = partesMes(mes);
  const bloques =
    plan.periodo === 'semana'
      ? semanasDelMes(mes)
      : [Array.from({ length: diasDelMes(mes) }, (_, i) => aISO(a, m, i + 1))];
  for (const dias of bloques) {
    for (const { grupo, clave } of GRUPOS) {
      for (const fecha of repartir(dias, plan.incluye[clave])) huecos.push({ grupo, fecha });
    }
  }
  return huecos.sort((x, y) => x.fecha.localeCompare(y.fecha));
}

/** Cuántas publicaciones e historias incluye el plan en un mes concreto. */
export function cantidadesDelMes(plan: Plan, mes: Mes): Plan['incluye'] {
  const huecos = huecosDelPlan(plan, mes);
  const publicaciones = huecos.filter((h) => h.grupo === 'publicacion').length;
  return { publicaciones, historias: huecos.length - publicaciones };
}

const distanciaDias = (a: FechaISO, b: FechaISO) => {
  const [a1, m1, d1] = partesFecha(a);
  const [a2, m2, d2] = partesFecha(b);
  return Math.abs(Date.UTC(a1, m1 - 1, d1) - Date.UTC(a2, m2 - 1, d2)) / 86400000;
};

export type ModoGenerar = 'completar' | 'reemplazar';

/** Desde qué día generar: en el mes en curso, desde hoy (lo de días pasados ya no se va a subir); en otro mes, todo. */
export function inicioGenerar(mes: Mes, hoy: FechaISO = hoyISO()): FechaISO | null {
  return mes === mesDeFecha(hoy) ? hoy : null;
}

/**
 * Genera las piezas del mes según el plan.
 * - "completar": solo añade lo que falta; las piezas ya creadas ocupan el
 *   hueco más cercano de su grupo (un carrusel cuenta como publicación).
 * Las publicaciones nuevas se crean como reel.
 * - "reemplazar": borra las piezas del mes y crea todas de nuevo.
 * Con `desde` (ver inicioGenerar) no se crea nada antes de ese día y, al
 * reemplazar, se mantiene lo de los días anteriores.
 */
export function generarMes(
  clienteId: Id,
  plan: Plan,
  mes: Mes,
  existentes: Pieza[],
  modo: ModoGenerar,
  /** Responsable de las piezas nuevas (el del cliente). */
  responsable: Id | null = null,
  desde: FechaISO | null = null,
): { crear: Pieza[]; eliminar: Id[] } {
  const delMes = existentes.filter((p) => p.clienteId === clienteId && p.mes === mes);
  const pasada = (p: Pieza) => !!desde && !!p.fecha && p.fecha < desde;
  const eliminar = modo === 'reemplazar' ? delMes.filter((p) => !pasada(p)).map((p) => p.id) : [];
  const quedan = modo === 'reemplazar' ? delMes.filter(pasada) : delMes;

  const crear: Pieza[] = [];
  const huecos = huecosDelPlan(plan, mes);
  for (const { grupo, tipoNuevo: tipo } of GRUPOS) {
    let libres = huecos.filter((h) => h.grupo === grupo).map((h) => h.fecha);
    const mismas = quedan.filter((p) => grupoDe(p.tipo) === grupo);
    for (const p of mismas.filter((p) => p.fecha)) {
      if (libres.length === 0) break;
      let mejor = 0;
      libres.forEach((f, i) => {
        if (distanciaDias(f, p.fecha!) < distanciaDias(libres[mejor], p.fecha!)) mejor = i;
      });
      libres = libres.filter((_, i) => i !== mejor);
    }
    const sinFecha = mismas.filter((p) => !p.fecha).length;
    libres = libres.slice(0, Math.max(0, libres.length - sinFecha));
    // Los huecos de días ya pasados se quedan sin crear.
    if (desde) libres = libres.filter((f) => f >= desde);
    for (const fecha of libres) {
      crear.push(nuevaPieza({ clienteId, mes, tipo, fecha, responsable }));
    }
  }
  crear.sort((a, b) => (a.fecha ?? '').localeCompare(b.fecha ?? ''));
  const base = quedan.reduce((max, p) => Math.max(max, p.orden), 0);
  crear.forEach((p, i) => (p.orden = base + i + 1));
  return { crear, eliminar };
}

/**
 * El mismo día de la semana en la misma semana de otro mes: el 2.º martes
 * pasa al 2.º martes. Si el mes de destino no tiene 5.º martes, va al 4.º.
 */
export function mismoDiaSemana(fecha: FechaISO, mesDestino: Mes): FechaISO {
  const [a, m] = partesMes(mesDestino);
  const dia = diaSemana(fecha);
  const n = Math.ceil(partesFecha(fecha)[2] / 7);
  const f = enesimoDiaSemana(a, m, dia, n);
  return mesDeFecha(f) === mesDestino ? f : enesimoDiaSemana(a, m, dia, n - 1);
}

/**
 * Duplica la planificación de un mes en otro. Cada pieza cae en el mismo día
 * de la semana y la misma semana (ver mismoDiaSemana); se mantienen el tipo y
 * los textos y se reinician estado, avisos, enlaces y fecha de subida.
 */
export function copiarMes(origen: Pieza[], mesDestino: Mes, clienteDestino?: Id): Pieza[] {
  return origen.map((p) => {
    const fecha = p.fecha ? mismoDiaSemana(p.fecha, mesDestino) : null;
    return nuevaPieza({
      clienteId: clienteDestino ?? p.clienteId,
      mes: mesDestino,
      tipo: p.tipo,
      titulo: p.titulo,
      fecha,
      hora: p.hora,
      objetivo: p.objetivo,
      contenido: p.contenido,
      guion: p.guion,
      copy: p.copy,
      musica: p.musica,
      cantidad: p.cantidad,
      numSlides: p.numSlides,
      grabar: p.grabar,
      noSeGraba: p.noSeGraba,
      notas: p.notas,
      responsable: p.responsable,
      orden: p.orden,
    });
  });
}

/** Ordena por fecha (sin fecha al final), luego hora y orden. */
export function ordenarPiezas(ps: Pieza[]): Pieza[] {
  return ps.slice().sort((a, b) => {
    if (a.fecha !== b.fecha) {
      if (!a.fecha) return 1;
      if (!b.fecha) return -1;
      return a.fecha.localeCompare(b.fecha);
    }
    return (a.hora ?? '99').localeCompare(b.hora ?? '99') || a.orden - b.orden;
  });
}

// ---------- Progreso ----------

const NIVEL: Record<EstadoPieza, number> = { pendiente: 0, grabado: 1, editado: 2, programado: 3, subido: 4 };

export function estadoAlMenos(p: Pieza, e: EstadoPieza): boolean {
  return NIVEL[p.estado] >= NIVEL[e];
}

/**
 * Cuánto lleva hecho una pieza, de 0 a 1, según los pasos que le tocan: un
 * reel editado va por la mitad (grabar, editar, programar, subir), una
 * historia que no se graba también (editar, subir) y un carrusel diseñado,
 * por un tercio (diseñar, programar, subir).
 */
export function avance(p: Pieza): number {
  const pasos = estadosDe(p).filter((e) => e !== 'grabado' || seGraba(p) || p.estado === 'grabado');
  return pasos.indexOf(p.estado) / (pasos.length - 1);
}

export interface Progreso {
  total: number;
  grabadas: number;
  editadas: number;
  /** Programadas o ya subidas. */
  programadas: number;
  subidas: number;
  /** Avance de todo el mes: cada pieza cuenta según los pasos que lleva (ver avance). */
  pctHecho: number;
  pctSubidas: number;
}

export function calcularProgreso(ps: Pieza[]): Progreso {
  const total = ps.length;
  const grabadas = ps.filter((p) => estadoAlMenos(p, 'grabado')).length;
  const editadas = ps.filter((p) => estadoAlMenos(p, 'editado')).length;
  const programadas = ps.filter((p) => estadoAlMenos(p, 'programado')).length;
  const subidas = ps.filter((p) => p.estado === 'subido').length;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  const hecho = ps.reduce((s, p) => s + avance(p), 0);
  return { total, grabadas, editadas, programadas, subidas, pctHecho: pct(hecho), pctSubidas: pct(subidas) };
}

/** Pieza con fecha pasada que todavía no se ha subido ni programado. */
export function estaRetrasada(p: Pieza, hoy = hoyISO()): boolean {
  return p.estado !== 'subido' && p.estado !== 'programado' && p.fecha !== null && p.fecha < hoy;
}

/**
 * Cambia el estado y mantiene coherente la fecha de subida real: se rellena
 * al marcar subido y se borra si se vuelve atrás.
 */
export function conEstado(p: Pieza, estado: EstadoPieza, hoy = hoyISO()): Pieza {
  return {
    ...p,
    estado,
    subidoEn: estado === 'subido' ? (p.subidoEn ?? hoy) : null,
  };
}

// ---------- Filtros ----------

export interface Filtros {
  clientes: Id[];
  tipos: TipoPieza[];
  estados: EstadoPieza[];
  texto: string;
}

export const FILTROS_VACIOS: Filtros = {
  clientes: [],
  tipos: [],
  estados: [],
  texto: '',
};

export function hayFiltros(f: Filtros): boolean {
  return f.clientes.length + f.tipos.length + f.estados.length > 0 || f.texto.trim() !== '';
}

export function filtrarPiezas(ps: Pieza[], f: Filtros, nombreCliente: (id: Id) => string = () => ''): Pieza[] {
  const q = normalizar(f.texto.trim());
  return ps.filter((p) => {
    if (f.clientes.length && !f.clientes.includes(p.clienteId)) return false;
    if (f.tipos.length && !f.tipos.includes(p.tipo)) return false;
    if (f.estados.length && !f.estados.includes(p.estado)) return false;
    if (q) {
      const texto = normalizar(
        [p.titulo, p.contenido, p.guion, p.copy, p.objetivo, p.musica, p.notas, nombreCliente(p.clienteId)].join(' '),
      );
      if (!texto.includes(q)) return false;
    }
    return true;
  });
}

/** Cambia la fecha manteniendo el mes coherente (si se mueve a otro mes, la pieza pasa a ese mes). */
export function conFecha(p: Pieza, fecha: FechaISO | null): Pieza {
  return { ...p, fecha, mes: fecha ? fecha.slice(0, 7) : p.mes };
}

/**
 * «Movida al sáb 2 ene» y, si cambia de mes, a cuál ha ido: la pieza pasa al
 * mes de su nueva fecha y deja de verse en el que se estaba mirando.
 */
export function textoMovida(mesAntes: Mes, fecha: FechaISO): string {
  const texto = `Movida al ${fechaCorta(fecha).toLowerCase()}`;
  const mes = mesDeFecha(fecha);
  return mes === mesAntes ? texto : `${texto}: ahora está en ${nombreMes(mes, mes.slice(0, 4) !== mesAntes.slice(0, 4))}`;
}
