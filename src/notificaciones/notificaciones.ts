import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import { ajustesAvisos, type AjustesAvisos } from '../../supabase/functions/avisos/programar';
import { deB64url } from '../../supabase/functions/avisos/webpush';

/**
 * Las notificaciones del calendario en este dispositivo: activarlas, guardar
 * qué quiere recibir y quitarlas. Las envía Supabase (la función `avisos`,
 * cada 5 minutos) aunque la app esté cerrada; aquí solo se da de alta el
 * dispositivo.
 *
 * - En el iPhone solo funcionan en la app abierta desde su icono de la
 *   pantalla de inicio (iOS 16.4 o posterior).
 * - Lo que elige cada dispositivo se guarda en él y en Supabase; al abrir la
 *   app se vuelve a enviar, por si el navegador ha cambiado de dirección.
 */

const BASE = import.meta.env.BASE_URL;
const URL_SW = `${BASE}sw.js`;
/** Lo que deja apuntado el service worker al tocar una notificación (ver public/sw.js). */
export const CACHE_AVISOS = 'saomen-avisos';
export const URL_PENDIENTE = `${BASE}aviso-pendiente`;

const CLAVE = 'saomen:avisos';

/** Lo que este dispositivo recuerda: con qué dirección está dado de alta y qué quiere recibir. */
export interface NotificacionesLocales {
  endpoint: string;
  ajustes: AjustesAvisos;
}

export function leerLocales(): NotificacionesLocales | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Partial<NotificacionesLocales> | null;
    return v && typeof v.endpoint === 'string' && v.endpoint ? { endpoint: v.endpoint, ajustes: ajustesAvisos(v.ajustes) } : null;
  } catch {
    return null;
  }
}

function guardarLocales(v: NotificacionesLocales | null) {
  try {
    if (v) localStorage.setItem(CLAVE, JSON.stringify(v));
    else localStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento: se vuelve a preguntar la próxima vez.
  }
}

// ---------- ¿Se puede en este dispositivo? ----------

/**
 * - si: se pueden activar.
 * - instalar: es un iPhone o iPad y no está abierta desde su icono.
 * - actualizar: iPhone o iPad con un iOS anterior al 16.4.
 * - no: este navegador no puede.
 */
export type Soporte = 'si' | 'instalar' | 'actualizar' | 'no';

export const esIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const abiertaDesdeIcono = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const hayPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function soporte(): Soporte {
  if (esIos()) {
    if (!abiertaDesdeIcono()) return 'instalar';
    return hayPush() ? 'si' : 'actualizar';
  }
  return hayPush() ? 'si' : 'no';
}

/** «iPhone», «Mac»…: para decir dónde están activadas. */
export function nombreDispositivo(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'móvil';
  if (/Macintosh/.test(ua)) return 'Mac';
  return 'ordenador';
}

/** ¿El usuario bloqueó las notificaciones de la app? (Solo se puede cambiar desde los ajustes del móvil o del navegador.) */
export const bloqueadas = () => 'Notification' in window && Notification.permission === 'denied';

// ---------- Hablar con Supabase ----------

/** Lo que puede fallar, para explicarlo bien. */
export class ErrorNotificaciones extends Error {
  constructor(
    readonly tipo: 'servidor' | 'red' | 'sesion' | 'otro',
    mensaje: string,
  ) {
    super(mensaje);
  }
}

async function llamar<T>(sb: SupabaseClient, cuerpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.functions.invoke('avisos', { body: cuerpo });
  if (!error) return data as T;
  if (error instanceof FunctionsHttpError) {
    const r = error.context as Response;
    let info: { error?: string; falta?: string } = {};
    try {
      info = (await r.json()) as typeof info;
    } catch {
      // Sin cuerpo.
    }
    if (info.falta || (r.status === 404 && !info.error)) throw new ErrorNotificaciones('servidor', 'Las notificaciones aún no están preparadas en Supabase.');
    if (r.status === 401) throw new ErrorNotificaciones('sesion', 'La sesión ha caducado: vuelve a entrar y prueba otra vez.');
    throw new ErrorNotificaciones('otro', info.error ?? `Supabase ha respondido con un error (${r.status}).`);
  }
  // Sin respuesta: sin conexión o, si la hay, la función aún no está publicada (Supabase no deja leer su «no existe»).
  throw navigator.onLine === false
    ? new ErrorNotificaciones('red', 'No hay conexión. Prueba otra vez cuando vuelva.')
    : new ErrorNotificaciones('servidor', 'No se ha podido conectar con el servidor de las notificaciones. Prueba otra vez en un rato.');
}

