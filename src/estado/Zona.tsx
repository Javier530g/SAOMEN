import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { conTransicion } from './transiciones';

/**
 * La app tiene dos partes: Redes (lo de siempre) y Web (clientes que
 * contratan una página web, una tienda online o una landing). Cada una tiene
 * su barra de pestañas; Notas y Ajustes son comunes y se ven con la barra de
 * la parte en la que se estaba.
 *
 * Al abrir la app se empieza en Redes, salvo que en Ajustes se haya elegido
 * Web en ese dispositivo.
 */
export type Zona = 'redes' | 'web';

export const INICIO_ZONA: Record<Zona, string> = { redes: '/', web: '/web' };

/** En qué parte está una ruta; null si es común (Notas, Ajustes). */
export function zonaDeRuta(ruta: string): Zona | null {
  if (ruta === '/web' || ruta.startsWith('/web/')) return 'web';
  if (/^\/(notas|ajustes)(\/|$)/.test(ruta)) return null;
  return 'redes';
}

const CLAVE_INICIO = 'saomen:zona-inicio';
const CLAVE_ULTIMA = 'saomen:sesion:zona';
const CLAVE_ARRANCADA = 'saomen:sesion:arrancada';

function leer(almacen: Storage, clave: string): string | null {
  try {
    return almacen.getItem(clave);
  } catch {
    return null;
  }
}
function escribir(almacen: Storage, clave: string, valor: string) {
  try {
    almacen.setItem(clave, valor);
  } catch {
    // Sin almacenamiento solo se pierde la preferencia.
  }
}

/**
 * Al abrir la app (no al recargar una pantalla), si en este dispositivo se
 * empieza en Web, se va a su resumen. Va antes de pintar nada, para que no
 * se vea Redes un momento.
 */
export function aplicarZonaDeInicio() {
  if (leer(sessionStorage, CLAVE_ARRANCADA)) return;
  escribir(sessionStorage, CLAVE_ARRANCADA, '1');
  const enInicio = ['', '#', '#/'].includes(location.hash);
  if (enInicio && leer(localStorage, CLAVE_INICIO) === 'web') location.replace('#/web');
}

/** Dónde se empieza al abrir la app en este dispositivo (Ajustes). */
export function useZonaDeInicio(): [Zona, (z: Zona) => void] {
  const [zona, setZona] = useState<Zona>(() => (leer(localStorage, CLAVE_INICIO) === 'web' ? 'web' : 'redes'));
  const cambiar = useCallback((z: Zona) => {
    escribir(localStorage, CLAVE_INICIO, z);
    setZona(z);
  }, []);
  return [zona, cambiar];
}

/** La parte en la que se está: la de la ruta o, en Notas y Ajustes, la última. */
export function useZona(): Zona {
  const { pathname } = useLocation();
  const deRuta = zonaDeRuta(pathname);
  const [ultima, setUltima] = useState<Zona>(() => (leer(sessionStorage, CLAVE_ULTIMA) === 'web' ? 'web' : 'redes'));
  if (deRuta && deRuta !== ultima) setUltima(deRuta);
  useEffect(() => {
    if (deRuta) escribir(sessionStorage, CLAVE_ULTIMA, deRuta);
  }, [deRuta]);
  return deRuta ?? ultima;
}

/** Pasar a la otra parte: a su primera pestaña, deslizando la pantalla hacia su lado. */
export function useCambiarZona() {
  const navigate = useNavigate();
  return useCallback(
    (z: Zona) => conTransicion(() => navigate(INICIO_ZONA[z]), z === 'web' ? 'adelante' : 'atras'),
    [navigate],
  );
}
