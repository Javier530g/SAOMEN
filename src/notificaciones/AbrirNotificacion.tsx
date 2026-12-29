import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { useWeb } from '../web/EstadoWeb';
import { useAviso } from '../componentes/Avisos';
import { mesDeFecha } from '../logica/fechas';
import { olvidarRutaPendiente, revisarAlAbrir, rutaPendiente } from './notificaciones';
import { supabaseNotificaciones } from './cliente';

/**
 * Al tocar una notificación se abre su cita, en su calendario y en su día.
 * Llega de una de estas maneras, según cómo estuviera la app:
 * - abierta (aunque fuera en segundo plano): un mensaje del service worker;
 * - cerrada: la dirección con la que se abre (…#/calendario?evento=…) o, si el
 *   móvil la abre en su inicio, lo que el service worker dejó apuntado.
 *
 * Además, al abrir la app comprueba que las notificaciones siguen activas en
 * este dispositivo (y se lo recuerda a Supabase).
 */
export function AbrirNotificacion() {
  const navigate = useNavigate();
  const location = useLocation();
  const { datos } = useDatos();
  const { abrirEvento } = useTrabajo();
  const { abrirFecha } = useWeb();
  const aviso = useAviso();
  const ultima = useRef<{ ruta: string; en: number } | null>(null);

  const abrir = (ruta: string, reemplazar = false) => {
    // La misma notificación puede llegar por dos caminos a la vez.
    const ahora = Date.now();
    if (ultima.current?.ruta === ruta && ahora - ultima.current.en < 5000) return;
    ultima.current = { ruta, en: ahora };
    let url: URL;
    try {
      url = new URL(ruta, 'https://saomen.invalid');
    } catch {
      return;
    }
    const evento = url.searchParams.get('evento');
    const fecha = url.searchParams.get('fecha');
    if (url.pathname === '/calendario' && evento) {
      const e = datos.eventos.find((x) => x.id === evento);
      navigate('/calendario', { replace: reemplazar, state: e ? { mes: mesDeFecha(e.fecha), dia: e.fecha } : null });
      if (e) abrirEvento({ id: e.id });
      else aviso('Esa cita ya no está en el calendario');
    } else if (url.pathname === '/web/calendario' && fecha) {
      const f = datos.fechasWeb.find((x) => x.id === fecha);
      navigate('/web/calendario', { replace: reemplazar, state: f ? { mes: mesDeFecha(f.fecha), dia: f.fecha } : null });
      if (f) abrirFecha({ id: f.id });
      else aviso('Esa fecha ya no está en el calendario');
    } else navigate(url.pathname, { replace: reemplazar });
  };
  const abrirRef = useRef(abrir);
  useLayoutEffect(() => {
    abrirRef.current = abrir;
  });

  // Abierta con la dirección de la notificación.
  const { pathname, search } = location;
  useEffect(() => {
    const p = new URLSearchParams(search);
    if (!(pathname === '/calendario' && p.has('evento')) && !(pathname === '/web/calendario' && p.has('fecha'))) return;
    void olvidarRutaPendiente();
    abrirRef.current(pathname + search, true);
  }, [pathname, search]);

  // Con la app abierta: el mensaje del service worker.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const alMensaje = (e: MessageEvent) => {
      const d = e.data as { tipo?: unknown; ruta?: unknown } | null;
      if (d?.tipo !== 'abrir-aviso' || typeof d.ruta !== 'string') return;
      void olvidarRutaPendiente();
      abrirRef.current(d.ruta);
    };
    navigator.serviceWorker.addEventListener('message', alMensaje);
    navigator.serviceWorker.startMessages?.();
    return () => navigator.serviceWorker.removeEventListener('message', alMensaje);
  }, []);

  // Lo apuntado por el service worker: al abrir la app y al volver a ella.
  useEffect(() => {
    const mirar = () => {
      if (document.visibilityState === 'visible') void rutaPendiente().then((ruta) => ruta && abrirRef.current(ruta));
    };
    mirar();
    document.addEventListener('visibilitychange', mirar);
    return () => document.removeEventListener('visibilitychange', mirar);
  }, []);

  // ¿Siguen activas en este dispositivo?
  useEffect(() => {
    const sb = supabaseNotificaciones();
    if (!sb) return;
    revisarAlAbrir(sb).then(
      (r) => r === 'quitadas' && aviso('Las notificaciones se han desactivado: este dispositivo ya no las permite'),
      (e: unknown) => console.warn('Notificaciones:', e),
    );
  }, [aviso]);

  return null;
}
