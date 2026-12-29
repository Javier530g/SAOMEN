import { describe, expect, it } from 'vitest';
import {
  AJUSTES_AVISOS,
  ajustesAvisos,
  avisosDeEjemplo,
  avisosQueTocan,
  citasDe,
  relojMadrid,
  relojMadridSinIntl,
  type AjustesAvisos,
  type Cita,
  type Fila,
} from '../../supabase/functions/avisos/programar';
import { b64url, cabeceraVapid, cifrar, deB64url, nuevasClavesVapid, unir, type Bytes } from '../../supabase/functions/avisos/webpush';

// ---------- Cifrado y firma (lo que llega al iPhone tiene que poder leerse) ----------

describe('Web Push: cifrado (RFC 8291)', () => {
  // Apéndice A del RFC 8291.
  const rfc = {
    texto: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
    asPrivada: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
    asPublica: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
    uaPublica: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    secreto: 'BTBZMqHH6r4Tts7J_aSIgg',
    sal: 'DGv6ra1nlYgDCS1FRnbzlw',
    cabecera: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
    cifrado: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ',
  };

  it('da exactamente lo del ejemplo del RFC', async () => {
    const res = await cifrar(deB64url(rfc.texto), { p256dh: rfc.uaPublica, auth: rfc.secreto }, { privada: rfc.asPrivada, publica: rfc.asPublica, sal: rfc.sal });
    expect(b64url(res)).toBe(b64url(unir(deB64url(rfc.cabecera), deB64url(rfc.cifrado))));
  });

  it('con una clave de un solo uso, el dispositivo lo puede descifrar', async () => {
    // El «dispositivo»: su par de claves y su secreto.
    const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    const uaPublica = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey));
    const secreto = crypto.getRandomValues(new Uint8Array(16));
    const mensaje = JSON.stringify({ titulo: 'Grabación · Bar Nou', cuerpo: 'Mañana a las 10:00 · ñ €' });
    const cuerpo = await cifrar(new TextEncoder().encode(mensaje) as Bytes, { p256dh: b64url(uaPublica), auth: b64url(secreto) });

    // Descifrar como lo haría el navegador.
    const sal = cuerpo.slice(0, 16);
    expect([...cuerpo.slice(16, 20)]).toEqual([0, 0, 0x10, 0]);
    const largo = cuerpo[20];
    const asPublica = cuerpo.slice(21, 21 + largo);
    const datos = cuerpo.slice(21 + largo);
    const hkdf = async (s: Bytes, ikm: Bytes, info: Bytes, n: number) =>
      new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
    const t = (s: string) => unir(new TextEncoder().encode(s));
    const asClave = await crypto.subtle.importKey('raw', asPublica, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const compartido = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asClave }, ua.privateKey, 256));
    const ikm = await hkdf(secreto, compartido, unir(t('WebPush: info\0'), uaPublica, asPublica), 32);
    const cek = await hkdf(sal, ikm, t('Content-Encoding: aes128gcm\0'), 16);
    const nonce = await hkdf(sal, ikm, t('Content-Encoding: nonce\0'), 12);
    const claro = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), datos));
    expect(claro.at(-1)).toBe(2);
    expect(new TextDecoder().decode(claro.slice(0, -1))).toBe(mensaje);
  });

  it('rechaza una clave de dispositivo que no vale', async () => {
    await expect(cifrar(unir(new Uint8Array([1])), { p256dh: 'AAAA', auth: b64url(new Uint8Array(16)) })).rejects.toThrow();
  });
});

