import type {
  Ajustes,
  CampoOpcional,
  Cliente,
  ClienteWeb,
  Cobro,
  CopiaSeguridad,
  DatosApp,
  EstadoMes,
  EstadoPieza,
  EstadoProyecto,
  Evento,
  Extra,
  FechaSenalada,
  FechaWeb,
  MiembroEquipo,
  MesCliente,
  MetodoPago,
  Nota,
  PackHoras,
  Pago,
  Pieza,
  OrigenCobro,
  Plan,
  Plazo,
  ProyectoWeb,
  RegistroTiempo,
  Relevancia,
  TarifasWeb,
  TramoCuota,
  TipoEvento,
  TipoExtra,
  TraspasoIva,
  CondicionesCobro,
  TipoFechaWeb,
  TipoPieza,
  TipoProyecto,
} from '../modelo/tipos';
import {
  CAMPOS_OPCIONALES,
  ESTADOS_MES,
  ESTADOS_PIEZA,
  ESTADOS_PROYECTO,
  METODOS_PAGO,
  ORIGENES_COBRO,
  RELEVANCIAS,
  TIPOS_EVENTO,
  TIPOS_EXTRA,
  TIPOS_FECHA_WEB,
  TIPOS_PIEZA,
  TIPOS_PROYECTO,
  VERSION_ESQUEMA,
} from '../modelo/tipos';
import { AJUSTES_INICIALES } from './semilla';
import { ahora, nuevoId } from '../logica/util';
import { hoyISO } from '../logica/fechas';

/**
 * Normaliza datos leídos del almacenamiento o de una copia de seguridad:
 * rellena los campos que falten y descarta valores con tipo incorrecto.
 * Cuando cambie el modelo, las migraciones entre versiones irán aquí.
 */

type Obj = Record<string, unknown>;
const esObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const txt = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const bool = (v: unknown, d = false) => (typeof v === 'boolean' ? v : d);
const fechaONull = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
// Algunos móviles mandan la hora con segundos («10:30:00»): se guarda sin ellos.
const horaONull = (v: unknown) => (typeof v === 'string' && /^\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(v) ? v.slice(0, 5) : null);
const mes = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}$/.test(v) ? v : null);
function enumerado<T extends string>(v: unknown, opciones: readonly T[], d: T): T {
  return opciones.includes(v as T) ? (v as T) : d;
}
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const cantidad = (v: unknown) => Math.max(0, Math.round(num(v)));
/** Importe en céntimos: entero y no negativo. */
const centimos = (v: unknown) => Math.max(0, Math.round(num(v)));
/** Precio en céntimos o null (sin precio). */
const precio = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

function plan(v: unknown): Plan | null {
  if (!esObj(v)) return null;
  const inc = esObj(v.incluye) ? v.incluye : {};
  return {
    id: txt(v.id) || nuevoId(),
    nombre: txt(v.nombre, 'Plan sin nombre'),
    // Texto de los planes de serie antiguos («1 contenido y 2 historias…»).
    descripcion: txt(v.descripcion).replace(/^(\d) contenidos? y/, (_, n) => `${n} ${n === '1' ? 'publicación' : 'publicaciones'} y`),
    periodo: v.periodo === 'mes' ? 'mes' : 'semana',
    incluye: {
      // Antes se contaban reels, carruseles y publicaciones por separado.
      publicaciones: cantidad(inc.publicaciones ?? cantidad(inc.reel) + cantidad(inc.carrusel) + cantidad(inc.post)),
      historias: cantidad(inc.historias ?? inc.historia),
    },
    precio: precio(v.precio),
  };
}

function cliente(v: unknown): Cliente | null {
  if (!esObj(v)) return null;
  return {
    id: txt(v.id) || nuevoId(),
    nombreComercial: txt(v.nombreComercial, 'Cliente sin nombre'),
    sector: txt(v.sector),
    color: /^#[0-9a-f]{6}$/i.test(txt(v.color)) ? txt(v.color) : '#9c4dcc',
    planId: txt(v.planId) || null,
    responsable: txt(v.responsable) || null,
    activo: bool(v.activo, true),
    notas: txt(v.notas),
    creadoEn: txt(v.creadoEn) || ahora(),
  };
}

