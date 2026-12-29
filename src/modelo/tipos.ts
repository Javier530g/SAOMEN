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
  /**
   * Lo que cuesta al mes, en céntimos; null = sin precio. Cada cliente con el
   * plan paga su cuota (ver Cobro): si el precio cambia, se decide cliente
   * por cliente si se le cambia o se le mantiene.
   */
  precio: number | null;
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
  tarifasWeb: TarifasWeb;
  iva: AjustesIva;
  /** Precio de cada pieza de contenido extra, en céntimos y sin IVA (para rellenar lo nuevo). */
  preciosExtra: Record<TipoExtra, number | null>;
}

/** El IVA de los cobros. */
export interface AjustesIva {
  /** El que se pone a lo nuevo (en %): 21 en general. */
  porDefecto: number;
  /**
   * Criterio de caja: el IVA se paga a Hacienda cuando el cliente paga. Si
   * no (lo normal), cuando se factura: lo de cada mes cuenta en su trimestre.
   */
  criterioCaja: boolean;
}

/**
 * Precios de referencia de la parte web, en céntimos. Solo sirven para
 * rellenar el precio de lo nuevo (un proyecto o un pack); cambiarlos no
 * cambia lo que ya tiene precio.
 */
export interface TarifasWeb {
  /** Precio de una hora (packs de horas). */
  hora: number | null;
  /** Precio orientativo de cada tipo de proyecto. */
  proyecto: Record<TipoProyecto, number | null>;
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

// ---------- Web: clientes que contratan una web, una tienda online, una landing… ----------

export const TIPOS_PROYECTO = ['web', 'ecommerce', 'landing', 'otro'] as const;
export type TipoProyecto = (typeof TIPOS_PROYECTO)[number];

/**
 * Propuesta → en curso → en revisión (lo está mirando el cliente) →
 * entregado. «Pausado» va aparte: está parado a la espera de algo.
 */
export const ESTADOS_PROYECTO = ['propuesta', 'en-curso', 'revision', 'entregado', 'pausado'] as const;
export type EstadoProyecto = (typeof ESTADOS_PROYECTO)[number];

export const TIPOS_FECHA_WEB = ['entrega', 'revision', 'reunion', 'otro'] as const;
export type TipoFechaWeb = (typeof TIPOS_FECHA_WEB)[number];

/** Cliente de la parte web. Va aparte de los de redes; si también lo es, se enlaza. */
export interface ClienteWeb {
  id: Id;
  nombre: string;
  sector: string;
  color: string;
  responsable: Id | null;
  activo: boolean;
  notas: string;
  /** El mismo cliente en redes, si lo es. */
  clienteRedesId: Id | null;
  creadoEn: string;
}

export interface ProyectoWeb {
  id: Id;
  clienteId: Id;
  tipo: TipoProyecto;
  nombre: string;
  estado: EstadoProyecto;
  /** Horas que se calcularon al presupuestar, para compararlas con las que se van apuntando. */
  horasPrevistas: number | null;
  /** Dominio, diseño, web de pruebas… (uno por línea). */
  enlaces: string;
  responsable: Id | null;
  notas: string;
  creadoEn: string;
  actualizadoEn: string;
}

/** Entregas, revisiones y reuniones de la parte web (el calendario web). */
export interface FechaWeb {
  id: Id;
  clienteId: Id;
  proyectoId: Id | null;
  tipo: TipoFechaWeb;
  titulo: string;
  fecha: FechaISO;
  hora: Hora | null;
  hecho: boolean;
  responsable: Id | null;
  notas: string;
}

/** Pack de horas para retoques que contrata un cliente. */
export interface PackHoras {
  id: Id;
  clienteId: Id;
  nombre: string;
  horas: number;
  compradoEn: FechaISO;
  /** null = no caduca. */
  caducaEn: FechaISO | null;
  notas: string;
  creadoEn: string;
}

/** Tiempo dedicado a un cliente web: a un proyecto, a su pack de horas o a ninguno. */
export interface RegistroTiempo {
  id: Id;
  clienteId: Id;
  proyectoId: Id | null;
  /** Pack del que se descuenta (retoques). */
  packId: Id | null;
  fecha: FechaISO;
  minutos: number;
  descripcion: string;
  /** Quién lo hizo (Ajustes → Equipo). */
  persona: Id | null;
  creadoEn: string;
}

// ---------- Cobros: lo que pagan los clientes (de redes y de web) ----------

/** De qué parte es el cliente de un cobro. */
export type ParteCliente = 'redes' | 'web';

export const METODOS_PAGO = ['transferencia', 'bizum', 'tarjeta', 'efectivo', 'otro'] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];

/**
 * Dinero que ha llegado. Los importes van siempre en céntimos (enteros) para
 * que las sumas cuadren. Sin datos bancarios: solo cuánto, cuándo y cómo.
 */
export interface Pago {
  fecha: FechaISO;
  importe: number;
  metodo: MetodoPago | null;
}

/** Un pago previsto (o la cuota de un mes) y lo que ya se ha cobrado de él. */
export interface Plazo {
  id: Id;
  /** Cuándo toca cobrarlo. */
  fecha: FechaISO;
  /** Lo que paga el cliente (con el IVA, si lleva), en céntimos. */
  importe: number;
  /** El IVA que va dentro del importe, en % (0 = sin IVA). Lo de antes del IVA no lleva. */
  iva: number;
  /** Lo que ha llegado de este plazo (puede ser en varias veces). */
  pagos: Pago[];
  /** Ya se le ha enviado la factura. */
  facturado: boolean;
  /**
   * Proyectos: se cobra al entregar. La fecha es la de la entrega del
   * proyecto; mientras no tenga, cuenta `fecha`.
   */
  alEntregar: boolean;
}