describe('Web Push: firma de la app (VAPID)', () => {
  it('firma bien, para el servicio que entrega y durante una hora', async () => {
    const claves = await nuevasClavesVapid();
    expect(deB64url(claves.publica)).toHaveLength(65);
    const ahora = Date.UTC(2026, 11, 29, 18, 0);
    const cab = await cabeceraVapid('https://web.push.apple.com/QWxndW5vIGRpc3Bvc2l0aXZv', claves, 'https://javier530g.github.io/SAOMEN/', ahora);
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(cab);
    expect(m).not.toBeNull();
    const [, h, p, firma, k] = m!;
    expect(k).toBe(claves.publica);
    expect(JSON.parse(new TextDecoder().decode(deB64url(h)))).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(JSON.parse(new TextDecoder().decode(deB64url(p)))).toEqual({
      aud: 'https://web.push.apple.com',
      exp: Math.floor(ahora / 1000) + 3600,
      sub: 'https://javier530g.github.io/SAOMEN/',
    });
    const publica = await crypto.subtle.importKey('raw', deB64url(claves.publica), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publica, deB64url(firma), unir(new TextEncoder().encode(`${h}.${p}`)));
    expect(ok).toBe(true);
  });

  it('sirve también con la clave guardada en JSON (como sale de Supabase)', async () => {
    const claves = await nuevasClavesVapid();
    const guardadas = JSON.parse(JSON.stringify(claves));
    await expect(cabeceraVapid('https://fcm.googleapis.com/fcm/send/abc', guardadas, 'https://javier530g.github.io/SAOMEN/')).resolves.toMatch(/^vapid t=/);
  });
});

// ---------- Cuándo toca cada aviso ----------

/** Un instante a una hora de Madrid (invierno: UTC+1; verano: UTC+2). */
const madrid = (fecha: string, hora: string, verano = false) => new Date(`${fecha}T${hora}:00${verano ? '+02:00' : '+01:00'}`);

const cita = (c: Partial<Cita> = {}): Cita => ({
  parte: 'redes',
  id: 'e1',
  tipo: 'grabacion',
  titulo: 'Reels de Navidad',
  fecha: '2026-12-30',
  hora: '10:00',
  hecho: false,
  responsable: null,
  cliente: 'Bar Nou',
  proyecto: null,
  ...c,
});
const equipo = new Map([
  ['lara', 'Lara'],
  ['javi', 'Javier'],
]);
const tocan = (citas: Cita[], ahora: Date, aj: Partial<AjustesAvisos> = {}) => avisosQueTocan(citas, { ...AJUSTES_AVISOS, ...aj }, ahora, equipo);

describe('Avisos: la hora de Madrid', () => {
  it('cuenta el cambio de hora', () => {
    const dia = (f: string) => Math.round(Date.parse(`${f}T00:00:00Z`) / 86_400_000) * 1440;
    expect(relojMadrid(new Date('2026-12-29T18:00:00Z'))).toBe(dia('2026-12-29') + 19 * 60);
    expect(relojMadrid(new Date('2026-07-01T17:00:00Z'))).toBe(dia('2026-07-01') + 19 * 60);
    expect(relojMadrid(new Date('2026-12-29T23:30:00Z'))).toBe(dia('2026-12-30') + 30);
  });
});