function mesCliente(v: unknown): MesCliente | null {
  if (!esObj(v)) return null;
  const m = mes(v.mes);
  const c = txt(v.clienteId);
  if (!m || !c) return null;
  return {
    id: `${c}_${m}`,
    clienteId: c,
    mes: m,
    estado: enumerado<EstadoMes>(v.estado, ESTADOS_MES, 'borrador'),
    notas: txt(v.notas),
  };
}

function pieza(v: unknown): Pieza | null {
  if (!esObj(v)) return null;
  const fecha = fechaONull(v.fecha);
  const m = mes(v.mes) ?? (fecha ? fecha.slice(0, 7) : null);
  const c = txt(v.clienteId);
  if (!m || !c) return null;
  const t = ahora();
  return {
    id: txt(v.id) || nuevoId(),
    clienteId: c,
    mes: m,
    tipo: enumerado<TipoPieza>(v.tipo, TIPOS_PIEZA, 'reel'),
    titulo: txt(v.titulo),
    fecha,
    hora: horaONull(v.hora),
    estado: enumerado<EstadoPieza>(v.estado, ESTADOS_PIEZA, 'pendiente'),
    objetivo: txt(v.objetivo),
    contenido: txt(v.contenido),
    guion: txt(v.guion),
    copy: txt(v.copy),
    enlaceMaterial: txt(v.enlaceMaterial),
    musica: txt(v.musica),
    cantidad: Math.max(1, num(v.cantidad, 1)),
    numSlides: Math.max(0, num(v.numSlides, 0)),
    grabar: bool(v.grabar),
    noSeGraba: bool(v.noSeGraba),
    subidoEn: fechaONull(v.subidoEn),
    responsable: txt(v.responsable) || null,
    notas: txt(v.notas),
    orden: num(v.orden),
    creadoEn: txt(v.creadoEn) || t,
    actualizadoEn: txt(v.actualizadoEn) || t,
  };
}

function evento(v: unknown): Evento | null {
  if (!esObj(v)) return null;
  const fecha = fechaONull(v.fecha);
  if (!fecha) return null;
  return {
    id: txt(v.id) || nuevoId(),
    clienteId: txt(v.clienteId) || null,
    tipo: enumerado<TipoEvento>(v.tipo, TIPOS_EVENTO, 'grabacion'),
    titulo: txt(v.titulo, 'Sin título'),
    fecha,
    hora: horaONull(v.hora),
    hecho: bool(v.hecho),
    grabadas: lista(v.grabadas).filter((x): x is string => typeof x === 'string'),
    responsable: txt(v.responsable) || null,
    notas: txt(v.notas),
  };
}

function nota(v: unknown): Nota | null {
  if (!esObj(v)) return null;
  const texto = txt(v.texto);
  if (!texto.trim()) return null;
  const t = ahora();
  return {
    id: txt(v.id) || nuevoId(),
    notaId: txt(v.notaId) || null,
    texto,
    relevancia: enumerado<Relevancia>(v.relevancia, RELEVANCIAS, 'media'),
    resuelta: bool(v.resuelta),
    autor: txt(v.autor),
    autorId: txt(v.autorId),
    creadoEn: txt(v.creadoEn) || t,
    actualizadoEn: txt(v.actualizadoEn) || t,
  };
}

// ---------- Web ----------

const color = (v: unknown) => (/^#[0-9a-f]{6}$/i.test(txt(v)) ? txt(v) : '#039be5');
/** Horas con hasta dos decimales (un pack de 2,5 h); null si no hay. */
const horas = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null);

function clienteWeb(v: unknown): ClienteWeb | null {
  if (!esObj(v)) return null;
  return {
    id: txt(v.id) || nuevoId(),
    nombre: txt(v.nombre, 'Cliente sin nombre'),
    sector: txt(v.sector),
    color: color(v.color),
    responsable: txt(v.responsable) || null,
    activo: bool(v.activo, true),
    notas: txt(v.notas),
    clienteRedesId: txt(v.clienteRedesId) || null,
    creadoEn: txt(v.creadoEn) || ahora(),
  };
}