/** La clave pública con la que se firman las notificaciones (también dice si el servidor está listo). */
export async function claveDelServidor(sb: SupabaseClient): Promise<string> {
  const { clave } = await llamar<{ clave: string }>(sb, { accion: 'clave' });
  if (typeof clave !== 'string' || !clave) throw new ErrorNotificaciones('servidor', 'Las notificaciones aún no están preparadas en Supabase.');
  return clave;
}

const guardarEnServidor = (sb: SupabaseClient, sus: PushSubscription, ajustes: AjustesAvisos, anterior?: string) =>
  llamar(sb, { accion: 'guardar', suscripcion: sus.toJSON(), ajustes, dispositivo: nombreDispositivo(), anterior });

// ---------- El navegador ----------

/** El service worker que enseña las notificaciones (si tarda demasiado, algo va mal). */
async function registrar(): Promise<ServiceWorkerRegistration> {
  try {
    await navigator.serviceWorker.register(URL_SW, { scope: BASE });
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, mal) => setTimeout(() => mal(new Error('El service worker no se ha activado')), 15_000)),
    ]);
  } catch (e) {
    console.warn('Notificaciones:', e);
    throw new ErrorNotificaciones('otro', 'No se ha podido preparar este dispositivo para las notificaciones. Prueba otra vez.');
  }
}

const registroActual = async () => ('serviceWorker' in navigator ? navigator.serviceWorker.getRegistration(BASE) : undefined);

function mismaClave(a: ArrayBuffer | null | undefined, b: Uint8Array) {
  if (!a) return true; // No se puede saber: se da por buena (las claves no cambian).
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

async function suscribir(reg: ServiceWorkerRegistration, clave: string): Promise<PushSubscription> {
  const llave = deB64url(clave);
  try {
    const actual = await reg.pushManager.getSubscription();
    if (actual) {
      if (mismaClave(actual.options?.applicationServerKey, llave)) return actual;
      await actual.unsubscribe();
    }
    return await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llave });
  } catch (e) {
    console.warn('Notificaciones:', e);
    throw new ErrorNotificaciones('otro', 'El servicio de notificaciones del móvil o del navegador no ha respondido. Prueba otra vez en un rato.');
  }
}

// ---------- Lo que se hace desde Ajustes ----------

/**
 * Activa las notificaciones en este dispositivo. Hay que llamarla justo al
 * tocar el botón (el iPhone solo pregunta si es por un toque).
 */
export async function activar(sb: SupabaseClient, clave: string, ajustes: AjustesAvisos): Promise<NotificacionesLocales | 'bloqueadas'> {
  // Lo primero, el permiso: antes de esperar a nada más.
  const permiso = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permiso !== 'granted') return 'bloqueadas';
  const anterior = leerLocales()?.endpoint;
  const sus = await suscribir(await registrar(), clave);
  await guardarEnServidor(sb, sus, ajustes, anterior);
  const locales = { endpoint: sus.endpoint, ajustes };
  guardarLocales(locales);
  return locales;
}

/** Apunta la dirección nueva del dispositivo sin pisar lo que se haya elegido mientras tanto. */
function apuntarEndpoint(endpoint: string) {
  const ahora = leerLocales();
  if (ahora) guardarLocales({ ...ahora, endpoint });
}

/** Guarda en este dispositivo lo que quiere recibir (a Supabase lo lleva `enviarAjustes`). */
export function guardarAjustesAqui(ajustes: AjustesAvisos) {
  const locales = leerLocales();
  if (locales) guardarLocales({ ...locales, ajustes });
}