describe('Avisos: cuándo tocan', () => {
  it('la tarde antes, de 19:00 a 22:00', () => {
    expect(tocan([cita()], madrid('2026-12-29', '18:59'))).toEqual([]);
    const [a] = tocan([cita()], madrid('2026-12-29', '19:00'));
    expect(a.titulo).toBe('Grabación · Bar Nou');
    expect(a.cuerpo).toBe('Mañana a las 10:00 · Reels de Navidad');
    expect(a.clave).toBe('redes:e1:tarde-antes:2026-12-30:10:00');
    expect(a.ruta).toBe('/calendario?evento=e1');
    expect(a.ttl).toBe(3 * 3600);
    expect(tocan([cita()], madrid('2026-12-29', '21:59'))).toHaveLength(1);
    expect(tocan([cita()], madrid('2026-12-29', '22:00'))).toEqual([]);
  });

  it('el mismo día, el rato elegido antes de la hora y hasta que empieza', () => {
    expect(tocan([cita()], madrid('2026-12-30', '08:59'))).toEqual([]);
    const [a] = tocan([cita()], madrid('2026-12-30', '09:00'));
    expect(a.cuerpo).toBe('Hoy a las 10:00 (en 1 h) · Reels de Navidad');
    expect(a.clave).toBe('redes:e1:mismo-dia:2026-12-30:10:00');
    expect(a.urgente).toBe(true);
    expect(a.ttl).toBe(3600);
    expect(tocan([cita()], madrid('2026-12-30', '09:35'))[0].cuerpo).toBe('Hoy a las 10:00 (en 25 min) · Reels de Navidad');
    expect(tocan([cita()], madrid('2026-12-30', '10:00'))).toEqual([]);
    expect(tocan([cita()], madrid('2026-12-30', '09:20'), { antes: 30 })).toEqual([]);
    expect(tocan([cita()], madrid('2026-12-30', '08:00'), { antes: 120 })[0].cuerpo).toBe('Hoy a las 10:00 (en 2 h) · Reels de Navidad');
    expect(tocan([cita()], madrid('2026-12-30', '08:30'), { antes: 120 })[0].cuerpo).toBe('Hoy a las 10:00 (en 1 h 30 min) · Reels de Navidad');
  });

  it('pasada la medianoche: «Mañana a las 0:30»', () => {
    const [a] = tocan([cita({ hora: '00:30' })], madrid('2026-12-29', '23:45'));
    expect(a.cuerpo).toBe('Mañana a las 0:30 (en 45 min) · Reels de Navidad');
  });

  it('sin hora: la tarde antes y el mismo día de 9:00 a 21:00', () => {
    const c = cita({ hora: null, tipo: 'entrega', titulo: '' });
    expect(tocan([c], madrid('2026-12-29', '19:30'))[0].cuerpo).toBe('Mañana');
    expect(tocan([c], madrid('2026-12-30', '08:59'))).toEqual([]);
    const [a] = tocan([c], madrid('2026-12-30', '09:00'));
    expect(a.titulo).toBe('Entrega · Bar Nou');
    expect(a.cuerpo).toBe('Hoy');
    expect(a.clave).toBe('redes:e1:mismo-dia:2026-12-30:');
    expect(tocan([c], madrid('2026-12-30', '21:00'))).toEqual([]);
  });

  it('con el cambio de hora de primavera', () => {
    // 28 de marzo de 2027: a las 2:00 pasan a ser las 3:00.
    const c = cita({ fecha: '2027-03-28' });
    expect(tocan([c], madrid('2027-03-28', '09:00', true))[0].cuerpo).toBe('Hoy a las 10:00 (en 1 h) · Reels de Navidad');
    expect(tocan([c], madrid('2027-03-27', '19:00'))).toHaveLength(1);
  });

  it('lo hecho, lo de otros días y lo apagado no avisa', () => {
    expect(tocan([cita({ hecho: true })], madrid('2026-12-29', '19:00'))).toEqual([]);
    expect(tocan([cita({ fecha: '2026-12-31' })], madrid('2026-12-29', '19:00'))).toEqual([]);
    expect(tocan([cita({ fecha: '2026-12-28' })], madrid('2026-12-29', '09:00'))).toEqual([]);
    expect(tocan([cita()], madrid('2026-12-29', '19:00'), { diaAntes: false })).toEqual([]);
    expect(tocan([cita()], madrid('2026-12-30', '09:30'), { mismoDia: false })).toEqual([]);
    expect(tocan([cita()], madrid('2026-12-29', '19:00'), { redes: false })).toEqual([]);
    expect(tocan([cita({ parte: 'web' })], madrid('2026-12-29', '19:00'), { web: false })).toEqual([]);
    expect(tocan([cita({ parte: 'web' })], madrid('2026-12-29', '19:00'), { redes: false })).toHaveLength(1);
  });

  it('«solo lo mío»: lo suyo y lo que no es de nadie', () => {
    const citas = [cita({ id: 'a', responsable: 'lara' }), cita({ id: 'b', responsable: 'javi' }), cita({ id: 'c', responsable: null })];
    expect(tocan(citas, madrid('2026-12-29', '19:00'), { quien: 'lara' }).map((a) => a.clave.split(':')[1])).toEqual(['a', 'c']);
    expect(tocan(citas, madrid('2026-12-29', '19:00'))).toHaveLength(3);
  });

  it('si cambian la hora o el día, la clave cambia (y se vuelve a avisar)', () => {
    const [a] = tocan([cita()], madrid('2026-12-30', '09:30'));
    const [b] = tocan([cita({ hora: '10:15' })], madrid('2026-12-30', '09:30'));
    expect(a.clave).not.toBe(b.clave);
    expect(a.etiqueta).toBe(b.etiqueta);
  });

  it('los textos: quién lo lleva, «otro», web con su proyecto', () => {
    expect(tocan([cita({ responsable: 'lara' })], madrid('2026-12-29', '19:00'))[0].cuerpo).toBe('Mañana a las 10:00 · Reels de Navidad · Lo lleva Lara');
    const otro = tocan([cita({ tipo: 'otro', titulo: 'Llamar al fotógrafo', cliente: null })], madrid('2026-12-29', '19:00'))[0];
    expect(otro.titulo).toBe('Llamar al fotógrafo');
    expect(otro.cuerpo).toBe('Mañana a las 10:00');
    expect(tocan([cita({ tipo: 'otro', titulo: '' })], madrid('2026-12-29', '19:00'))[0].titulo).toBe('Recordatorio · Bar Nou');
    const web = tocan([cita({ parte: 'web', tipo: 'revision', titulo: '', cliente: 'Joyería Mabel', proyecto: 'Tienda online' })], madrid('2026-12-29', '19:00'))[0];
    expect(web.titulo).toBe('Revisión · Joyería Mabel');
    expect(web.cuerpo).toBe('Mañana a las 10:00 · Tienda online');
    expect(web.ruta).toBe('/web/calendario?fecha=e1');
    expect(web.clave).toBe('web:e1:tarde-antes:2026-12-30:10:00');
    const conTitulo = tocan([cita({ parte: 'web', tipo: 'entrega', titulo: 'Entrega final', proyecto: 'Tienda online' })], madrid('2026-12-29', '19:00'))[0];
    expect(conTitulo.cuerpo).toBe('Mañana a las 10:00 · Entrega final (Tienda online)');
  });
});

