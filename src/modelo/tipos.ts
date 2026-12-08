/**
 * Modelo de datos de la aplicación.
 *
 * Restricción: aquí NO se guardan datos personales ni sensibles
 * (teléfonos, emails, DNI, direcciones, datos bancarios). Solo información
 * de trabajo: nombre comercial, sector, color, plan y notas.
 */

export type Id = string;
/** Mes en formato "AAAA-MM", p. ej. "2026-12". */
export type Mes = string;
/** Fecha en formato "AAAA-MM-DD" (sin zona horaria). */
export type FechaISO = string;
/** Hora en formato "HH:MM". */
export type Hora = string;

export const TIPOS_PIEZA = ['reel', 'historia', 'carrusel', 'post'] as const;
export type TipoPieza = (typeof TIPOS_PIEZA)[number];

/**
 * Estado de producción. Es el mismo flujo que el doc mensual:
 * pendiente → grabado → editado → programado → subido. En carruseles y
 * publicaciones "grabado" se muestra como "Material listo". Las historias no
 * se programan, y las historias y reels que no se graban se saltan "grabado"
 * (ver estadosDe).
 * "Programado" no cuenta como subido: se marca subido cuando sale de verdad.
 */
export const ESTADOS_PIEZA = ['pendiente', 'grabado', 'editado', 'programado', 'subido'] as const;
export type EstadoPieza = (typeof ESTADOS_PIEZA)[number];

/**
 * Lo que incluye un plan. Cada publicación puede ser reel, carrusel o
 * publicación: se genera como reel y se cambia en la ficha.
 */
export interface CantidadesPlan {
  publicaciones: number;
  historias: number;
}

export type PeriodoPlan = 'semana' | 'mes';

export interface Plan {
  id: Id;
  nombre: string;
  descripcion: string;
  /** Si las cantidades son por semana o por mes. */
  periodo: PeriodoPlan;
  incluye: CantidadesPlan;
}

export interface Cliente {
  id: Id;
  nombreComercial: string;
  sector: string;
  /** Color en hexadecimal (#rrggbb) para el calendario. */
  color: string;
  planId: Id | null;
  /** Quién del equipo lleva el cliente: sus piezas nuevas se le asignan. */
  responsable: Id | null;
  activo: boolean;
  notas: string;
  creadoEn: string;
}

/**
 * Estado de la planificación mensual de un cliente (la casilla del doc). Ya no
 * se muestra ni se cambia en la app; se conserva para leer los meses guardados.
 */
export const ESTADOS_MES = ['borrador', 'enviado', 'aceptado'] as const;
export type EstadoMes = (typeof ESTADOS_MES)[number];

export interface MesCliente {
  /** `${clienteId}_${mes}` */
  id: Id;
  clienteId: Id;
  mes: Mes;
  estado: EstadoMes;
  notas: string;
}

/**
 * Una pieza de contenido. El modelo es plano a propósito: todos los campos
 * existen en todos los tipos y Ajustes decide cuáles se muestran. Así se
 * puede cambiar una historia a reel sin perder lo escrito.
 */
export interface Pieza {
  id: Id;
  clienteId: Id;
  mes: Mes;
  tipo: TipoPieza;
  titulo: string;
  /** Fecha prevista de subida; null = sin fecha asignada. */
  fecha: FechaISO | null;
  hora: Hora | null;
  estado: EstadoPieza;
  objetivo: string;
  /** Idea o descripción breve del contenido (columna "Contenido" del doc). */
  contenido: string;
  /** Guion completo para grabar (gancho, desarrollo, cierre…). */
  guion: string;
  /** Pie de foto / texto de la publicación. */
  copy: string;
  enlaceMaterial: string;
  musica: string;
  /** Historias: número de historias que incluye la pieza. */
  cantidad: number;
  /** Carrusel: número de slides. */
  numSlides: number;
  /** Historias: si hay que grabarla (sale en «Por grabar»). Normalmente no. */
  grabar: boolean;
  /**
   * Reels: no se graba porque ya está el contenido (va directo a «Por
   * editar»). Normalmente los reels sí se graban. Va aparte de `grabar`
   * porque en los reels guardados `grabar` es false y significaría lo contrario.
   */
  noSeGraba: boolean;
  /** Fecha real de subida (se rellena al marcar como subida). */
  subidoEn: FechaISO | null;
  /** Miembro del equipo que se encarga (Ajustes → Equipo). */
  responsable: Id | null;
  notas: string;
  orden: number;
  creadoEn: string;
  actualizadoEn: string;
}

export const TIPOS_EVENTO = ['grabacion', 'reunion', 'entrega', 'otro'] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];

/** Tareas de producción que no son publicaciones: sesiones de grabación, reuniones… */
export interface Evento {
  id: Id;
  clienteId: Id | null;
  tipo: TipoEvento;
  titulo: string;
  fecha: FechaISO;
  hora: Hora | null;
  hecho: boolean;
  /** Grabaciones: piezas que se marcaron como grabadas al terminarla (para dejarlo como estaba si se vuelve a pendiente). */
  grabadas: Id[];
  responsable: Id | null;
  notas: string;
}

/** Campos de la ficha que se pueden activar o desactivar por tipo. */
export const CAMPOS_OPCIONALES = [
  'objetivo',
  'contenido',
  'guion',
  'copy',
  'hora',
  'musica',
  'cantidad',
  'numSlides',
  'enlaceMaterial',
  'notas',
] as const;
export type CampoOpcional = (typeof CAMPOS_OPCIONALES)[number];

export interface FechaSenalada {
  id: Id;
  nombre: string;
  /** "MM-DD" */
  dia: string;
  /** null = se repite todos los años. */
  anio: number | null;
}

/** Persona del estudio. Solo un nombre o apodo: nada de datos personales. */
export interface MiembroEquipo {
  id: Id;
  nombre: string;
}

export interface Ajustes {
  camposActivos: Record<TipoPieza, CampoOpcional[]>;
  objetivos: string[];
  /** Mostrar festivos nacionales y fechas comerciales en el calendario. */
  mostrarFechasSenaladas: boolean;
  /** Fechas propias (festivos locales, aniversarios de clientes…). */
  fechasPropias: FechaSenalada[];
  equipo: MiembroEquipo[];
}

export const RELEVANCIAS = ['alta', 'media', 'baja'] as const;
export type Relevancia = (typeof RELEVANCIAS)[number];

/**
 * Nota del equipo (sección Notas) o respuesta a una nota, como en un chat.
 * Cada mensaje es un registro aparte: dos respuestas a la vez no se pisan.
 */
export interface Nota {
  id: Id;
  /** null en la nota; en una respuesta, la nota a la que responde. */
  notaId: Id | null;
  texto: string;
  /** Cuánto se destaca la nota (en las respuestas no cuenta). */
  relevancia: Relevancia;
  /** Ya no hace falta tenerla presente: pasa a «Resueltas». */
  resuelta: boolean;
  /** Nombre de quien la escribió (el de su cuenta de Google). */
  autor: string;
  /** Para saber cuáles son mías (id de la cuenta, no el email). */
  autorId: string;
  creadoEn: string;
  actualizadoEn: string;
}

export interface DatosApp {
  planes: Plan[];
  clientes: Cliente[];
  meses: MesCliente[];
  piezas: Pieza[];
  eventos: Evento[];
  notas: Nota[];
  ajustes: Ajustes;
}

export const VERSION_ESQUEMA = 1;

export interface CopiaSeguridad {
  app: 'saomen';
  versionEsquema: number;
  exportadoEn: string;
  datos: DatosApp;
}
