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
import { aISO, diasDelMes, hoyISO, partesFecha, partesMes, semanasDelMes } from './fechas';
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
    subidoEn: null,
    responsable: null,
    notas: '',
    orden: 0,
    creadoEn: t,
    actualizadoEn: t,
    ...datos,
  };
}

/** Si hay que grabarla: los reels siempre; las historias, solo si se marca. */
export const seGraba = (p: Pieza) => p.tipo === 'reel' || (p.tipo === 'historia' && p.grabar);

const HISTORIA_GRABADA: readonly EstadoPieza[] = ['pendiente', 'grabado', 'editado', 'subido'];
const HISTORIA: readonly EstadoPieza[] = ['pendiente', 'editado', 'subido'];

/**
 * Pasos de estado de una pieza. Las historias no se programan y, si no se
 * graban, se saltan «Grabado». Si la pieza está en un estado que no le toca
 * (p. ej. se cambió de tipo), se ofrecen todos para poder corregirlo.
 */
export function estadosDe(p: Pick<Pieza, 'tipo' | 'grabar' | 'estado'>): readonly EstadoPieza[] {
  const pasos = p.tipo === 'historia' ? (p.grabar ? HISTORIA_GRABADA : HISTORIA) : ESTADOS_PIEZA;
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

/**
 * Genera las piezas del mes según el plan.
 * - "completar": solo añade lo que falta; las piezas ya creadas ocupan el
 *   hueco más cercano de su grupo (un carrusel cuenta como publicación).
 * Las publicaciones nuevas se crean como reel.
 * - "reemplazar": borra las piezas del mes y crea todas de nuevo.
 */
export function generarMes(
  clienteId: Id,
  plan: Plan,
  mes: Mes,
  existentes: Pieza[],
  modo: ModoGenerar,
  /** Responsable de las piezas nuevas (el del cliente). */
  responsable: Id | null = null,
): { crear: Pieza[]; eliminar: Id[] } {
  const delMes = existentes.filter((p) => p.clienteId === clienteId && p.mes === mes);
  const eliminar = modo === 'reemplazar' ? delMes.map((p) => p.id) : [];
  const quedan = modo === 'reemplazar' ? [] : delMes;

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
 * Duplica la planificación de un mes en otro. Se mantiene el día del mes
 * (ajustado si el mes destino es más corto), el tipo y los textos; se
 * reinician estado, avisos, enlaces y fecha de subida.
 */
export function copiarMes(origen: Pieza[], mesDestino: Mes, clienteDestino?: Id): Pieza[] {
  const ultimo = diasDelMes(mesDestino);
  const [a, m] = partesMes(mesDestino);
  return origen.map((p) => {
    let fecha: FechaISO | null = null;
    if (p.fecha) fecha = aISO(a, m, Math.min(partesFecha(p.fecha)[2], ultimo));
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

export interface Progreso {
  total: number;
  grabadas: number;
  editadas: number;
  /** Programadas o ya subidas. */
  programadas: number;
  subidas: number;
  pctGrabadas: number;
  pctSubidas: number;
}

export function calcularProgreso(ps: Pieza[]): Progreso {
  const total = ps.length;
  const grabadas = ps.filter((p) => estadoAlMenos(p, 'grabado')).length;
  const editadas = ps.filter((p) => estadoAlMenos(p, 'editado')).length;
  const programadas = ps.filter((p) => estadoAlMenos(p, 'programado')).length;
  const subidas = ps.filter((p) => p.estado === 'subido').length;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  return { total, grabadas, editadas, programadas, subidas, pctGrabadas: pct(grabadas), pctSubidas: pct(subidas) };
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