describe('Avisos: datos de Supabase', () => {
  it('lee las citas de los dos calendarios con sus nombres', () => {
    const filas: Fila[] = [
      { coleccion: 'clientes', id: 'r1', datos: { nombreComercial: 'Bar Nou' } },
      { coleccion: 'clientesWeb', id: 'w1', datos: { nombre: 'Joyería Mabel' } },
      { coleccion: 'proyectos', id: 'p1', datos: { nombre: 'Tienda online' } },
      { coleccion: 'config', id: 'ajustes', datos: { equipo: [{ id: 'lara', nombre: 'Lara' }] } },
      { coleccion: 'eventos', id: 'e1', datos: { clienteId: 'r1', tipo: 'grabacion', titulo: ' Reels ', fecha: '2026-12-30', hora: '10:00', hecho: false, responsable: 'lara' } },
      { coleccion: 'fechasWeb', id: 'f1', datos: { clienteId: 'w1', proyectoId: 'p1', tipo: 'entrega', titulo: '', fecha: '2026-12-30', hora: null, hecho: true, responsable: null } },
      { coleccion: 'eventos', id: 'malo', datos: { tipo: 'reunion', fecha: '30/12/2026' } },
      { coleccion: 'eventos', id: 'e2', datos: { clienteId: 'borrado', tipo: 'reunion', fecha: '2026-12-30', hora: '9:00' } },
    ];
    const { citas, equipo: eq } = citasDe(filas);
    expect(eq.get('lara')).toBe('Lara');
    expect(citas).toEqual([
      { parte: 'redes', id: 'e1', tipo: 'grabacion', titulo: 'Reels', fecha: '2026-12-30', hora: '10:00', hecho: false, responsable: 'lara', cliente: 'Bar Nou', proyecto: null },
      { parte: 'web', id: 'f1', tipo: 'entrega', titulo: '', fecha: '2026-12-30', hora: null, hecho: true, responsable: null, cliente: 'Joyería Mabel', proyecto: 'Tienda online' },
      { parte: 'redes', id: 'e2', tipo: 'reunion', titulo: '', fecha: '2026-12-30', hora: null, hecho: false, responsable: null, cliente: null, proyecto: null },
    ]);
  });

  it('los ajustes guardados: lo que falte o no valga, como viene de serie', () => {
    expect(ajustesAvisos(null)).toEqual(AJUSTES_AVISOS);
    expect(ajustesAvisos({ diaAntes: false, antes: 45, quien: '', web: 'no' })).toEqual({ ...AJUSTES_AVISOS, diaAntes: false });
    expect(ajustesAvisos({ antes: 120, quien: 'lara' })).toEqual({ ...AJUSTES_AVISOS, antes: 120, quien: 'lara' });
  });
});