/**
 * De dónde sale un cobro: la cuota del plan de redes de un cliente, el precio
 * de un proyecto web o de un pack de horas, o uno suelto añadido a mano.
 */
export const ORIGENES_COBRO = ['plan', 'proyecto', 'pack', 'manual'] as const;
export type OrigenCobro = (typeof ORIGENES_COBRO)[number];

/** Desde ese mes (incluido) la cuota es esa (con el IVA, si lleva); 0 = no se cobra. */
export interface TramoCuota {
  desde: Mes;
  cuota: number;
  /** El IVA que va dentro de la cuota, en % (0 = sin IVA). */
  iva: number;
}

/** Cómo estaba el cliente la última vez que se decidió su cuota: si cambia algo, se pregunta. */
export interface PlanVisto {
  planId: Id | null;
  precio: number | null;
  activo: boolean;
}

/**
 * Lo que un cliente nos tiene que pagar por algo.
 * - Puntual: uno o varios plazos con su fecha y su importe.
 * - Mensual: una cuota cada mes, con su historial de precios (`tramos`).
 *   Los meses no se guardan uno a uno: en `plazos` solo están los que tienen
 *   algo (un pago, la factura enviada); el resto se calcula.
 * Los que salen de un plan, un proyecto o un pack tienen un id fijo
 * (`plan-<cliente>`, `proyecto-<id>`, `pack-<id>`): así dos dispositivos que
 * lo creen a la vez crean el mismo.
 */
export interface Cobro {
  id: Id;
  parte: ParteCliente;
  clienteId: Id;
  origen: OrigenCobro;
  /** El proyecto o el pack del que sale (origen «proyecto» o «pack»). */
  refId: Id | null;
  /** Solo en los añadidos a mano: en los demás se usa el nombre del plan, proyecto o pack. */
  concepto: string;
  mensual: boolean;
  plazos: Plazo[];
  /** Mensual: precio de cada época, por fecha. */
  tramos: TramoCuota[];
  /** Mensual: día del mes en que se cobra (si el mes es más corto, el último). */
  dia: number;
  /** Cuotas de un plan: lo que se tuvo en cuenta la última vez. */
  planVisto: PlanVisto | null;
  notas: string;
  creadoEn: string;
  actualizadoEn: string;
}

/** Lo que se le puede hacer de más a un cliente de redes: las piezas de siempre u otra cosa. */
export const TIPOS_EXTRA = ['reel', 'carrusel', 'post', 'historia', 'otro'] as const;
export type TipoExtra = (typeof TIPOS_EXTRA)[number];

/**
 * Contenido extra: lo que se le hace a un cliente de redes de más (fuera de
 * su plan), apuntado para cobrárselo. Al cobrarlo se crea un cobro en Cobros
 * y el extra lo recuerda en `cobroId`; si ese cobro se borra, vuelve a estar
 * por cobrar.
 */
export interface Extra {
  id: Id;
  clienteId: Id;
  /** De qué mes es (cuándo se hizo). */
  mes: Mes;
  tipo: TipoExtra;
  descripcion: string;
  cantidad: number;
  /** Precio de cada una, en céntimos y sin IVA; null = aún sin precio. */
  precio: number | null;
  /** La pieza del calendario de la que sale, si sale de una. */
  piezaId: Id | null;
  /** El cobro de Cobros en el que se cobra. */
  cobroId: Id | null;
  /** Se ha hecho de más, pero no se cobra (un detalle con el cliente). */
  regalo: boolean;
  creadoEn: string;
  actualizadoEn: string;
}

/**
 * Dinero pasado a la cuenta del IVA. El IVA de cada pago que llega no es
 * vuestro: lo que falta por pasar es todo el IVA cobrado menos estos.
 */
export interface TraspasoIva {
  id: Id;
  fecha: FechaISO;
  /** En céntimos. */
  importe: number;
  creadoEn: string;
  actualizadoEn: string;
}

/**
 * Cómo se le cobra normalmente a un cliente de Cobros: con qué IVA y cómo
 * suele pagar. Solo sirve para rellenar lo nuevo (lo ya apuntado no cambia).
 * El id es la clave del cliente en Cobros («redes-…» o «web-…»).
 */
export interface CondicionesCobro {
  id: string;
  /** Su IVA de siempre: % y si sus precios llevan el IVA dentro; null = el de Ajustes. */
  iva: { pct: number; incluido: boolean } | null;
  /** Cómo suele pagar; null = no se sabe. */
  metodo: MetodoPago | null;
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
  clientesWeb: ClienteWeb[];
  proyectos: ProyectoWeb[];
  fechasWeb: FechaWeb[];
  packs: PackHoras[];
  tiempos: RegistroTiempo[];
  cobros: Cobro[];
  extras: Extra[];
  traspasosIva: TraspasoIva[];
  condicionesCobro: CondicionesCobro[];
  ajustes: Ajustes;
}

export const VERSION_ESQUEMA = 1;

export interface CopiaSeguridad {
  app: 'saomen';
  versionEsquema: number;
  exportadoEn: string;
  datos: DatosApp;
}