/** Le cuenta a Supabase lo que quiere recibir este dispositivo (lo guardado en él). */
export async function enviarAjustes(sb: SupabaseClient): Promise<void> {
  const locales = leerLocales();
  if (!locales) return;
  const sus = await (await registroActual())?.pushManager.getSubscription();
  if (!sus) throw new ErrorNotificaciones('otro', 'Este dispositivo ya no tiene las notificaciones activadas: desactívalas y vuelve a activarlas.');
  await guardarEnServidor(sb, sus, locales.ajustes, locales.endpoint);
  apuntarEndpoint(sus.endpoint);
}

/**
 * Deja de recibirlas en este dispositivo. Aunque no se pueda avisar a
 * Supabase (sin conexión), dejan de llegar: el dispositivo se da de baja y
 * Supabase lo borra la próxima vez que intente enviarle algo.
 */
export async function desactivar(sb: SupabaseClient | null): Promise<void> {
  const locales = leerLocales();
  const sus = await (await registroActual())?.pushManager.getSubscription().catch(() => null);
  const endpoint = sus?.endpoint ?? locales?.endpoint;
  if (sb && endpoint) await llamar(sb, { accion: 'quitar', endpoint }).catch((e: unknown) => console.warn(e));
  await sus?.unsubscribe().catch((e: unknown) => console.warn(e));
  guardarLocales(null);
}

/** Al cerrar sesión: las quita (como mucho espera 3 segundos, para no bloquear la salida). */
export function desactivarAlSalir(sb: SupabaseClient | null): Promise<void> {
  if (!leerLocales()) return Promise.resolve();
  return Promise.race([desactivar(sb), new Promise<void>((r) => setTimeout(r, 3000))]).catch(() => {});
}

/** Envía una notificación de prueba a este dispositivo. */
export async function enviarPrueba(sb: SupabaseClient): Promise<'ok' | 'caducada' | 'fallo'> {
  const locales = leerLocales();
  if (!locales) return 'caducada';
  const r = await llamar<{ ok?: boolean; caducada?: boolean }>(sb, { accion: 'prueba', endpoint: locales.endpoint });
  if (r?.caducada) {
    guardarLocales(null);
    return 'caducada';
  }
  return r?.ok ? 'ok' : 'fallo';
}

/**
 * Al abrir la app: si este dispositivo las tenía activadas, comprueba que
 * sigue pudiendo recibirlas y se lo vuelve a contar a Supabase (la dirección
 * del dispositivo puede cambiar). Si se quitó el permiso desde los ajustes
 * del móvil, se dan por desactivadas.
 */
export async function revisarAlAbrir(sb: SupabaseClient): Promise<'activas' | 'quitadas' | null> {
  const locales = leerLocales();
  if (!locales || soporte() !== 'si') return null;
  if (Notification.permission !== 'granted') {
    await desactivar(sb);
    return 'quitadas';
  }
  const reg = await registrar();
  const sus = (await reg.pushManager.getSubscription()) ?? (await suscribir(reg, await claveDelServidor(sb)));
  await guardarEnServidor(sb, sus, locales.ajustes, locales.endpoint);
  apuntarEndpoint(sus.endpoint);
  return 'activas';
}

/** La notificación que se tocó con la app cerrada (la deja apuntada el service worker); solo si es de hace un momento. */
export async function rutaPendiente(): Promise<string | null> {
  try {
    if (!('caches' in window) || !(await caches.has(CACHE_AVISOS))) return null;
    const cache = await caches.open(CACHE_AVISOS);
    const r = await cache.match(URL_PENDIENTE);
    if (!r) return null;
    await cache.delete(URL_PENDIENTE);
    const { ruta, cuando } = (await r.json()) as { ruta?: unknown; cuando?: unknown };
    return typeof ruta === 'string' && typeof cuando === 'number' && Date.now() - cuando < 120_000 ? ruta : null;
  } catch {
    return null;
  }
}

export async function olvidarRutaPendiente() {
  try {
    if ('caches' in window && (await caches.has(CACHE_AVISOS))) await (await caches.open(CACHE_AVISOS)).delete(URL_PENDIENTE);
  } catch {
    // Nada que borrar.
  }
}
