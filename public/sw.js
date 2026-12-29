/*
 * Saó · service worker: solo para los avisos (notificaciones).
 *
 * No guarda la app ni se mete en nada de lo que se descarga: todo sigue
 * yendo a internet como siempre. Solo enseña los avisos que envía Supabase
 * y, al tocar uno, abre la app donde toca (la cita en su calendario).
 */

const CACHE = 'saomen-avisos';
/** Lo que hay que abrir, por si la app tarda en abrirse o se abre en su inicio. */
const PENDIENTE = new URL('aviso-pendiente', self.registration.scope).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let datos = {};
  try {
    datos = e.data ? e.data.json() : {};
  } catch {
    datos = { cuerpo: e.data ? e.data.text() : '' };
  }
  const opciones = {
    body: datos.cuerpo || '',
    icon: 'icono-app-192.png',
    lang: 'es',
    data: { ruta: typeof datos.ruta === 'string' ? datos.ruta : '/' },
  };
  // El aviso nuevo de una cita sustituye al anterior (y vuelve a sonar).
  if (datos.etiqueta) Object.assign(opciones, { tag: datos.etiqueta, renotify: true });
  e.waitUntil(self.registration.showNotification(datos.titulo || 'Saó', opciones));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const ruta = (e.notification.data && e.notification.data.ruta) || '/';
  e.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE);
        await cache.put(PENDIENTE, new Response(JSON.stringify({ ruta, cuando: Date.now() }), { headers: { 'Content-Type': 'application/json' } }));
      } catch {
        // Sin caché: la app se abre por la dirección (más abajo).
      }
      const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const abierta = ventanas.find((v) => v.url.startsWith(self.registration.scope));
      if (abierta) {
        abierta.postMessage({ tipo: 'abrir-aviso', ruta });
        try {
          await abierta.focus();
        } catch {
          // Algunos navegadores no dejan traerla delante: la app lo abrirá al volver a ella.
        }
        return;
      }
      if (self.clients.openWindow) await self.clients.openWindow(new URL('./#' + ruta, self.registration.scope).href);
    })(),
  );
});
