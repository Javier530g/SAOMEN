/**
 * Qué avisos tocan ahora: las grabaciones, reuniones, entregas y demás del
 * calendario de redes y del de web. Para cada una, dos avisos:
 * - la tarde antes, a las 19:00 (se puede enviar hasta las 22:00);
 * - el mismo día: un rato antes de la hora, o a las 9:00 si no tiene hora.
 *
 * Todo va en la hora de Madrid, contando minutos de reloj (como en el
 * calendario de la app), así el cambio de hora no descuadra nada.
 *
 * Sin nada propio de Deno: la usa la función de Supabase y se prueba con Vitest.
 */

export type Parte = 'redes' | 'web';

/** Lo que cada dispositivo elige en Ajustes › Avisos. */
export interface AjustesAvisos {
  /** La tarde antes, a las 19:00. */
  diaAntes: boolean;
  /** El mismo día: con hora, `antes` minutos antes; sin hora, a las 9:00. */
  mismoDia: boolean;
  /** Cuántos minutos antes de la hora. */
  antes: number;
  /** Lo del calendario de redes. */
  redes: boolean;
  /** Lo del calendario web. */
  web: boolean;
  /** Solo lo de esta persona del equipo (y lo que no es de nadie); null: lo de todos. */
  quien: string | null;
}

export const MINUTOS_ANTES = [15, 30, 60, 120] as const;

export const AJUSTES_AVISOS: AjustesAvisos = { diaAntes: true, mismoDia: true, antes: 60, redes: true, web: true, quien: null };

/** Los ajustes guardados, con lo que falte o no valga, como viene de serie. */
export function ajustesAvisos(v: unknown): AjustesAvisos {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const si = (k: 'diaAntes' | 'mismoDia' | 'redes' | 'web') => (typeof o[k] === 'boolean' ? (o[k] as boolean) : AJUSTES_AVISOS[k]);
  const antes = typeof o.antes === 'number' && (MINUTOS_ANTES as readonly number[]).includes(o.antes) ? o.antes : AJUSTES_AVISOS.antes;
  const quien = typeof o.quien === 'string' && o.quien.trim() ? o.quien : null;
  return { diaAntes: si('diaAntes'), mismoDia: si('mismoDia'), antes, redes: si('redes'), web: si('web'), quien };
}

/** Una cita del calendario (de redes o de web), con los nombres ya puestos. */
export interface Cita {
  parte: Parte;
  id: string;
  tipo: string;
  titulo: string;
  /** AAAA-MM-DD */
  fecha: string;
  /** HH:MM, o null si no tiene hora. */
  hora: string | null;
  hecho: boolean;
  /** Id de la persona del equipo que la lleva. */
  responsable: string | null;
  /** Nombre del cliente. */
  cliente: string | null;
  /** Web: el nombre del proyecto. */
  proyecto: string | null;
}

/** Un aviso listo para enviar. */
export interface Aviso {
  /** Para no enviarlo dos veces. Cambia si cambian la fecha o la hora (y entonces se avisa otra vez). */
  clave: string;
  titulo: string;
  cuerpo: string;
  /** Dónde abre la app al tocarlo. */
  ruta: string;
  /** El aviso nuevo de una cita sustituye al anterior en la pantalla. */
  etiqueta: string;
  /** Segundos que tiene sentido seguir intentando entregarlo. */
  ttl: number;
  urgente: boolean;
}

