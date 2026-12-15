import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { conTransicion } from './transiciones';

/**
 * La app tiene tres partes: Redes (lo de siempre), Web (clientes que
 * contratan una página web, una tienda online o una landing) y Cobros (lo que
 * pagan los clientes de las dos). Cada una tiene su barra de pestañas; Notas
 * y Ajustes son comunes y se ven con la barra de la parte en la que se estaba.
 *
 * Al abrir la app se empieza en Redes, salvo que en Ajustes se haya elegido
 * otra parte en ese dispositivo.
 */
export type Zona = 'redes' | 'web' | 'cobros';

/** En el orden en que salen (para saber hacia qué lado se desliza la pantalla). */
export const ZONAS: Zona[] = ['redes', 'web', 'cobros'];

export const INICIO_ZONA: Record<Zona, string> = { redes: '/', web: '/web', cobros: '/cobros' };

const esZona = (v: string | null): v is Zona => ZONAS.includes(v as Zona);

/** En qué parte está una ruta; null si es común (Notas, Ajustes). */
export function zonaDeRuta(ruta: string): Zona | null {
  if (ruta === '/web' || ruta.startsWith('/web/')) return 'web';
  if (ruta === '/cobros' || ruta.startsWith('/cobros/')) return 'cobros';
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
  const inicio = leer(localStorage, CLAVE_INICIO);
  if (enInicio && esZona(inicio) && inicio !== 'redes') location.replace(`#${INICIO_ZONA[inicio]}`);
}

/** Dónde se empieza al abrir la app en este dispositivo (Ajustes). */
export function useZonaDeInicio(): [Zona, (z: Zona) => void] {
  const [zona, setZona] = useState<Zona>(() => {
    const v = leer(localStorage, CLAVE_INICIO);
    return esZona(v) ? v : 'redes';
  });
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
  const [ultima, setUltima] = useState<Zona>(() => {
    const v = leer(sessionStorage, CLAVE_ULTIMA);
    return esZona(v) ? v : 'redes';
  });
  if (deRuta && deRuta !== ultima) setUltima(deRuta);
  useEffect(() => {
    if (deRuta) escribir(sessionStorage, CLAVE_ULTIMA, deRuta);
  }, [deRuta]);
  return deRuta ?? ultima;
}

/** Pasar a otra parte: a su primera pestaña, deslizando la pantalla hacia su lado. */
export function useCambiarZona() {
  const navigate = useNavigate();
  const actual = useZona();
  return useCallback(
    (z: Zona) => conTransicion(() => navigate(INICIO_ZONA[z]), ZONAS.indexOf(z) > ZONAS.indexOf(actual) ? 'adelante' : 'atras'),
    [navigate, actual],
  );
}