describe('Avisos: la vista previa de Ajustes', () => {
  const ejemplo = (c: Partial<Cita> = {}, aj: Partial<AjustesAvisos> = {}) => avisosDeEjemplo(cita(c), { ...AJUSTES_AVISOS, ...aj }, equipo);

  it('dice lo mismo que los avisos de verdad, a su hora', () => {
    const [tarde, mismo] = ejemplo();
    expect(tarde).toEqual({ cuando: 'La tarde antes · 19:00', titulo: 'Grabación · Bar Nou', cuerpo: tocan([cita()], madrid('2026-12-29', '19:00'))[0].cuerpo });
    expect(mismo).toEqual({ cuando: 'El mismo día · 9:00', titulo: 'Grabación · Bar Nou', cuerpo: tocan([cita()], madrid('2026-12-30', '09:00'))[0].cuerpo });
    expect(ejemplo({}, { antes: 30 })[1]).toEqual({ cuando: 'El mismo día · 9:30', titulo: 'Grabación · Bar Nou', cuerpo: tocan([cita()], madrid('2026-12-30', '09:30'), { antes: 30 })[0].cuerpo });
  });

  it('sin hora, a las 9:00; y solo lo que esté encendido', () => {
    expect(ejemplo({ hora: null })).toEqual([
      { cuando: 'La tarde antes · 19:00', titulo: 'Grabación · Bar Nou', cuerpo: 'Mañana · Reels de Navidad' },
      { cuando: 'El mismo día · 9:00', titulo: 'Grabación · Bar Nou', cuerpo: 'Hoy · Reels de Navidad' },
    ]);
    expect(ejemplo({}, { diaAntes: false })).toHaveLength(1);
    expect(ejemplo({}, { diaAntes: false, mismoDia: false })).toEqual([]);
  });

  it('a primera hora: el aviso llega la noche antes', () => {
    expect(ejemplo({ hora: '00:30' }, { antes: 60 })[1]).toEqual({ cuando: 'La noche antes · 23:30', titulo: 'Grabación · Bar Nou', cuerpo: 'Mañana a las 0:30 (en 1 h) · Reels de Navidad' });
    expect(ejemplo({ hora: '09:30' })[0].cuerpo).toBe('Mañana a las 9:30 · Reels de Navidad');
  });
});

describe('Avisos: la hora de Madrid sin Intl', () => {
  it('da lo mismo que Intl cada hora de 2026 a 2028 (con los cambios de hora)', () => {
    const desde = Date.UTC(2026, 0, 1);
    const hasta = Date.UTC(2029, 0, 1);
    for (let t = desde; t < hasta; t += 3_600_000 + 60_000 * 7) {
      const d = new Date(t);
      expect(relojMadridSinIntl(d), d.toISOString()).toBe(relojMadrid(d));
    }
    // Justo en los cambios: 28 mar 2027 1:00 UTC y 31 oct 2027 1:00 UTC.
    for (const iso of ['2027-03-28T00:59:00Z', '2027-03-28T01:00:00Z', '2027-10-31T00:59:00Z', '2027-10-31T01:00:00Z']) {
      expect(relojMadridSinIntl(new Date(iso)), iso).toBe(relojMadrid(new Date(iso)));
    }
  });
});