function proyecto(v: unknown): ProyectoWeb | null {
  if (!esObj(v)) return null;
  const c = txt(v.clienteId);
  if (!c) return null;
  const t = ahora();
  return {
    id: txt(v.id) || nuevoId(),
    clienteId: c,
    tipo: enumerado<TipoProyecto>(v.tipo, TIPOS_PROYECTO, 'web'),
    nombre: txt(v.nombre, 'Proyecto sin nombre'),
    estado: enumerado<EstadoProyecto>(v.estado, ESTADOS_PROYECTO, 'en-curso'),
    horasPrevistas: horas(v.horasPrevistas),
    enlaces: txt(v.enlaces),
    responsable: txt(v.responsable) || null,
    notas: txt(v.notas),
    creadoEn: txt(v.creadoEn) || t,
    actualizadoEn: txt(v.actualizadoEn) || t,
  };
}

function fechaWeb(v: unknown): FechaWeb | null {
  if (!esObj(v)) return null;
  const fecha = fechaONull(v.fecha);
  const c = txt(v.clienteId);
  if (!fecha || !c) return null;
  return {
    id: txt(v.id) || nuevoId(),
    clienteId: c,
    proyectoId: txt(v.proyectoId) || null,
    tipo: enumerado<TipoFechaWeb>(v.tipo, TIPOS_FECHA_WEB, 'entrega'),
    titulo: txt(v.titulo),
    fecha,
    hora: horaONull(v.hora),
    hecho: bool(v.hecho),
    responsable: txt(v.responsable) || null,
    notas: txt(v.notas),
  };
}

function pack(v: unknown): PackHoras | null {
  if (!esObj(v)) return null;
  const c = txt(v.clienteId);
  if (!c) return null;
  return {
    id: txt(v.id) || nuevoId(),
    clienteId: c,
    nombre: txt(v.nombre, 'Pack de horas'),
    horas: horas(v.horas) ?? 0,
    compradoEn: fechaONull(v.compradoEn) ?? hoyISO(),
    caducaEn: fechaONull(v.caducaEn),
    notas: txt(v.notas),
    creadoEn: txt(v.creadoEn) || ahora(),
  };
}

function tiempo(v: unknown): RegistroTiempo | null {
  if (!esObj(v)) return null;
  const c = txt(v.clienteId);
  const fecha = fechaONull(v.fecha);
  if (!c || !fecha) return null;
  return {
    id: txt(v.id) || nuevoId(),
    clienteId: c,
    proyectoId: txt(v.proyectoId) || null,
    packId: txt(v.packId) || null,
    fecha,
    minutos: Math.max(0, Math.round(num(v.minutos))),
    descripcion: txt(v.descripcion),
    persona: txt(v.persona) || null,
    creadoEn: txt(v.creadoEn) || ahora(),
  };
}

function pago(v: unknown): Pago | null {
  if (!esObj(v)) return null;
  const fecha = fechaONull(v.fecha);
  const importe = centimos(v.importe);
  if (!fecha || !importe) return null;
  return { fecha, importe, metodo: METODOS_PAGO.includes(v.metodo as MetodoPago) ? (v.metodo as MetodoPago) : null };
}

function plazo(v: unknown): Plazo | null {
  if (!esObj(v)) return null;
  const fecha = fechaONull(v.fecha);
  if (!fecha) return null;
  return {
    id: txt(v.id) || nuevoId(),
    fecha,
    importe: centimos(v.importe),
    iva: pctIva(v.iva),
    pagos: limpiar(v.pagos, pago),
    facturado: bool(v.facturado),
    alEntregar: bool(v.alEntregar),
  };
}

/** Un % de IVA: de 0 a 100 (lo que no lo es, sin IVA). Lo de antes del IVA no lo tiene. */
function pctIva(v: unknown): number {
  const n = num(v, 0);
  return n > 0 && n <= 100 ? Math.round(n) : 0;
}

function tramo(v: unknown): TramoCuota | null {
  if (!esObj(v)) return null;
  const desde = mes(v.desde);
  return desde ? { desde, cuota: centimos(v.cuota), iva: pctIva(v.iva) } : null;
}

