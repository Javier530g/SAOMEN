/**
 * Saó · Avisos (función de Supabase).
 *
 * - Cada 5 minutos la llama la tarea programada de la base de datos (con la
 *   contraseña que guarda Vault): mira el calendario de redes y el de web y
 *   envía a cada dispositivo los avisos que le tocan, una sola vez.
 * - La app la llama (con la sesión de quien ha entrado, que tiene que estar
 *   en la tabla `acceso`) para pedir la clave pública, guardar o quitar un
 *   dispositivo con sus ajustes, y enviar un aviso de prueba.
 *
 * Se publica sin la comprobación automática de sesión (`--no-verify-jwt`)
 * porque la tarea programada no tiene sesión: cada llamada se comprueba aquí.
 */
import postgres from 'npm:postgres@3.4.5';
import { ajustesAvisos, avisosQueTocan, cargaDe, citasDe, type Fila } from './programar.ts';
import { deB64url, enviarPush, nuevasClavesVapid, type ClavesVapid } from './webpush.ts';

const ESPACIO = 'sao';
/** Quién envía (lo pide el servicio de Apple): la dirección de la app, sin emails. */
const ASUNTO = 'https://javier530g.github.io/SAOMEN/';
/** La clave pública del proyecto (la misma que lleva la app). */
const CLAVE_PUBLICA_PROYECTO = 'sb_publishable_GKGhHv0ElOgotVW6nNZi8A_DoJ95t6Y';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2, idle_timeout: 20 });

// Las cabeceras que puede enviar la librería de Supabase (las de @supabase/supabase-js/cors).
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const responder = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });

interface Usuario {
  id: string;
  email: string;
}

interface FilaSuscripcion {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  ajustes: unknown;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return responder({ error: 'Solo POST' }, 405);
  let cuerpo: Record<string, unknown> = {};
  try {
    const leido = await req.json();
    if (leido && typeof leido === 'object') cuerpo = leido as Record<string, unknown>;
  } catch {
    // Sin cuerpo: vale para la tarea programada.
  }
  try {
    // La tarea programada.
    const secreto = req.headers.get('x-avisos-secreto');
    if (secreto) {
      const [{ ok }] = await sql<{ ok: boolean }[]>`select public.avisos_secreto_valido(${secreto}) as ok`;
      if (!ok) return responder({ error: 'No autorizado' }, 401);
      return responder(await enviarProgramados(new Date()));
    }

    // La app.
    const usuario = await usuarioDe(req);
    if (!usuario) return responder({ error: 'Hay que entrar con una cuenta del equipo.' }, 401);
    switch (cuerpo.accion) {
      case 'clave':
        return responder({ clave: (await clavesVapid()).publica });
      case 'guardar':
        return await guardar(usuario, cuerpo);
      case 'quitar': {
        const endpoint = typeof cuerpo.endpoint === 'string' ? cuerpo.endpoint : '';
        await sql`delete from public.avisos_suscripciones where endpoint = ${endpoint} and usuario = ${usuario.id}`;
        return responder({ ok: true });
      }
      case 'prueba':
        return await prueba(usuario, cuerpo);
      default:
        return responder({ error: 'No sé qué hacer con esto.' }, 400);
    }
  } catch (e) {
    console.error('avisos:', e);
    // Sin las tablas: falta ejecutar supabase/actualizacion-3-avisos.sql.
    const codigo = (e as { code?: string })?.code;
    if (codigo === '42P01' || codigo === '42883') return responder({ error: 'Falta preparar los avisos en Supabase.', falta: 'sql' }, 503);
    return responder({ error: 'Algo ha fallado en el servidor.' }, 500);
  }
});

/** Quién llama: su sesión tiene que ser válida y su email estar en `acceso`. */
async function usuarioDe(req: Request): Promise<Usuario | null> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!token || token.startsWith('sb_')) return null;
  const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: req.headers.get('apikey') || CLAVE_PUBLICA_PROYECTO },
  });
  if (!r.ok) {
    await r.body?.cancel();
    return null;
  }
  const u = (await r.json()) as { id?: string; email?: string };
  if (!u.id || !u.email) return null;
  const [{ ok }] = await sql<{ ok: boolean }[]>`select exists (select 1 from public.acceso where email = lower(${u.email})) as ok`;
  return ok ? { id: u.id, email: u.email } : null;
}

/** Las claves con las que se firman los avisos: se crean la primera vez y no cambian. */
async function clavesVapid(): Promise<ClavesVapid> {
  const leer = () => sql<{ publica: string; privada: JsonWebKey }[]>`select publica, privada from public.avisos_claves where id = 1`;
  let filas = await leer();
  if (!filas.length) {
    const nuevas = await nuevasClavesVapid();
    await sql`insert into public.avisos_claves (id, publica, privada) values (1, ${nuevas.publica}, ${sql.json(nuevas.privada as Record<string, string>)}) on conflict (id) do nothing`;
    filas = await leer();
  }
  return { publica: filas[0].publica, privada: filas[0].privada };
}

