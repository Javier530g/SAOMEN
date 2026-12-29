import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Ajustes, Cliente, Cobro, CondicionesCobro, DatosApp, Evento, Extra, Id, Mes, MesCliente, Nota, Pieza, Plan, ProyectoWeb, TraspasoIva } from '../modelo/tipos';
import { crearRepositorio, type Repositorio } from '../datos';
import { COLECCIONES } from '../datos/Repositorio';
import { queFalta, totalFaltan } from '../datos/combinar';
import { ahora, upsert, upsertVarios } from '../logica/util';
import { useAviso } from '../componentes/Avisos';
import { hoyISO, sumarMeses } from '../logica/fechas';
import { alAceptarProyecto, alBorrarOrigen, alEntregarProyecto, idCobroPack, idCobroProyecto } from '../logica/cobros';
import { entregaDe } from '../logica/web';

/**
 * Estado global de la app. Carga lo reciente al arrancar (los meses antiguos,
 * al abrirlos) y cada acción actualiza la pantalla al momento y guarda en el
 * repositorio.
 */
interface Acciones {
  guardarPlan(p: Plan): void;
  eliminarPlan(id: Id): void;
  guardarCliente(c: Cliente): void;
  eliminarCliente(id: Id): Promise<void>;
  guardarPieza(p: Pieza): void;
  guardarPiezas(ps: Pieza[]): void;
  eliminarPiezas(ids: Id[]): void;
  guardarNotasMes(clienteId: Id, mes: Mes, notas: string): void;
  guardarEvento(e: Evento): void;
  eliminarEvento(id: Id): void;
  guardarAjustes(a: Ajustes): void;
  guardarNota(n: Nota): void;
  guardarNotas(ns: Nota[]): void;
  eliminarNotas(ids: Id[]): void;
  /** Parte web: guarda un registro de cualquiera de sus colecciones. */
  guardarWeb<C extends ColeccionWeb>(coleccion: C, item: DatosApp[C][number]): void;
  eliminarWeb(coleccion: ColeccionWeb, ids: Id[]): void;
  /** Borra un cliente web con sus proyectos, fechas, packs y tiempo apuntado. */
  eliminarClienteWeb(id: Id): void;
  /** Borra un proyecto con sus fechas; el tiempo apuntado se queda en el cliente, sin proyecto. */
  eliminarProyecto(id: Id): void;
  guardarCobro(c: Cobro): void;
  eliminarCobro(id: Id): void;
  /** Varios a la vez (para borrar o deshacer de golpe). */
  guardarCobros(cs: Cobro[]): void;
  eliminarCobros(ids: Id[]): void;
  /** Contenido extra de los clientes de redes (uno o varios a la vez). */
  guardarExtras(xs: Extra[]): void;
  eliminarExtras(ids: Id[]): void;
  /** Dinero pasado a la cuenta del IVA (uno o varios a la vez). */
  guardarTraspasosIva(ts: TraspasoIva[]): void;
  eliminarTraspasosIva(ids: Id[]): void;
  /** Cómo se le cobra normalmente a un cliente de Cobros (IVA y forma de pago). */
  guardarCondiciones(c: CondicionesCobro): void;
  reemplazarTodo(d: DatosApp): Promise<void>;
  /** Añade lo de `d` que no exista aún, sin borrar ni pisar nada. Devuelve cuánto ha añadido. */
  anadirQueFalte(d: DatosApp): Promise<number>;
}

interface Valor {
  datos: DatosApp;
  acciones: Acciones;
  /** ¿Están en `datos` las piezas de ese mes? (los meses antiguos se cargan al pedirlos) */
  mesListo(mes: Mes): boolean;
  pedirMes(mes: Mes): void;
  /** Todos los datos, también los meses antiguos (copia de seguridad, exportar). */
  datosCompletos(): Promise<DatosApp>;
}

