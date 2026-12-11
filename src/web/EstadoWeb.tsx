import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { FechaWeb, Id, RegistroTiempo } from '../modelo/tipos';
import { minutosCrono } from '../logica/web';

/**
 * Estado de la parte web compartido entre pantallas: la ficha de fecha y la
 * ventana de «Apuntar tiempo» (se abren desde cualquier sitio) y el
 * cronómetro, que se guarda en el dispositivo para que siga contando aunque
 * se cierre la app.
 */
export type FechaAbierta = { id: Id } | { nueva: Partial<FechaWeb> } | null;
export type TiempoAbierto = { id: Id } | { nuevo: Partial<RegistroTiempo>; desdeCrono?: boolean } | null;

export interface Crono {
  /** Hora de inicio (ms). */
  inicio: number;
  clienteId: Id | null;
  proyectoId: Id | null;
}

interface Valor {
  fechaAbierta: FechaAbierta;
  abrirFecha(f: FechaAbierta): void;
  tiempoAbierto: TiempoAbierto;
  apuntar(t: TiempoAbierto): void;
  crono: Crono | null;
  empezarCrono(para?: { clienteId?: Id | null; proyectoId?: Id | null }): void;
  /** Para el cronómetro y abre «Apuntar tiempo» con lo que ha contado. Sigue contando hasta que se apunte. */
  pararCrono(): void;
  descartarCrono(): void;
}

const Contexto = createContext<Valor | null>(null);
const CLAVE_CRONO = 'saomen:web:cronometro';

function leerCrono(): Crono | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_CRONO) ?? 'null') as Crono | null;
    return v && typeof v.inicio === 'number' ? v : null;
  } catch {
    return null;
  }
}

export function EstadoWebProvider({ children }: { children: ReactNode }) {
  const [fechaAbierta, abrirFecha] = useState<FechaAbierta>(null);
  const [tiempoAbierto, apuntar] = useState<TiempoAbierto>(null);
  const [crono, setCronoEstado] = useState<Crono | null>(leerCrono);

  const setCrono = useCallback((c: Crono | null) => {
    try {
      if (c) localStorage.setItem(CLAVE_CRONO, JSON.stringify(c));
      else localStorage.removeItem(CLAVE_CRONO);
    } catch {
      // Sin almacenamiento, el cronómetro dura mientras la app está abierta.
    }
    setCronoEstado(c);
  }, []);

  // Si se pone en marcha o se para en otra pestaña del mismo dispositivo.
  useEffect(() => {
    const f = (e: StorageEvent) => e.key === CLAVE_CRONO && setCronoEstado(leerCrono());
    window.addEventListener('storage', f);
    return () => window.removeEventListener('storage', f);
  }, []);

  const empezarCrono = useCallback(
    (para?: { clienteId?: Id | null; proyectoId?: Id | null }) =>
      setCrono({ inicio: Date.now(), clienteId: para?.clienteId ?? null, proyectoId: para?.proyectoId ?? null }),
    [setCrono],
  );
  const pararCrono = useCallback(() => {
    if (!crono) return;
    apuntar({
      nuevo: { clienteId: crono.clienteId ?? undefined, proyectoId: crono.proyectoId, minutos: minutosCrono(Date.now() - crono.inicio) },
      desdeCrono: true,
    });
  }, [crono]);
  const descartarCrono = useCallback(() => setCrono(null), [setCrono]);

  return (
    <Contexto.Provider value={{ fechaAbierta, abrirFecha, tiempoAbierto, apuntar, crono, empezarCrono, pararCrono, descartarCrono }}>
      {children}
    </Contexto.Provider>
  );
}

export function useWeb(): Valor {
  const v = useContext(Contexto);
  if (!v) throw new Error('useWeb debe usarse dentro de <EstadoWebProvider>');
  return v;
}