function cobro(v: unknown): Cobro | null {
  if (!esObj(v)) return null;
  const c = txt(v.clienteId);
  if (!c) return null;
  // Un tramo por mes: si se repite, manda el último.
  const tramos = new Map(limpiar(v.tramos, tramo).map((t) => [t.desde, t]));
  const visto = esObj(v.planVisto) ? v.planVisto : null;
  return {
    id: txt(v.id) || nuevoId(),
    parte: v.parte === 'web' ? 'web' : 'redes',
    clienteId: c,
    origen: enumerado<OrigenCobro>(v.origen, ORIGENES_COBRO, 'manual'),
    refId: txt(v.refId) || null,
    concepto: txt(v.concepto),
    mensual: bool(v.mensual),
    plazos: limpiar(v.plazos, plazo),
    tramos: [...tramos.values()].sort((a, b) => a.desde.localeCompare(b.desde)),
    dia: Math.min(31, Math.max(1, Math.round(num(v.dia, 1)))),
    planVisto: visto ? { planId: txt(visto.planId) || null, precio: precio(visto.precio), activo: bool(visto.activo, true) } : null,
    notas: txt(v.notas),
    creadoEn: txt(v.creadoEn) || ahora(),
    actualizadoEn: txt(v.actualizadoEn) || ahora(),
  };
}

function extra(v: unknown): Extra | null {
  if (!esObj(v)) return null;
  const c = txt(v.clienteId);
  const m = mes(v.mes);
  if (!c || !m) return null;
  return {
    id: txt(v.id) || nuevoId(),
    clienteId: c,
    mes: m,
    tipo: enumerado<TipoExtra>(v.tipo, TIPOS_EXTRA, 'otro'),
    descripcion: txt(v.descripcion),
    cantidad: Math.min(999, Math.max(1, Math.round(num(v.cantidad, 1)))),
    precio: precio(v.precio),
    piezaId: txt(v.piezaId) || null,
    cobroId: txt(v.cobroId) || null,
    regalo: bool(v.regalo),
    creadoEn: txt(v.creadoEn) || ahora(),
    actualizadoEn: txt(v.actualizadoEn) || ahora(),
  };
}

function traspasoIva(v: unknown): TraspasoIva | null {
  if (!esObj(v)) return null;
  const fecha = fechaONull(v.fecha);
  const importe = centimos(v.importe);
  if (!fecha || !importe) return null;
  return {
    id: txt(v.id) || nuevoId(),
    fecha,
    importe,
    creadoEn: txt(v.creadoEn) || ahora(),
    actualizadoEn: txt(v.actualizadoEn) || ahora(),
  };
}

function condicionesCobro(v: unknown): CondicionesCobro | null {
  if (!esObj(v)) return null;
  const id = txt(v.id);
  if (!/^(redes|web)-.+/.test(id)) return null;
  const iva = esObj(v.iva) && typeof v.iva.pct === 'number' && v.iva.pct >= 0 && v.iva.pct < 100 ? { pct: v.iva.pct, incluido: v.iva.pct > 0 && v.iva.incluido === true } : null;
  return {
    id,
    iva,
    metodo: METODOS_PAGO.includes(v.metodo as MetodoPago) ? (v.metodo as MetodoPago) : null,
    creadoEn: txt(v.creadoEn) || ahora(),
    actualizadoEn: txt(v.actualizadoEn) || ahora(),
  };
}

function tarifasWeb(v: unknown): TarifasWeb {
  const t = esObj(v) ? v : {};
  const p = esObj(t.proyecto) ? t.proyecto : {};
  return {
    hora: precio(t.hora),
    proyecto: Object.fromEntries(TIPOS_PROYECTO.map((tipo) => [tipo, precio(p[tipo])])) as TarifasWeb['proyecto'],
  };
}