export type ColeccionWeb = 'clientesWeb' | 'proyectos' | 'fechasWeb' | 'packs' | 'tiempos';
type Registro = { id: Id };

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
    // Los cambios que llegan seguidos (otra persona genera un mes) se agrupan en una sola recarga.
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const quitar = repo.suscribir(() => {
      clearTimeout(reloj);
      reloj = setTimeout(recargar, 40);
    });
    return () => {
      clearTimeout(reloj);
      quitar();
    };
  }, [repo, recargar]);

  const mesListo = useCallback((mes: Mes) => repo.mesCargado?.(mes) ?? true, [repo]);
  const pedirMes = useCallback(
    (mes: Mes) => {
      if (repo.cargarMes && !repo.mesCargado?.(mes)) repo.cargarMes(mes).catch((e) => console.error(e));
    },
    [repo],
  );
  const datosCompletos = useCallback(async () => {
    const d = datosRef.current;
    return repo.cargarCompleto ? repo.cargarCompleto() : d ?? repo.cargarTodo();
  }, [repo]);

  const acciones = useMemo<Acciones>(() => {
    const persistir = (p: Promise<unknown>) =>
      p.catch((e) => {
        console.error(e);
        aviso('No se ha podido guardar. Revisa el espacio del navegador.', 'error');
      });
    const cambiar = (f: (d: DatosApp) => DatosApp) => setDatos((d) => (d ? f(d) : d));
    /**
     * El cobro de un proyecto que cambia de estado. Al aceptar la propuesta,
     * lo que tocaba cobrar antes pasa a hoy (no se había retrasado: no estaba
     * aceptado). Al entregarlo sin fecha de entrega, lo de «al entregar» pasa a hoy.
     * Se llama antes de que la pantalla tenga el cambio: `datosRef` aún tiene el estado anterior.
     */
    const alCambiarProyecto = (p: ProyectoWeb) => {
      const d = datosRef.current;
      const antes = d?.proyectos.find((x) => x.id === p.id);
      const cobro = d?.cobros.find((c) => c.id === idCobroProyecto(p.id));
      if (!d || !antes || !cobro || antes.estado === p.estado) return;
      const hoy = hoyISO();
      let nuevo = cobro;
      if (antes.estado === 'propuesta') nuevo = alAceptarProyecto(nuevo, hoy);
      if (p.estado === 'entregado' && !entregaDe(p.id, d.fechasWeb)) nuevo = alEntregarProyecto(nuevo, hoy);
      if (nuevo === cobro) return;
      const q = { ...nuevo, actualizadoEn: ahora() };
      cambiar((d) => ({ ...d, cobros: upsert(d.cobros, q) }));
      persistir(repo.cobros.guardar(q));
    };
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
      async eliminarCliente(id) {
        // También lo de meses antiguos que no está cargado.
        const d = repo.cargarCompleto ? await repo.cargarCompleto() : datosRef.current;
        if (!d) return;
        const piezas = d.piezas.filter((p) => p.clienteId === id).map((p) => p.id);
        const meses = d.meses.filter((m) => m.clienteId === id).map((m) => m.id);
        const eventos = d.eventos.filter((e) => e.clienteId === id).map((e) => e.id);
        const deCliente = (c: Cobro) => c.parte === 'redes' && c.clienteId === id;
        const cobros = d.cobros.filter(deCliente).map((c) => c.id);
        const extras = d.extras.filter((x) => x.clienteId === id).map((x) => x.id);
        cambiar((d) => ({
          ...d,
          clientes: d.clientes.filter((c) => c.id !== id),
          extras: d.extras.filter((x) => x.clienteId !== id),
          piezas: d.piezas.filter((p) => p.clienteId !== id),
          meses: d.meses.filter((m) => m.clienteId !== id),
          eventos: d.eventos.filter((e) => e.clienteId !== id),
          cobros: d.cobros.filter((c) => !deCliente(c)),
        }));
        persistir(
          Promise.all([
            repo.clientes.eliminar(id),
            repo.piezas.eliminarVarios(piezas),
            repo.meses.eliminarVarios(meses),
            repo.eventos.eliminarVarios(eventos),
            repo.cobros.eliminarVarios(cobros),
            repo.extras.eliminarVarios(extras),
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
      guardarNota(n) {
        const m = { ...n, actualizadoEn: ahora() };
        cambiar((d) => ({ ...d, notas: upsert(d.notas, m) }));
        persistir(repo.notas.guardar(m));
      },
      guardarNotas(ns) {
        cambiar((d) => ({ ...d, notas: upsertVarios(d.notas, ns) }));
        persistir(repo.notas.guardarVarios(ns));
      },
      eliminarNotas(ids) {
        const fuera = new Set(ids);
        cambiar((d) => ({ ...d, notas: d.notas.filter((n) => !fuera.has(n.id)) }));
        persistir(repo.notas.eliminarVarios(ids));
      },
      guardarWeb(coleccion, item) {
        const it = coleccion === 'proyectos' ? { ...item, actualizadoEn: ahora() } : item;
        cambiar((d) => ({ ...d, [coleccion]: upsert<Registro>(d[coleccion], it) }));
        persistir((repo[coleccion] as Repositorio['tiempos']).guardar(it as never));
        if (coleccion === 'proyectos') alCambiarProyecto(item as DatosApp['proyectos'][number]);
      },
      eliminarWeb(coleccion, ids) {
        const fuera = new Set(ids);
        // Lo que se cobra por un pack que se borra: como con los proyectos.
        const d = datosRef.current;
        const cobros = coleccion === 'packs' && d ? d.cobros.filter((c) => ids.some((k) => c.id === idCobroPack(k))) : [];
        const quedan = cobros
          .map((c) => alBorrarOrigen(c, d?.packs.find((k) => idCobroPack(k.id) === c.id)?.nombre ?? 'Pack de horas'))
          .filter((c) => c !== null)
          .map((c) => ({ ...c, actualizadoEn: ahora() }));
        const borrar = cobros.filter((c) => !quedan.some((q) => q.id === c.id)).map((c) => c.id);
        cambiar((d) => ({
          ...d,
          [coleccion]: (d[coleccion] as Registro[]).filter((x) => !fuera.has(x.id)),
          ...(cobros.length ? { cobros: upsertVarios(d.cobros.filter((c) => !borrar.includes(c.id)), quedan) } : {}),
        }));
        persistir(
          Promise.all([
            repo[coleccion].eliminarVarios(ids),
            cobros.length ? repo.cobros.eliminarVarios(borrar) : null,
            quedan.length ? repo.cobros.guardarVarios(quedan) : null,
          ]),
        );
      },
      eliminarClienteWeb(id) {
        const d = datosRef.current;
        if (!d) return;
        const de = <T extends Registro & { clienteId: Id }>(xs: T[]) => xs.filter((x) => x.clienteId === id).map((x) => x.id);
        const deCliente = (c: Cobro) => c.parte === 'web' && c.clienteId === id;
        const ids = { proyectos: de(d.proyectos), fechasWeb: de(d.fechasWeb), packs: de(d.packs), tiempos: de(d.tiempos) };
        const cobros = d.cobros.filter(deCliente).map((c) => c.id);
        cambiar((d) => ({
          ...d,
          clientesWeb: d.clientesWeb.filter((c) => c.id !== id),
          proyectos: d.proyectos.filter((x) => x.clienteId !== id),
          fechasWeb: d.fechasWeb.filter((x) => x.clienteId !== id),
          packs: d.packs.filter((x) => x.clienteId !== id),
          tiempos: d.tiempos.filter((x) => x.clienteId !== id),
          cobros: d.cobros.filter((c) => !deCliente(c)),
        }));
        persistir(
          Promise.all([
            repo.clientesWeb.eliminar(id),
            repo.proyectos.eliminarVarios(ids.proyectos),
            repo.fechasWeb.eliminarVarios(ids.fechasWeb),
            repo.packs.eliminarVarios(ids.packs),
            repo.tiempos.eliminarVarios(ids.tiempos),
            repo.cobros.eliminarVarios(cobros),
          ]),
        );
      },
      eliminarProyecto(id) {
        const d = datosRef.current;
        if (!d) return;
        const fechas = d.fechasWeb.filter((f) => f.proyectoId === id).map((f) => f.id);
        const tiempos = d.tiempos.filter((t) => t.proyectoId === id).map((t) => ({ ...t, proyectoId: null }));
        // Lo que se cobra por el proyecto: si ya se ha cobrado algo, se queda
        // como cobro suelto del cliente (para no perder lo cobrado); si no, se borra.
        const cobro = d.cobros.find((c) => c.id === idCobroProyecto(id));
        const nombre = d.proyectos.find((p) => p.id === id)?.nombre ?? 'Proyecto';
        const queda = cobro ? alBorrarOrigen(cobro, nombre) : null;
        const sigue = queda ? { ...queda, actualizadoEn: ahora() } : null;
        cambiar((d) => ({
          ...d,
          proyectos: d.proyectos.filter((p) => p.id !== id),
          fechasWeb: d.fechasWeb.filter((f) => f.proyectoId !== id),
          tiempos: upsertVarios(d.tiempos, tiempos),
          cobros: sigue ? upsert(d.cobros, sigue) : d.cobros.filter((c) => c.id !== cobro?.id),
        }));
        persistir(
          Promise.all([
            repo.proyectos.eliminar(id),
            repo.fechasWeb.eliminarVarios(fechas),
            repo.tiempos.guardarVarios(tiempos),
            sigue ? repo.cobros.guardar(sigue) : cobro ? repo.cobros.eliminar(cobro.id) : null,
          ]),
        );
      },
      guardarCobro(c) {
        const q = { ...c, actualizadoEn: ahora() };
        cambiar((d) => ({ ...d, cobros: upsert(d.cobros, q) }));
        persistir(repo.cobros.guardar(q));
      },
      eliminarCobro(id) {
        cambiar((d) => ({ ...d, cobros: d.cobros.filter((c) => c.id !== id) }));
        persistir(repo.cobros.eliminar(id));
      },
      guardarCobros(cs) {
        if (cs.length === 0) return;
        const t = ahora();
        const qs = cs.map((c) => ({ ...c, actualizadoEn: t }));
        cambiar((d) => ({ ...d, cobros: upsertVarios(d.cobros, qs) }));
        persistir(repo.cobros.guardarVarios(qs));
      },
      eliminarCobros(ids) {
        if (ids.length === 0) return;
        const fuera = new Set(ids);
        cambiar((d) => ({ ...d, cobros: d.cobros.filter((c) => !fuera.has(c.id)) }));
        persistir(repo.cobros.eliminarVarios(ids));
      },
      guardarExtras(xs) {
        if (xs.length === 0) return;
        const t = ahora();
        const qs = xs.map((x) => ({ ...x, actualizadoEn: t }));
        cambiar((d) => ({ ...d, extras: upsertVarios(d.extras, qs) }));
        persistir(repo.extras.guardarVarios(qs));
      },
      eliminarExtras(ids) {
        if (ids.length === 0) return;
        const fuera = new Set(ids);
        cambiar((d) => ({ ...d, extras: d.extras.filter((x) => !fuera.has(x.id)) }));
        persistir(repo.extras.eliminarVarios(ids));
      },
      guardarTraspasosIva(ts) {
        if (ts.length === 0) return;
        const t = ahora();
        const qs = ts.map((x) => ({ ...x, actualizadoEn: t }));
        cambiar((d) => ({ ...d, traspasosIva: upsertVarios(d.traspasosIva, qs) }));
        persistir(repo.traspasosIva.guardarVarios(qs));
      },
      eliminarTraspasosIva(ids) {
        if (ids.length === 0) return;
        const fuera = new Set(ids);
        cambiar((d) => ({ ...d, traspasosIva: d.traspasosIva.filter((x) => !fuera.has(x.id)) }));
        persistir(repo.traspasosIva.eliminarVarios(ids));
      },
      guardarCondiciones(c) {
        const q = { ...c, actualizadoEn: ahora() };
        cambiar((d) => ({ ...d, condicionesCobro: upsert(d.condicionesCobro, q) }));
        persistir(repo.condicionesCobro.guardar(q));
      },
      async reemplazarTodo(nuevos) {
        await repo.reemplazarTodo(nuevos);
        await recargar();
      },
      async anadirQueFalte(otros) {
        // Contra todo, también los meses antiguos que no están cargados.
        const actual = repo.cargarCompleto ? await repo.cargarCompleto() : datosRef.current;
        if (!actual) return 0;
        const f = queFalta(actual, otros);
        await Promise.all(
          COLECCIONES.map((c) => f[c].length > 0 && (repo[c] as Repositorio['tiempos']).guardarVarios(f[c] as never)),
        );
        await recargar();
        return totalFaltan(f);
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
  return <Contexto.Provider value={{ datos, acciones, mesListo, pedirMes, datosCompletos }}>{children}</Contexto.Provider>;
}

export function useDatos(): Valor {
  const v = useContext(Contexto);
  if (!v) throw new Error('useDatos debe usarse dentro de <DatosProvider>');
  return v;
}

/**
 * Pide los meses (y el anterior a cada uno, para que ir hacia atrás sea
 * inmediato) y dice si ya están cargados. Con datos recientes es siempre sí.
 */
export function useMesesListos(...meses: Mes[]): boolean {
  const { mesListo, pedirMes } = useDatos();
  const clave = meses.join(',');
  useEffect(() => {
    for (const m of clave.split(',')) {
      pedirMes(m);
      pedirMes(sumarMeses(m, -1));
    }
  }, [clave, pedirMes]);
  return meses.every(mesListo);
}

/** Atajos de uso frecuente. */
export function useClientesPorId() {
  const { datos } = useDatos();
  return useMemo(() => new Map(datos.clientes.map((c) => [c.id, c])), [datos.clientes]);
}