/** Una fila de la tabla `documentos`. */
export interface Fila {
  coleccion: string;
  id: string;
  datos: unknown;
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^\d{2}:\d{2}$/;
const texto = (v: unknown) => (typeof v === 'string' ? v : '');
const idONulo = (v: unknown) => (typeof v === 'string' && v ? v : null);

/** Las citas del calendario de redes (`eventos`) y del web (`fechasWeb`), y los nombres del equipo. */
export function citasDe(filas: Fila[]): { citas: Cita[]; equipo: Map<string, string> } {
  const nombres = { clientes: new Map<string, string>(), clientesWeb: new Map<string, string>(), proyectos: new Map<string, string>() };
  const equipo = new Map<string, string>();
  for (const f of filas) {
    const d = (f.datos ?? {}) as Record<string, unknown>;
    if (f.coleccion === 'clientes') nombres.clientes.set(f.id, texto(d.nombreComercial).trim());
    else if (f.coleccion === 'clientesWeb') nombres.clientesWeb.set(f.id, texto(d.nombre).trim());
    else if (f.coleccion === 'proyectos') nombres.proyectos.set(f.id, texto(d.nombre).trim());
    else if (f.coleccion === 'config' && f.id === 'ajustes' && Array.isArray(d.equipo)) {
      for (const m of d.equipo as Record<string, unknown>[]) if (m && typeof m.id === 'string') equipo.set(m.id, texto(m.nombre).trim());
    }
  }
  const citas: Cita[] = [];
  for (const f of filas) {
    if (f.coleccion !== 'eventos' && f.coleccion !== 'fechasWeb') continue;
    const d = (f.datos ?? {}) as Record<string, unknown>;
    const fecha = texto(d.fecha);
    if (!FECHA.test(fecha)) continue;
    const hora = HORA.test(texto(d.hora)) ? texto(d.hora) : null;
    const web = f.coleccion === 'fechasWeb';
    const clienteId = idONulo(d.clienteId);
    const proyectoId = idONulo(d.proyectoId);
    citas.push({
      parte: web ? 'web' : 'redes',
      id: f.id,
      tipo: texto(d.tipo),
      titulo: texto(d.titulo).trim(),
      fecha,
      hora,
      hecho: d.hecho === true,
      responsable: idONulo(d.responsable),
      cliente: (clienteId && (web ? nombres.clientesWeb : nombres.clientes).get(clienteId)) || null,
      proyecto: (web && proyectoId && nombres.proyectos.get(proyectoId)) || null,
    });
  }
  return { citas, equipo };
}

const DIA = 1440;

/** Días desde el 1 de enero de 1970 de una fecha AAAA-MM-DD. */
const diaDe = (fecha: string) => Math.round(Date.UTC(+fecha.slice(0, 4), +fecha.slice(5, 7) - 1, +fecha.slice(8, 10)) / 86_400_000);
const minutosDe = (hora: string) => +hora.slice(0, 2) * 60 + +hora.slice(3, 5);

/**
 * La hora de Madrid sin Intl (por si el servidor no trae las zonas horarias):
 * UTC+1 y, desde el último domingo de marzo hasta el último de octubre (a la
 * 1:00 UTC), UTC+2.
 */
export function relojMadridSinIntl(ahora: Date): number {
  const año = ahora.getUTCFullYear();
  const ultimoDomingo = (mes: number) => {
    const d = new Date(Date.UTC(año, mes + 1, 0, 1));
    return d.getTime() - d.getUTCDay() * 86_400_000;
  };
  const t = ahora.getTime();
  const verano = t >= ultimoDomingo(2) && t < ultimoDomingo(9);
  const local = new Date(t + (verano ? 2 : 1) * 3_600_000);
  return Math.floor(local.getTime() / 86_400_000) * DIA + local.getUTCHours() * 60 + local.getUTCMinutes();
}

/** La hora de Madrid en minutos de reloj desde 1970 (días × 1440 + minutos del día). */
export function relojMadrid(ahora: Date): number {
  try {
    return relojMadridIntl(ahora);
  } catch {
    return relojMadridSinIntl(ahora);
  }
}

function relojMadridIntl(ahora: Date): number {
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(ahora);
  const p = Object.fromEntries(partes.map((x) => [x.type, x.value]));
  return diaDe(`${p.year}-${p.month}-${p.day}`) * DIA + (+p.hour % 24) * 60 + +p.minute;
}

/** «45 min», «1 h», «1 h 30 min». */
function duracion(min: number): string {
  if (min < 60) return `${Math.max(1, min)} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** «9:00», «10:30»: la hora como se dice (sin el cero delante). */
const horaBonita = (hora: string) => hora.replace(/^0(\d)/, '$1');
/** Minutos del día → «9:00». */
const horaDeMinutos = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

const TIPOS: Record<string, string> = { grabacion: 'Grabación', reunion: 'Reunión', entrega: 'Entrega', revision: 'Revisión' };
const unir = (partes: (string | null | undefined)[]) => partes.filter((x): x is string => !!x).join(' · ');

/** «Grabación · Bar Nou» y lo que va detrás de la hora: «Reels de Navidad · Lo lleva Lara». */
function textos(c: Cita, equipo: Map<string, string>): { titulo: string; detalle: string } {
  const quien = c.responsable ? equipo.get(c.responsable) : undefined;
  const lleva = quien ? `Lo lleva ${quien}` : null;
  const tipo = TIPOS[c.tipo];
  // «Otro»: lo que dice es su título.
  if (!tipo) return { titulo: unir([c.titulo || 'Recordatorio', c.cliente]), detalle: unir([c.proyecto, lleva]) };
  const detalle = c.titulo && c.proyecto && c.titulo !== c.proyecto ? `${c.titulo} (${c.proyecto})` : c.titulo || c.proyecto;
  return { titulo: unir([tipo, c.cliente]), detalle: unir([detalle, lleva]) };
}

// Lo que dice cada aviso (lo mismo en los avisos y en la vista previa de Ajustes).
const cuerpoTardeAntes = (c: Cita, detalle: string) => unir([c.hora ? `Mañana a las ${horaBonita(c.hora)}` : 'Mañana', detalle]);
const cuerpoConHora = (hora: string, detalle: string, faltan: number, manana: boolean) =>
  unir([`${manana ? 'Mañana' : 'Hoy'} a las ${horaBonita(hora)} (en ${duracion(faltan)})`, detalle]);
const cuerpoSinHora = (detalle: string) => unir(['Hoy', detalle]);

/** Los avisos que tocan ahora a un dispositivo con estos ajustes. */
export function avisosQueTocan(citas: Cita[], ajustes: AjustesAvisos, ahora: Date, equipo: Map<string, string>): Aviso[] {
  const reloj = relojMadrid(ahora);
  const hoy = Math.floor(reloj / DIA);
  const res: Aviso[] = [];
  for (const c of citas) {
    if (c.hecho || !(c.parte === 'redes' ? ajustes.redes : ajustes.web)) continue;
    if (ajustes.quien && c.responsable && c.responsable !== ajustes.quien) continue;
    const dia = diaDe(c.fecha);
    if (dia < hoy || dia > hoy + 1) continue;
    const { titulo, detalle } = textos(c, equipo);
    const base = `${c.parte}:${c.id}`;
    const cuando = `${c.fecha}:${c.hora ?? ''}`;
    const comun = {
      titulo,
      ruta: c.parte === 'redes' ? `/calendario?evento=${encodeURIComponent(c.id)}` : `/web/calendario?fecha=${encodeURIComponent(c.id)}`,
      etiqueta: `${c.parte}-${c.id}`,
    };

    // La tarde antes: de 19:00 a 22:00 (más tarde ya no, para no avisar de noche).
    if (ajustes.diaAntes) {
      const desde = (dia - 1) * DIA + 19 * 60;
      const hasta = desde + 3 * 60;
      if (reloj >= desde && reloj < hasta) {
        res.push({
          ...comun,
          clave: `${base}:tarde-antes:${cuando}`,
          cuerpo: cuerpoTardeAntes(c, detalle),
          ttl: (hasta - reloj) * 60,
          urgente: false,
        });
      }
    }

    // El mismo día: con hora, un rato antes (hasta que empieza); sin hora, de 9:00 a 21:00.
    if (ajustes.mismoDia) {
      if (c.hora) {
        const empieza = dia * DIA + minutosDe(c.hora);
        if (reloj >= empieza - ajustes.antes && reloj < empieza) {
          res.push({
            ...comun,
            clave: `${base}:mismo-dia:${cuando}`,
            cuerpo: cuerpoConHora(c.hora, detalle, empieza - reloj, dia > hoy),
            ttl: (empieza - reloj) * 60,
            urgente: true,
          });
        }
      } else {
        const desde = dia * DIA + 9 * 60;
        const hasta = dia * DIA + 21 * 60;
        if (reloj >= desde && reloj < hasta) {
          res.push({ ...comun, clave: `${base}:mismo-dia:${cuando}`, cuerpo: cuerpoSinHora(detalle), ttl: (hasta - reloj) * 60, urgente: false });
        }
      }
    }
  }
  return res;
}

/** Un aviso de la vista previa: cuándo llega y qué dice. */
export interface AvisoDeEjemplo {
  cuando: string;
  titulo: string;
  cuerpo: string;
}

/** Para enseñar en Ajustes cómo llegarán los avisos de una cita con estos ajustes. */
export function avisosDeEjemplo(c: Cita, ajustes: AjustesAvisos, equipo: Map<string, string>): AvisoDeEjemplo[] {
  const { titulo, detalle } = textos(c, equipo);
  const res: AvisoDeEjemplo[] = [];
  if (ajustes.diaAntes) res.push({ cuando: 'La tarde antes · 19:00', titulo, cuerpo: cuerpoTardeAntes(c, detalle) });
  if (ajustes.mismoDia) {
    if (c.hora) {
      const llega = minutosDe(c.hora) - ajustes.antes;
      res.push({
        cuando: llega >= 0 ? `El mismo día · ${horaDeMinutos(llega)}` : `La noche antes · ${horaDeMinutos(llega + DIA)}`,
        titulo,
        cuerpo: cuerpoConHora(c.hora, detalle, ajustes.antes, llega < 0),
      });
    } else res.push({ cuando: 'El mismo día · 9:00', titulo, cuerpo: cuerpoSinHora(detalle) });
  }
  return res;
}

/** Lo que viaja dentro de la notificación (lo lee el service worker de la app). */
export const cargaDe = (a: Pick<Aviso, 'titulo' | 'cuerpo' | 'ruta' | 'etiqueta'>) => ({ titulo: a.titulo, cuerpo: a.cuerpo, ruta: a.ruta, etiqueta: a.etiqueta });
