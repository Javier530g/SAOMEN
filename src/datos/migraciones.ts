import type {
  Ajustes,
  CampoOpcional,
  Cliente,
  CopiaSeguridad,
  DatosApp,
  EstadoMes,
  EstadoPieza,
  Evento,
  FechaSenalada,
  MiembroEquipo,
  MesCliente,
  Nota,
  Pieza,
  Plan,
  Relevancia,
  TipoEvento,
  TipoPieza,
} from '../modelo/tipos';
import {
  CAMPOS_OPCIONALES,
  ESTADOS_MES,
  ESTADOS_PIEZA,
  RELEVANCIAS,
  TIPOS_EVENTO,
  TIPOS_PIEZA,
  VERSION_ESQUEMA,
} from '../modelo/tipos';
import { AJUSTES_INICIALES } from './semilla';
import { ahora, nuevoId } from '../logica/util';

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
const horaONull = (v: unknown) => (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : null);
const mes = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}$/.test(v) ? v : null);
function enumerado<T extends string>(v: unknown, opciones: readonly T[], d: T): T {
  return opciones.includes(v as T) ? (v as T) : d;
}
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const cantidad = (v: unknown) => Math.max(0, Math.round(num(v)));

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
