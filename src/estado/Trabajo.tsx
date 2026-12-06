import { createContext, useContext, useState, type ReactNode } from 'react';
import type { FechaISO, Id, Mes } from '../modelo/tipos';
import { mesActual } from '../logica/fechas';

/**
 * Estado de la sesión de trabajo, compartido entre pantallas:
 * - el mes que se está planificando (se mantiene al cambiar de pantalla);
 * - la ficha abierta (pieza o evento), que puede abrirse desde cualquier sitio;
 * - la pieza que se está moviendo (ventana «Mover»);
 * - la grabación recién hecha (ventana «¿Qué habéis grabado?»).
 */
type EventoAbierto = { id: Id } | { nuevo: { fecha: FechaISO; clienteId: Id | null } } | null;

interface Valor {
  mes: Mes;
  setMes(m: Mes): void;
  piezaAbierta: Id | null;
  abrirPieza(id: Id | null): void;
  eventoAbierto: EventoAbierto;
  abrirEvento(e: EventoAbierto): void;
  piezaMoviendo: Id | null;
  moverPieza(id: Id | null): void;
  grabacionHecha: Id | null;
  revisarGrabacion(id: Id | null): void;
}

const Contexto = createContext<Valor | null>(null);
const CLAVE_MES = 'saomen:sesion:mes';

export function TrabajoProvider({ children }: { children: ReactNode }) {
  const [mes, setMesEstado] = useState<Mes>(() => sessionStorage.getItem(CLAVE_MES) ?? mesActual());
  const [piezaAbierta, abrirPieza] = useState<Id | null>(null);
  const [eventoAbierto, abrirEvento] = useState<EventoAbierto>(null);
  const [piezaMoviendo, moverPieza] = useState<Id | null>(null);
  const [grabacionHecha, revisarGrabacion] = useState<Id | null>(null);
  const setMes = (m: Mes) => {
    sessionStorage.setItem(CLAVE_MES, m);
    setMesEstado(m);
  };
  return (
    <Contexto.Provider
      value={{ mes, setMes, piezaAbierta, abrirPieza, eventoAbierto, abrirEvento, piezaMoviendo, moverPieza, grabacionHecha, revisarGrabacion }}
    >
      {children}
    </Contexto.Provider>
  );
}

export function useTrabajo(): Valor {
  const v = useContext(Contexto);
  if (!v) throw new Error('useTrabajo debe usarse dentro de <TrabajoProvider>');
  return v;
}