function ajustes(v: unknown): Ajustes {
  const base = structuredClone(AJUSTES_INICIALES);
  if (!esObj(v)) return base;
  const campos = esObj(v.camposActivos) ? v.camposActivos : {};
  for (const t of TIPOS_PIEZA) {
    if (Array.isArray(campos[t])) {
      base.camposActivos[t] = (campos[t] as unknown[]).filter((c): c is CampoOpcional =>
        CAMPOS_OPCIONALES.includes(c as CampoOpcional),
      );
    }
  }
  if (Array.isArray(v.objetivos)) base.objetivos = v.objetivos.filter((o) => typeof o === 'string');
  base.mostrarFechasSenaladas = bool(v.mostrarFechasSenaladas, true);
  base.fechasPropias = lista(v.fechasPropias)
    .map((f): FechaSenalada | null => {
      if (!esObj(f) || !/^\d{2}-\d{2}$/.test(txt(f.dia))) return null;
      return {
        id: txt(f.id) || nuevoId(),
        nombre: txt(f.nombre, 'Fecha'),
        dia: txt(f.dia),
        anio: typeof f.anio === 'number' ? f.anio : null,
      };
    })
    .filter((f): f is FechaSenalada => f !== null);
  base.tarifasWeb = tarifasWeb(v.tarifasWeb);
  const iva = esObj(v.iva) ? v.iva : {};
  base.iva = { porDefecto: typeof iva.porDefecto === 'number' ? pctIva(iva.porDefecto) : AJUSTES_INICIALES.iva.porDefecto, criterioCaja: bool(iva.criterioCaja, false) };
  const pe = esObj(v.preciosExtra) ? v.preciosExtra : {};
  base.preciosExtra = Object.fromEntries(TIPOS_EXTRA.map((t) => [t, precio(pe[t])])) as Ajustes['preciosExtra'];
  base.equipo = lista(v.equipo)
    .map((m): MiembroEquipo | null => (esObj(m) && txt(m.nombre).trim() ? { id: txt(m.id) || nuevoId(), nombre: txt(m.nombre).trim() } : null))
    .filter((m): m is MiembroEquipo => m !== null);
  return base;
}

const limpiar = <T>(xs: unknown, f: (v: unknown) => T | null): T[] =>
  lista(xs)
    .map(f)
    .filter((x): x is T => x !== null);

export function normalizarDatos(d: Partial<Record<keyof DatosApp, unknown>>): DatosApp {
  return {
    planes: limpiar(d.planes, plan),
    clientes: limpiar(d.clientes, cliente),
    meses: limpiar(d.meses, mesCliente),
    piezas: limpiar(d.piezas, pieza),
    eventos: limpiar(d.eventos, evento),
    notas: limpiar(d.notas, nota),
    clientesWeb: limpiar(d.clientesWeb, clienteWeb),
    proyectos: limpiar(d.proyectos, proyecto),
    fechasWeb: limpiar(d.fechasWeb, fechaWeb),
    packs: limpiar(d.packs, pack),
    tiempos: limpiar(d.tiempos, tiempo),
    cobros: limpiar(d.cobros, cobro),
    extras: limpiar(d.extras, extra),
    traspasosIva: limpiar(d.traspasosIva, traspasoIva),
    condicionesCobro: limpiar(d.condicionesCobro, condicionesCobro),
    ajustes: ajustes(d.ajustes),
  };
}

export function crearCopiaSeguridad(datos: DatosApp): CopiaSeguridad {
  return { app: 'saomen', versionEsquema: VERSION_ESQUEMA, exportadoEn: ahora(), datos };
}

/** Lee el texto de un .json de copia de seguridad. Lanza un Error con mensaje en español si no es válido. */
export function leerCopiaSeguridad(texto: string): DatosApp {
  let v: unknown;
  try {
    v = JSON.parse(texto);
  } catch {
    throw new Error('El archivo no es un JSON válido.');
  }
  if (!esObj(v) || v.app !== 'saomen' || !esObj(v.datos)) {
    throw new Error('El archivo no es una copia de seguridad de esta aplicación.');
  }
  if (num(v.versionEsquema) > VERSION_ESQUEMA) {
    throw new Error('La copia es de una versión más nueva de la aplicación. Actualiza la app antes de importarla.');
  }
  return normalizarDatos(v.datos as Obj);
}
