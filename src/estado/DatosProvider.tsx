import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Ajustes, Cliente, DatosApp, EstadoMes, Evento, Id, Mes, MesCliente, Pieza, Plan } from '../modelo/tipos';
import { crearRepositorio, type Repositorio } from '../datos';
import { ahora, upsert, upsertVarios } from '../logica/util';
import { useAviso } from '../componentes/Avisos';

/**
 * Estado global de la app. Carga todo al arrancar (son pocos datos) y cada
 * acción actualiza la pantalla al momento y guarda en el repositorio.
 */
interface Acciones {
  guardarPlan(p: Plan): void;
  eliminarPlan(id: Id): void;
  guardarCliente(c: Cliente): void;
  eliminarCliente(id: Id): void;
  guardarPieza(p: Pieza): void;
  guardarPiezas(ps: Pieza[]): void;
  eliminarPiezas(ids: Id[]): void;
  cambiarEstadoMes(clienteId: Id, mes: Mes, estado: EstadoMes): void;
  guardarNotasMes(clienteId: Id, mes: Mes, notas: string): void;
  guardarEvento(e: Evento): void;
  eliminarEvento(id: Id): void;
  guardarAjustes(a: Ajustes): void;
  reemplazarTodo(d: DatosApp): Promise<void>;
}

interface Valor {
  datos: DatosApp;
  acciones: Acciones;
}

const Contexto = createContext<Valor | null>(null);

export function DatosProvider({ children, repositorio }: { children: ReactNode; repositorio?: Repositorio }) {
  const repo = useMemo(() => repositorio ?? crearRepositorio(), [repositorio]);
  const [datos, setDatos] = useState<DatosApp | null>(null);
  const datosRef = useRef<DatosApp | null>(null);
  datosRef.current = datos;
  const aviso = useAviso();

  const [sinCarga, setSinCarga] = useState(false);
  const recargar = useCallback(async () => {
    try {
      setDatos(await repo.cargarTodo());
      setSinCarga(false);
    } catch (e) {
      // Solo pasa la primera vez en un dispositivo y sin conexión: no hay nada que enseñar.
      console.error(e);
      if (!datosRef.current) setSinCarga(true);
    }
  }, [repo]);

  useEffect(() => {
    recargar();
    return repo.suscribir(recargar);
  }, [repo, recargar]);

  const acciones = useMemo<Acciones>(() => {
    const persistir = (p: Promise<unknown>) =>
      p.catch((e) => {
        console.error(e);
        aviso('No se ha podido guardar. Revisa el espacio del navegador.', 'error');
      });
    const cambiar = (f: (d: DatosApp) => DatosApp) => setDatos((d) => (d ? f(d) : d));
    const mesExistente = (clienteId: Id, mes: Mes): MesCliente =>
      datosRef.current?.meses.find((m) => m.clienteId === clienteId && m.mes === mes) ?? {
        id: `${clienteId}_${mes}`,
        clienteId,
        mes,
        estado: 'borrador',
        notas: '',
      };
    const guardarMes = (m: MesCliente) => {
      cambiar((d) => ({ ...d, meses: upsert(d.meses, m) }));
      persistir(repo.meses.guardar(m));
    };

    return {
      guardarPlan(p) {
        cambiar((d) => ({ ...d, planes: upsert(d.planes, p) }));
        persistir(repo.planes.guardar(p));
      },
      eliminarPlan(id) {
        cambiar((d) => ({ ...d, planes: d.planes.filter((p) => p.id !== id) }));
        persistir(repo.planes.eliminar(id));
      },
      guardarCliente(c) {
        cambiar((d) => ({ ...d, clientes: upsert(d.clientes, c) }));
        persistir(repo.clientes.guardar(c));
      },
      eliminarCliente(id) {
        const d = datosRef.current;
        if (!d) return;
        const piezas = d.piezas.filter((p) => p.clienteId === id).map((p) => p.id);
        const meses = d.meses.filter((m) => m.clienteId === id).map((m) => m.id);
        const eventos = d.eventos.filter((e) => e.clienteId === id).map((e) => e.id);
        cambiar((d) => ({
          ...d,
          clientes: d.clientes.filter((c) => c.id !== id),
          piezas: d.piezas.filter((p) => p.clienteId !== id),
          meses: d.meses.filter((m) => m.clienteId !== id),
          eventos: d.eventos.filter((e) => e.clienteId !== id),
        }));
        persistir(
          Promise.all([
            repo.clientes.eliminar(id),
            repo.piezas.eliminarVarios(piezas),
            repo.meses.eliminarVarios(meses),
            repo.eventos.eliminarVarios(eventos),
          ]),
        );
      },
      guardarPieza(p) {
        const q = { ...p, actualizadoEn: ahora() };
        cambiar((d) => ({ ...d, piezas: upsert(d.piezas, q) }));
        persistir(repo.piezas.guardar(q));
      },
      guardarPiezas(ps) {
        const t = ahora();
        const qs = ps.map((p) => ({ ...p, actualizadoEn: t }));
        cambiar((d) => ({ ...d, piezas: upsertVarios(d.piezas, qs) }));
        persistir(repo.piezas.guardarVarios(qs));
      },
      eliminarPiezas(ids) {
        const fuera = new Set(ids);
        cambiar((d) => ({ ...d, piezas: d.piezas.filter((p) => !fuera.has(p.id)) }));
        persistir(repo.piezas.eliminarVarios(ids));
      },
      cambiarEstadoMes(clienteId, mes, estado) {
        guardarMes({ ...mesExistente(clienteId, mes), estado });
      },
      guardarNotasMes(clienteId, mes, notas) {
        guardarMes({ ...mesExistente(clienteId, mes), notas });
      },
      guardarEvento(e) {
        cambiar((d) => ({ ...d, eventos: upsert(d.eventos, e) }));
        persistir(repo.eventos.guardar(e));
      },
      eliminarEvento(id) {
        cambiar((d) => ({ ...d, eventos: d.eventos.filter((e) => e.id !== id) }));
        persistir(repo.eventos.eliminar(id));
      },
      guardarAjustes(a) {
        cambiar((d) => ({ ...d, ajustes: a }));
        persistir(repo.guardarAjustes(a));
      },
      async reemplazarTodo(nuevos) {
        await repo.reemplazarTodo(nuevos);
        await recargar();
      },
    };
  }, [repo, recargar, aviso]);

  if (!datos && sinCarga) {
    return (
      <div className="cargando cargando-error">
        <p>No hay conexión y este dispositivo todavía no tiene los datos guardados.</p>
        <p className="tenue pequeno">La primera vez hace falta internet; después la app funciona también sin cobertura.</p>
        <button className="boton boton-primario" onClick={() => location.reload()}>
          Reintentar
        </button>
      </div>
    );
  }
  if (!datos) return <div className="cargando">Cargando…</div>;
  return <Contexto.Provider value={{ datos, acciones }}>{children}</Contexto.Provider>;
}

export function useDatos(): Valor {
  const v = useContext(Contexto);
  if (!v) throw new Error('useDatos debe usarse dentro de <DatosProvider>');
  return v;
}

/** Atajos de uso frecuente. */
export function useClientesPorId() {
  const { datos } = useDatos();
  return useMemo(() => new Map(datos.clientes.map((c) => [c.id, c])), [datos.clientes]);
}