/** Lo que manda el navegador al activar los avisos, comprobado. */
function suscripcionDe(v: unknown): { endpoint: string; p256dh: string; auth: string } | null {
  const s = (v ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof s.endpoint !== 'string' || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') return null;
  try {
    if (new URL(s.endpoint).protocol !== 'https:' || s.endpoint.length > 1000) return null;
    if (deB64url(s.keys.p256dh).length !== 65 || deB64url(s.keys.auth).length < 16) return null;
  } catch {
    return null;
  }
  return { endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth };
}

async function guardar(usuario: Usuario, cuerpo: Record<string, unknown>) {
  const s = suscripcionDe(cuerpo.suscripcion);
  if (!s) return responder({ error: 'Los datos de este dispositivo no valen.' }, 400);
  const ajustes = ajustesAvisos(cuerpo.ajustes);
  const dispositivo = typeof cuerpo.dispositivo === 'string' ? cuerpo.dispositivo.slice(0, 80) : '';
  // Si el navegador cambió de dirección, la vieja se quita.
  const anterior = typeof cuerpo.anterior === 'string' ? cuerpo.anterior : '';
  if (anterior && anterior !== s.endpoint) await sql`delete from public.avisos_suscripciones where endpoint = ${anterior} and usuario = ${usuario.id}`;
  await sql`
    insert into public.avisos_suscripciones (usuario, endpoint, p256dh, auth, ajustes, dispositivo)
    values (${usuario.id}, ${s.endpoint}, ${s.p256dh}, ${s.auth}, ${sql.json({ ...ajustes })}, ${dispositivo})
    on conflict (endpoint) do update set
      usuario = excluded.usuario, p256dh = excluded.p256dh, auth = excluded.auth,
      ajustes = excluded.ajustes, dispositivo = excluded.dispositivo, actualizado = now()`;
  return responder({ ok: true });
}

async function prueba(usuario: Usuario, cuerpo: Record<string, unknown>) {
  const endpoint = typeof cuerpo.endpoint === 'string' ? cuerpo.endpoint : '';
  const [s] = await sql<FilaSuscripcion[]>`select id, endpoint, p256dh, auth, ajustes from public.avisos_suscripciones where endpoint = ${endpoint} and usuario = ${usuario.id}`;
  if (!s) return responder({ error: 'Este dispositivo no tiene los avisos activados.' }, 404);
  const r = await enviarPush(
    s,
    cargaDe({ titulo: 'Avisos activados', cuerpo: 'Así os llegarán las grabaciones, reuniones y entregas.', ruta: '/ajustes', etiqueta: 'prueba' }),
    await clavesVapid(),
    ASUNTO,
    { ttl: 600, urgente: true },
  );
  if (r.estado === 404 || r.estado === 410) {
    await sql`delete from public.avisos_suscripciones where id = ${s.id}`;
    return responder({ ok: false, caducada: true });
  }
  if (r.estado >= 300) console.error('avisos: prueba', r.estado, r.detalle);
  return responder({ ok: r.estado < 300, estado: r.estado });
}

/** AAAA-MM-DD de un instante (en UTC; se usa con margen de días). */
const fechaDe = (d: Date) => d.toISOString().slice(0, 10);

/** Lo que toca enviar ahora a cada dispositivo. Cada aviso se aparta antes de enviarlo: así no sale dos veces. */
async function enviarProgramados(ahora: Date) {
  const suscripciones = await sql<FilaSuscripcion[]>`select id, endpoint, p256dh, auth, ajustes from public.avisos_suscripciones`;
  let enviados = 0;
  let fallos = 0;
  let caducadas = 0;
  if (suscripciones.length) {
    const desde = fechaDe(new Date(ahora.getTime() - 86_400_000));
    const hasta = fechaDe(new Date(ahora.getTime() + 3 * 86_400_000));
    const filas = await sql<Fila[]>`
      select coleccion, id, datos from public.documentos
      where espacio = ${ESPACIO} and (
        (coleccion in ('eventos', 'fechasWeb') and datos ->> 'fecha' between ${desde} and ${hasta})
        or coleccion in ('clientes', 'clientesWeb', 'proyectos')
        or (coleccion = 'config' and id = 'ajustes'))`;
    const { citas, equipo } = citasDe(filas);
    const avisosDe = suscripciones.map((s) => ({ s, avisos: avisosQueTocan(citas, ajustesAvisos(s.ajustes), ahora, equipo) }));
    if (avisosDe.some((x) => x.avisos.length)) {
      const claves = await clavesVapid();
      for (const { s, avisos } of avisosDe) {
        for (const a of avisos) {
          const apartado = await sql`insert into public.avisos_enviados (suscripcion, clave) values (${s.id}, ${a.clave}) on conflict do nothing returning clave`;
          if (!apartado.length) continue;
          let estado = 0;
          let detalle = '';
          try {
            ({ estado, detalle } = await enviarPush(s, cargaDe(a), claves, ASUNTO, { ttl: a.ttl, urgente: a.urgente }));
          } catch (e) {
            detalle = String(e);
          }
          if (estado === 404 || estado === 410) {
            // Ese dispositivo ya no existe (se quitó la app o los avisos).
            await sql`delete from public.avisos_suscripciones where id = ${s.id}`;
            caducadas++;
            break;
          }
          if (estado < 200 || estado >= 300) {
            // Se vuelve a intentar en la próxima vuelta (mientras siga tocando).
            await sql`delete from public.avisos_enviados where suscripcion = ${s.id} and clave = ${a.clave}`;
            console.error('avisos: no se pudo enviar', estado, detalle);
            fallos++;
            continue;
          }
          enviados++;
        }
      }
    }
  }
  await sql`delete from public.avisos_enviados where enviado < now() - interval '7 days'`;
  if (enviados || fallos || caducadas) console.log(`avisos: ${enviados} enviados, ${fallos} fallos, ${caducadas} dispositivos quitados`);
  return { dispositivos: suscripciones.length, enviados, fallos, caducadas };
}
