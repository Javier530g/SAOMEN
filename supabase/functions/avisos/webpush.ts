/**
 * Enviar una notificación a un navegador (Web Push), sin librerías: solo con
 * la criptografía que ya traen Deno, Node y los navegadores (WebCrypto).
 *
 * - El contenido va cifrado para ese dispositivo (RFC 8291, «aes128gcm»):
 *   el servicio de Apple, Google o Mozilla que lo entrega no puede leerlo.
 * - La petición va firmada con las claves de la app (VAPID, RFC 8292).
 *
 * Sin nada propio de Deno: se prueba con Vitest contra el ejemplo del RFC.
 */

export type Bytes = Uint8Array<ArrayBuffer>;

/** Un dispositivo: lo que da `PushSubscription` en el navegador. */
export interface Suscripcion {
  endpoint: string;
  /** Clave pública del dispositivo (base64url). */
  p256dh: string;
  /** Secreto del dispositivo (base64url). */
  auth: string;
}

/** Las claves con las que la app firma lo que envía. */
export interface ClavesVapid {
  /** Pública, sin comprimir (65 bytes) en base64url: la que usa el navegador al suscribirse. */
  publica: string;
  /** Privada, en JWK. Solo vive en el servidor. */
  privada: JsonWebKey;
}

const codificar = new TextEncoder();

export function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function deB64url(texto: string): Bytes {
  const b64 = texto.replace(/-/g, '+').replace(/_/g, '/');
  const s = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const res = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) res[i] = s.charCodeAt(i);
  return res;
}

export function unir(...partes: Uint8Array[]): Bytes {
  const res = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) {
    res.set(p, i);
    i += p.length;
  }
  return res;
}

const texto = (s: string): Bytes => {
  const b = codificar.encode(s);
  return unir(b);
};

async function hkdf(sal: Bytes, ikm: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const clave = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info }, clave, bytes * 8));
}

/** Una clave privada P-256 a partir de su parte privada (d) y su pública sin comprimir. */
function jwkPrivada(d: string, publica: Bytes): JsonWebKey {
  return { kty: 'EC', crv: 'P-256', d, x: b64url(publica.slice(1, 33)), y: b64url(publica.slice(33, 65)), ext: true };
}

/**
 * Cifra el contenido para un dispositivo (RFC 8291). `fijo` solo sirve para
 * las pruebas: la clave de un solo uso y la sal del ejemplo del RFC.
 */
export async function cifrar(contenido: Bytes, sus: Pick<Suscripcion, 'p256dh' | 'auth'>, fijo?: { privada: string; publica: string; sal: string }): Promise<Bytes> {
  const uaPublica = deB64url(sus.p256dh);
  const secreto = deB64url(sus.auth);
  if (uaPublica.length !== 65 || uaPublica[0] !== 4) throw new Error('Clave del dispositivo no válida');
  if (secreto.length < 16) throw new Error('Secreto del dispositivo no válido');

  // Una clave de un solo uso para este envío.
  let privada: CryptoKey;
  let asPublica: Bytes;
  if (fijo) {
    asPublica = deB64url(fijo.publica);
    privada = await crypto.subtle.importKey('jwk', jwkPrivada(fijo.privada, asPublica), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  } else {
    const par = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    privada = par.privateKey;
    asPublica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  }
  const uaClave = await crypto.subtle.importKey('raw', uaPublica, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const compartido = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaClave }, privada, 256));

  const ikm = await hkdf(secreto, compartido, unir(texto('WebPush: info\0'), uaPublica, asPublica), 32);
  const sal = fijo ? deB64url(fijo.sal) : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sal, ikm, texto('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sal, ikm, texto('Content-Encoding: nonce\0'), 12);

  const claveAes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // Un solo registro: el contenido y el 2 que marca el último.
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, claveAes, unir(contenido, new Uint8Array([2]))));
  const tamRegistro = new Uint8Array([0, 0, 0x10, 0]); // 4096
  return unir(sal, tamRegistro, new Uint8Array([asPublica.length]), asPublica, cifrado);
}

/** Claves nuevas para firmar (se crean una vez y se guardan en Supabase). */
export async function nuevasClavesVapid(): Promise<ClavesVapid> {
  const par = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const publica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  const privada = await crypto.subtle.exportKey('jwk', par.privateKey);
  return { publica: b64url(publica), privada };
}

/**
 * La firma de la app para el servicio que entrega (VAPID): vale una hora y
 * dice quién envía (la dirección de la app, sin emails).
 */
export async function cabeceraVapid(endpoint: string, claves: ClavesVapid, asunto: string, ahora = Date.now()): Promise<string> {
  const json = (o: object) => b64url(texto(JSON.stringify(o)));
  const firmado = `${json({ typ: 'JWT', alg: 'ES256' })}.${json({ aud: new URL(endpoint).origin, exp: Math.floor(ahora / 1000) + 3600, sub: asunto })}`;
  const { key_ops: _usos, ...jwk } = claves.privada;
  const clave = await crypto.subtle.importKey('jwk', { ...jwk, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const firma = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, clave, texto(firmado)));
  return `vapid t=${firmado}.${b64url(firma)}, k=${claves.publica}`;
}

/** Envía una notificación. Devuelve el código del servicio (201: entregada; 404 o 410: ese dispositivo ya no existe). */
export async function enviarPush(
  sus: Suscripcion,
  carga: unknown,
  claves: ClavesVapid,
  asunto: string,
  opciones: { ttl: number; urgente: boolean },
): Promise<{ estado: number; detalle: string }> {
  const cuerpo = await cifrar(texto(JSON.stringify(carga)), sus);
  const r = await fetch(sus.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await cabeceraVapid(sus.endpoint, claves, asunto),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(Math.max(60, Math.round(opciones.ttl))),
      Urgency: opciones.urgente ? 'high' : 'normal',
    },
    body: cuerpo,
  });
  const detalle = r.ok ? '' : (await r.text().catch(() => '')).slice(0, 300);
  if (r.ok) await r.body?.cancel().catch(() => {});
  return { estado: r.status, detalle };
}
