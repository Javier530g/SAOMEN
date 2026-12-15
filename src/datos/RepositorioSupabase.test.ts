import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { RepositorioSupabase as RepositorioReal, camposCambiados, marcaHora, tipoDeError } from './RepositorioSupabase';
import { copiaEnMemoria, type CopiaLocal } from './copiaLocal';
import { datosIniciales } from './semilla';
import { inicioVentana } from './ventana';
import { mesActual, sumarMeses } from '../logica/fechas';

type Fila = { espacio: string; coleccion: string; id: string; datos: unknown; origen: string | null; actualizado?: string };
type Borrado = { espacio: string; coleccion: string; id: string; cuando: string };
type Cambio = { eventType: 'INSERT' | 'UPDATE' | 'DELETE'; new: Partial<Fila>; old: Partial<Fila> };

/** En los tests la copia del dispositivo va en memoria. */
class RepositorioSupabase extends RepositorioReal {
  constructor(db: SupabaseClient, espacio: string, copia: CopiaLocal = copiaEnMemoria()) {
    super(db, espacio, copia);
  }
}

const SIN_RED = { message: 'TypeError: Failed to fetch' };
const SIN_TABLA = { code: 'PGRST205', message: "Could not find the table 'public.borrados' in the schema cache" };
const SIN_FUNCION = { code: 'PGRST202', message: 'Could not find the function public.guardar_cambios(filas) in the schema cache' };

/**
 * Supabase de mentira: la tabla `documentos` y la de `borrados` en memoria,
 * con lo que hacen los disparadores de la base de datos (hora del servidor en
 * cada cambio y registro de lo borrado), y un canal de tiempo real. Se le
 * puede cortar la red y la sesión, hacer que rechace lo que se guarda (sin
 * permiso, sesión caducada) o quitar la tabla de borrados (base de datos sin
 * actualizar).
 */
function falsoSupabase() {
  const tabla = new Map<string, Fila>();
  const borrados = new Map<string, Borrado>();
  const estado = {
    sinRed: false,
    sinSesion: false,
    sinBorrados: false,
    /** La base de datos aún no tiene la función que junta los cambios (supabase/actualizacion-2). */
    sinFusion: false,
    /** Bytes descargados (aprox.): para ver que no se baja lo que ya se tiene. */
    bytes: 0,
    /** Error con el que Supabase responde al guardar (con red). */
    rechazo: null as { code: string; message: string } | null,
    renovaciones: 0,
    leidas: { documentos: 0, borrados: 0 },
  };
  const clave = (f: Pick<Fila, 'espacio' | 'coleccion' | 'id'>) => `${f.espacio}|${f.coleccion}|${f.id}`;
  // Reloj del servidor: empieza ayer y avanza 10 minutos por cambio.
  let reloj = Date.now() - 24 * 3600 * 1000;
  const ahora = () => new Date((reloj += 10 * 60 * 1000)).toISOString();
  let alCambiar: ((c: Cambio) => void) | null = null;
  const emitir = (c: Cambio) => alCambiar?.(c);

  const guardar = (f: Fila, avisar: boolean) => {
    const existia = tabla.has(clave(f));
    const copia = { ...structuredClone(f), actualizado: ahora() };
    tabla.set(clave(f), copia);
    borrados.delete(clave(f));
    if (avisar) emitir({ eventType: existia ? 'UPDATE' : 'INSERT', new: copia, old: {} });
  };
  const borrar = (f: Fila, avisar: boolean) => {
    tabla.delete(clave(f));
    borrados.set(clave(f), { espacio: f.espacio, coleccion: f.coleccion, id: f.id, cuando: ahora() });
    if (avisar) emitir({ eventType: 'DELETE', new: {}, old: f });
  };
  /** Cambios de otra persona mientras esta app no estaba conectada (no llegan por tiempo real). */
  const fuera = {
    guardar: (coleccion: string, datos: { id: string }) => guardar({ espacio: 'sao', coleccion, id: datos.id, datos, origen: 'otra' }, false),
    borrar: (coleccion: string, id: string) => {
      const f = tabla.get(`sao|${coleccion}|${id}`);
      if (f) borrar(f, false);
    },
  };

  const db = {
    auth: {
      getSession: async () => ({ data: { session: estado.sinSesion ? null : {} }, error: null }),
      refreshSession: async () => (estado.renovaciones++, { data: {}, error: null }),
    },
    channel: () => {
      const canal = {
        on: (_t: string, _f: unknown, cb: (c: Cambio) => void) => ((alCambiar = cb), canal),
        subscribe: (cb: (estado: string) => void) => (cb('SUBSCRIBED'), canal),
      };
      return canal;
    },
    removeChannel: async () => {},
    /** guardar_cambios: como la función de supabase/actualizacion-2 (junta los campos cambiados). */
    rpc: async (nombre: string, { filas }: { filas: (Fila & { cambios?: Record<string, unknown> })[] }) => {
      if (estado.sinRed) return { data: null, error: SIN_RED };
      if (nombre !== 'guardar_cambios' || estado.sinFusion) return { data: null, error: SIN_FUNCION };
      if (estado.rechazo) return { data: null, error: estado.rechazo };
      const res = [];
      for (const { cambios, ...f } of filas) {
        const actual = tabla.get(clave(f));
        const datos = actual && cambios ? { ...(actual.datos as object), ...cambios } : f.datos;
        guardar({ ...f, datos }, true);
        const g = tabla.get(clave(f))!;
        res.push({ coleccion: g.coleccion, id: g.id, datos: structuredClone(g.datos), actualizado: g.actualizado });
      }
      return { data: res, error: null };
    },
    from: (nombre: 'documentos' | 'borrados') => {
      const filtros: ((f: Record<string, unknown>) => boolean)[] = [];
      let rango: [number, number] = [0, Infinity];
      let columnas: string[] | null = null;
      const coincide = (f: object) => filtros.every((ok) => ok(f as Record<string, unknown>));
      const consulta = {
        select: (cols?: string) => ((columnas = cols ? cols.split(',').map((c) => c.trim()) : null), consulta),
        eq: (k: string, v: unknown) => (filtros.push((f) => f[k] === v), consulta),
        gte: (k: string, v: string) => (filtros.push((f) => String(f[k]) >= v), consulta),
        in: (k: string, vs: unknown[]) => (filtros.push((f) => vs.includes(f[k])), consulta),
        order: () => consulta,
        range: (a: number, b: number) => ((rango = [a, b]), consulta),
        then: (ok: (r: { data: unknown[] | null; error: unknown }) => void) => {
          if (estado.sinRed) return ok({ data: null, error: SIN_RED });
          if (nombre === 'borrados' && estado.sinBorrados) return ok({ data: null, error: SIN_TABLA });
          const filas = [...(nombre === 'borrados' ? borrados : tabla).values()]
            .filter(coincide)
            .slice(rango[0], rango[1] + 1)
            .map((f) => (columnas ? Object.fromEntries(columnas.map((c) => [c, (f as Record<string, unknown>)[c]])) : f));
          // Solo cuenta como «leído» lo que se baja con los datos.
          if (!columnas || columnas.includes('datos')) estado.leidas[nombre] += filas.length;
          estado.bytes += JSON.stringify(filas).length;
          return ok({ data: structuredClone(filas), error: null });
        },
        upsert: async (filas: Fila[]) => {
          if (estado.sinRed) return { error: SIN_RED };
          if (estado.rechazo) return { error: estado.rechazo };
          for (const f of filas) guardar(f, true);
          return { error: null };
        },
        delete: () => {
          const quitar = {
            eq: (k: string, v: unknown) => (filtros.push((f) => f[k] === v), quitar),
            in: (k: string, vs: unknown[]) => {
              if (estado.sinRed) return Promise.resolve({ error: SIN_RED });
              filtros.push((f) => vs.includes(f[k]));
              for (const f of [...tabla.values()].filter(coincide)) borrar(f, true);
              return Promise.resolve({ error: null });
            },
          };
          return quitar;
        },
      };
      return consulta;
    },
  };
  return { db: db as unknown as SupabaseClient, tabla, borrados, emitir, estado, fuera };
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('RepositorioSupabase', () => {
  /** Eventos de la ventana (online, pagehide…) y del documento, para poder lanzarlos a mano. */
  let ventana: Record<string, (() => void)[]>;
  let documento: Record<string, (() => void)[]>;
  beforeEach(() => {
    ventana = {};
    documento = {};
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: (tipo: string, f: () => void) => (documento[tipo] ??= []).push(f),
      removeEventListener() {},
    });
    vi.stubGlobal('window', {
      addEventListener: (tipo: string, f: () => void) => (ventana[tipo] ??= []).push(f),
      removeEventListener() {},
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('la primera vez siembra planes y ajustes; la segunda los lee', async () => {
    const sb = falsoSupabase();
    const repo = new RepositorioSupabase(sb.db, 'sao');
    const datos = await repo.cargarTodo();
    expect(datos.planes.map((p) => p.id)).toEqual(datosIniciales().planes.map((p) => p.id));
    expect([...sb.tabla.keys()]).toContain('sao|config|ajustes');

    const otro = await new RepositorioSupabase(sb.db, 'sao').cargarTodo();
    expect(otro.planes).toHaveLength(datos.planes.length);
  });

  it('descarga en páginas de 1000', async () => {
    const sb = falsoSupabase();
    for (let i = 0; i < 2500; i++) {
      sb.tabla.set(`sao|eventos|e${i}`, { espacio: 'sao', coleccion: 'eventos', id: `e${i}`, datos: { id: `e${i}` }, origen: null });
    }
    sb.tabla.set('otro|eventos|x', { espacio: 'otro', coleccion: 'eventos', id: 'x', datos: { id: 'x' }, origen: null });
    expect(await new RepositorioSupabase(sb.db, 'sao').eventos.listar()).toHaveLength(2500);
  });

  it('agrupa ediciones seguidas en una sola escritura', async () => {
    const sb = falsoSupabase();
    const repo = new RepositorioSupabase(sb.db, 'sao');
    await repo.cargarTodo();
    const plan = (await repo.planes.listar())[0];
    await repo.planes.guardar({ ...plan, nombre: 'A' });
    await repo.planes.guardar({ ...plan, nombre: 'AB' });
    expect((await repo.planes.listar()).find((p) => p.id === plan.id)?.nombre).toBe('AB');
    expect((sb.tabla.get(`sao|planes|${plan.id}`)?.datos as { nombre: string }).nombre).toBe(plan.nombre);
    await espera(600);
    expect((sb.tabla.get(`sao|planes|${plan.id}`)?.datos as { nombre: string }).nombre).toBe('AB');
  });

  it('recibe cambios de otra persona y avisa', async () => {
    const sb = falsoSupabase();
    const repo = new RepositorioSupabase(sb.db, 'sao');
    await repo.cargarTodo();
    const aviso = vi.fn();
    repo.suscribir(aviso);
    const plan = (await repo.planes.listar())[0];

    sb.emitir({ eventType: 'UPDATE', new: { espacio: 'sao', coleccion: 'planes', id: plan.id, datos: { ...plan, nombre: 'Remoto' }, origen: 'otra' }, old: {} });
    expect((await repo.planes.listar()).find((p) => p.id === plan.id)?.nombre).toBe('Remoto');
    expect(aviso).toHaveBeenCalledTimes(1);

    sb.emitir({ eventType: 'DELETE', new: {}, old: { espacio: 'sao', coleccion: 'planes', id: plan.id } });
    expect((await repo.planes.listar()).some((p) => p.id === plan.id)).toBe(false);

    sb.emitir({ eventType: 'INSERT', new: { espacio: 'otro', coleccion: 'planes', id: 'z', datos: { id: 'z' }, origen: 'otra' }, old: {} });
    expect((await repo.planes.listar()).some((p) => p.id === 'z')).toBe(false);
  });

  it('no pisa lo que se está escribiendo ni avisa por su propio eco', async () => {
    const sb = falsoSupabase();
    const repo = new RepositorioSupabase(sb.db, 'sao');
    await repo.cargarTodo();
    const aviso = vi.fn();
    repo.suscribir(aviso);
    const plan = (await repo.planes.listar())[0];

    await repo.planes.guardar({ ...plan, nombre: 'Mío' });
    sb.emitir({ eventType: 'UPDATE', new: { espacio: 'sao', coleccion: 'planes', id: plan.id, datos: { ...plan, nombre: 'Ajeno' }, origen: 'otra' }, old: {} });
    expect((await repo.planes.listar()).find((p) => p.id === plan.id)?.nombre).toBe('Mío');

    await espera(600); // se envía y vuelve el eco propio
    expect(aviso).not.toHaveBeenCalled();
  });

  it('guarda cada nota y cada respuesta aparte y las ve otro dispositivo', async () => {
    const sb = falsoSupabase();
    const repo = new RepositorioSupabase(sb.db, 'sao');
    await repo.cargarTodo();
    const base = { relevancia: 'alta' as const, resuelta: false, autor: 'Lara', autorId: 'l', creadoEn: '2026-12-07T10:00:00.000Z', actualizadoEn: '2026-12-07T10:00:00.000Z' };
    await repo.notas.guardarVarios([
      { ...base, id: 'n1', notaId: null, texto: 'No usar música con letra' },
      { ...base, id: 'r1', notaId: 'n1', texto: 'Vale' },
    ]);
    expect(sb.tabla.has('sao|notas|n1') && sb.tabla.has('sao|notas|r1')).toBe(true);
    const otro = await new RepositorioSupabase(sb.db, 'sao').cargarTodo();
    expect(otro.notas.map((n) => `${n.id}:${n.notaId ?? '-'}`).sort()).toEqual(['n1:-', 'r1:n1']);
  });

  it('la parte web se guarda en la misma tabla y la ve otro dispositivo', async () => {
    const sb = falsoSupabase();
    const repo = new RepositorioSupabase(sb.db, 'sao');
    await repo.cargarTodo();
    await repo.clientesWeb.guardarVarios([{ id: 'w1', nombre: 'Mabel', sector: '', color: '#039be5', responsable: null, activo: true, notas: '', clienteRedesId: null, creadoEn: '' }]);
    await repo.packs.guardarVarios([{ id: 'k1', clienteId: 'w1', nombre: 'Pack 10 h', horas: 10, compradoEn: '2026-12-01', caducaEn: null, notas: '', creadoEn: '' }]);
    await repo.tiempos.guardarVarios([
      { id: 't1', clienteId: 'w1', proyectoId: null, packId: 'k1', fecha: '2020-01-10', minutos: 45, descripcion: 'Cambiar fotos', persona: null, creadoEn: '' },
    ]);
    expect(sb.tabla.has('sao|tiempos|t1')).toBe(true);
    const otro = new RepositorioSupabase(sb.db, 'sao');
    // El tiempo de hace años también se carga al abrir: los packs lo necesitan para saber lo que queda.
    const datos = await otro.cargarTodo();
    expect(datos.clientesWeb.map((c) => c.nombre)).toEqual(['Mabel']);
    expect(datos.tiempos.map((t) => t.minutos)).toEqual([45]);
    expect((await otro.cargarCompleto()).packs.map((p) => p.id)).toEqual(['k1']);
  });

  it('borra y reemplaza todo (importar copia)', async () => {
    const sb = falsoSupabase();
    const repo = new RepositorioSupabase(sb.db, 'sao');
    await repo.cargarTodo();
    const nuevos = { ...datosIniciales(), planes: datosIniciales().planes.slice(0, 1) };
    await repo.reemplazarTodo(nuevos);
    expect([...sb.tabla.keys()].filter((k) => k.startsWith('sao|planes|'))).toHaveLength(1);
    const otro = await new RepositorioSupabase(sb.db, 'sao').cargarTodo();
    expect(otro.planes).toHaveLength(1);
  });

  it('sin cobertura guarda el cambio en el dispositivo y lo envía al volver la red', async () => {
    const sb = falsoSupabase();
    const copia = copiaEnMemoria();
    const repo = new RepositorioSupabase(sb.db, 'sao', copia);
    await repo.cargarTodo();
    const plan = (await repo.planes.listar())[0];
    const conexion = vi.fn();
    repo.suscribirConexion(conexion);

    sb.estado.sinRed = true;
    await repo.planes.guardar({ ...plan, nombre: 'Sin red' });
    await espera(700);
    expect((sb.tabla.get(`sao|planes|${plan.id}`)?.datos as { nombre: string }).nombre).toBe(plan.nombre);
    expect(repo.estadoConexion()).toMatchObject({ enLinea: false, pendientes: 1, fallo: null });
    expect(copia.salida.has(`planes/${plan.id}`)).toBe(true);
    expect((copia.docs.get(`planes/${plan.id}`) as { nombre: string }).nombre).toBe('Sin red');
    expect(conexion).toHaveBeenCalled();

    sb.estado.sinRed = false;
    ventana.online.forEach((f) => f());
    await espera(50);
    expect((sb.tabla.get(`sao|planes|${plan.id}`)?.datos as { nombre: string }).nombre).toBe('Sin red');
    expect(repo.estadoConexion()).toMatchObject({ enLinea: true, pendientes: 0, fallo: null });
    await espera(200);
    expect(copia.salida.size).toBe(0);
  });

  it('abre sin cobertura con la copia del dispositivo, incluidos los cambios sin enviar', async () => {
    const sb = falsoSupabase();
    const copia = copiaEnMemoria();
    const primero = new RepositorioSupabase(sb.db, 'sao', copia);
    await primero.cargarTodo();
    const plan = (await primero.planes.listar())[0];
    sb.estado.sinRed = true;
    await primero.planes.eliminar(plan.id);
    primero.cerrar(); // se cierra la app sin haber podido enviarlo
    await espera(200);

    const segundo = new RepositorioSupabase(sb.db, 'sao', copia);
    const datos = await segundo.cargarTodo();
    expect(datos.planes.some((p) => p.id === plan.id)).toBe(false);
    expect(datos.planes.length).toBe(datosIniciales().planes.length - 1);
    expect(segundo.estadoConexion().pendientes).toBe(1);
    expect(sb.tabla.has(`sao|planes|${plan.id}`)).toBe(true);

    sb.estado.sinRed = false;
    ventana.online.forEach((f) => f());
    await espera(50);
    expect(sb.tabla.has(`sao|planes|${plan.id}`)).toBe(false);
  });

  it('se pone al día con lo que otros cambiaron mientras no había cobertura', async () => {
    const sb = falsoSupabase();
    const copia = copiaEnMemoria();
    await new RepositorioSupabase(sb.db, 'sao', copia).cargarTodo(); // siembra
    await espera(200);
    await new RepositorioSupabase(sb.db, 'sao', copia).cargarTodo(); // ya sabe hasta cuándo está al día
    await espera(200);
    const [a, b] = [...sb.tabla.values()].filter((f) => f.coleccion === 'planes');
    sb.fuera.guardar('planes', { ...(a.datos as { id: string }), nombre: 'Cambiado fuera' } as { id: string });
    sb.fuera.borrar('planes', b.id);
    sb.estado.leidas.documentos = 0;

    const repo = new RepositorioSupabase(sb.db, 'sao', copia);
    const aviso = vi.fn();
    repo.suscribir(aviso);
    await repo.cargarTodo(); // abre con la copia…
    await espera(50); // …y se actualiza por detrás
    const planes = await repo.planes.listar();
    expect(planes.find((p) => p.id === a.id)?.nombre).toBe('Cambiado fuera');
    expect(planes.some((p) => p.id === b.id)).toBe(false);
    expect(aviso).toHaveBeenCalled();
    // Solo ha descargado lo cambiado, no todo.
    expect(sb.estado.leidas.documentos).toBeLessThan(sb.tabla.size);
  });

  it('apunta hasta dónde está al día solo después de guardar lo descargado en el dispositivo', async () => {
    const sb = falsoSupabase();
    const base = copiaEnMemoria();
    await new RepositorioSupabase(sb.db, 'sao', base).cargarTodo(); // siembra
    await espera(200);
    await new RepositorioSupabase(sb.db, 'sao', base).cargarTodo(); // ya sabe hasta cuándo está al día
    await espera(200);
    const [a] = [...sb.tabla.values()].filter((f) => f.coleccion === 'planes');
    sb.fuera.guardar('planes', { ...(a.datos as { id: string }), nombre: 'Cambiado fuera' } as { id: string });

    // Un dispositivo lento: si la app se cerrara a medias, no debe quedar la marca sin los datos.
    const orden: string[] = [];
    const lenta: CopiaLocal = {
      ...base,
      escribir: async (d, sal) => {
        await espera(40);
        await base.escribir(d, sal);
        orden.push(d.some(([k]) => k.endsWith(a.id)) ? 'datos' : 'otros');
      },
      escribirMeta: async (m) => {
        orden.push('meta');
        await base.escribirMeta(m);
      },
    };
    await new RepositorioSupabase(sb.db, 'sao', lenta).cargarTodo();
    await espera(400);
    expect(orden).toContain('datos');
    expect(orden.lastIndexOf('meta')).toBeGreaterThan(orden.indexOf('datos'));
  });

  it('si Supabase rechaza los cambios lo avisa, aunque las descargas funcionen', async () => {
    const sb = falsoSupabase();
    const repo = new RepositorioSupabase(sb.db, 'sao');
    await repo.cargarTodo();
    await espera(50);
    const plan = (await repo.planes.listar())[0];

    sb.estado.rechazo = { code: '42501', message: 'new row violates row-level security policy for table "documentos"' };
    await repo.planes.guardar({ ...plan, nombre: 'Rechazado' });
    await espera(700);
    expect(repo.estadoConexion()).toMatchObject({ enLinea: true, pendientes: 1, fallo: { tipo: 'permiso' } });
    // Una descarga que sale bien no lo tapa, ni pisa lo que falta por enviar.
    await expect(repo.sincronizarAhora()).rejects.toThrow(/permiso/);
    expect(repo.estadoConexion().fallo?.tipo).toBe('permiso');
    expect((await repo.planes.listar()).find((p) => p.id === plan.id)?.nombre).toBe('Rechazado');

    sb.estado.rechazo = null;
    await repo.sincronizarAhora();
    expect(repo.estadoConexion()).toMatchObject({ pendientes: 0, fallo: null });
    expect((sb.tabla.get(`sao|planes|${plan.id}`)?.datos as { nombre: string }).nombre).toBe('Rechazado');
    repo.cerrar();
  });

  it('con la sesión caducada lo avisa e intenta renovarla', async () => {
    const sb = falsoSupabase();
    const repo = new RepositorioSupabase(sb.db, 'sao');
    await repo.cargarTodo();
    await espera(50);
    const plan = (await repo.planes.listar())[0];
    sb.estado.rechazo = { code: 'PGRST303', message: 'JWT expired' };
    await repo.planes.guardar({ ...plan, nombre: 'Tarde' });
    await espera(700);
    expect(repo.estadoConexion()).toMatchObject({ enLinea: true, pendientes: 1, fallo: { tipo: 'sesion' } });
    expect(sb.estado.renovaciones).toBeGreaterThan(0);
    repo.cerrar();
  });

  it('al volver a la app se pone al día aunque el tiempo real no haya avisado', async () => {
    const sb = falsoSupabase();
    const repo = new RepositorioSupabase(sb.db, 'sao');
    await repo.cargarTodo();
    await espera(50);
    expect(repo.estadoConexion().alDia).not.toBeNull();
    const [a] = [...sb.tabla.values()].filter((f) => f.coleccion === 'planes');
    // Cambio de otra persona que no llega por tiempo real (móvil en reposo, cambio de wifi…).
    sb.fuera.guardar('planes', { ...(a.datos as { id: string }), nombre: 'Cambiado fuera' } as { id: string });
    const nombre = async () => (await repo.planes.listar()).find((p) => p.id === a.id)?.nombre;

    // Recién puesta al día no se repite la consulta…
    documento.visibilitychange.forEach((f) => f());
    await espera(50);
    expect(await nombre()).not.toBe('Cambiado fuera');
    // …pero pasado un rato, sí.
    const ahora = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(ahora + 15_000);
    documento.visibilitychange.forEach((f) => f());
    await espera(50);
    expect(await nombre()).toBe('Cambiado fuera');
    repo.cerrar();
  });

  it('lo que se escapó al descargar solo los cambios llega con la revisión del día', async () => {
    const sb = falsoSupabase();
    const copia = copiaEnMemoria();
    await new RepositorioSupabase(sb.db, 'sao', copia).cargarTodo(); // siembra
    await espera(200);
    await new RepositorioSupabase(sb.db, 'sao', copia).cargarTodo();
    await espera(200);
    // Un registro que la descarga de cambios no ve (p. ej. con la hora mal puesta).
    const [a] = [...sb.tabla.values()].filter((f) => f.coleccion === 'planes');
    const escapado = { ...(a.datos as { id: string }), id: 'escapado', nombre: 'Escapado' };
    sb.tabla.set('sao|planes|escapado', { espacio: 'sao', coleccion: 'planes', id: 'escapado', datos: escapado, origen: 'otra', actualizado: '2020-01-01T00:00:00.000Z' });
    const tiene = async (repo: RepositorioSupabase) => (await repo.planes.listar()).some((p) => p.id === 'escapado');

    const hoy = new RepositorioSupabase(sb.db, 'sao', copia);
    await hoy.cargarTodo();
    await espera(50);
    expect(await tiene(hoy)).toBe(false);
    hoy.cerrar();

    const ahora = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(ahora + 25 * 3600 * 1000);
    const manana = new RepositorioSupabase(sb.db, 'sao', copia);
    await manana.cargarTodo();
    await espera(50);
    expect(await tiene(manana)).toBe(true);
    manana.cerrar();
  });

  it('«Sincronizar ahora» lo vuelve a descargar todo', async () => {
    const sb = falsoSupabase();
    const copia = copiaEnMemoria();
    await new RepositorioSupabase(sb.db, 'sao', copia).cargarTodo(); // siembra
    await espera(200);
    const repo = new RepositorioSupabase(sb.db, 'sao', copia);
    await repo.cargarTodo();
    await espera(50);
    sb.estado.leidas.documentos = 0;
    await repo.sincronizarAhora();
    expect(sb.estado.leidas.documentos).toBe(sb.tabla.size);
    repo.cerrar();
  });

  it('si la base de datos no tiene la tabla de borrados, lo descarga todo', async () => {
    const sb = falsoSupabase();
    sb.estado.sinBorrados = true;
    const copia = copiaEnMemoria();
    await new RepositorioSupabase(sb.db, 'sao', copia).cargarTodo();
    await espera(200);
    const [a, b] = [...sb.tabla.values()].filter((f) => f.coleccion === 'planes');
    sb.fuera.guardar('planes', { ...(a.datos as { id: string }), nombre: 'Cambiado fuera' } as { id: string });
    sb.fuera.borrar('planes', b.id);
    sb.estado.leidas.documentos = 0;

    const repo = new RepositorioSupabase(sb.db, 'sao', copia);
    await repo.cargarTodo();
    await espera(50);
    const planes = await repo.planes.listar();
    expect(planes.find((p) => p.id === a.id)?.nombre).toBe('Cambiado fuera');
    expect(planes.some((p) => p.id === b.id)).toBe(false);
    expect(sb.estado.leidas.documentos).toBe(sb.tabla.size);
  });

  describe('no pisar ni descargar de más', () => {
    /** Dos dispositivos ya al día con la misma base de datos. */
    async function dos(sb = falsoSupabase()) {
      const copia = copiaEnMemoria();
      const primero = new RepositorioSupabase(sb.db, 'sao', copia);
      await primero.cargarTodo(); // siembra
      await espera(200);
      primero.cerrar();
      const repo = new RepositorioSupabase(sb.db, 'sao', copia);
      await repo.cargarTodo();
      await espera(50);
      const plan = (await repo.planes.listar())[0];
      return { sb, repo, plan, copia };
    }
    const enTabla = (sb: ReturnType<typeof falsoSupabase>, id: string) => sb.tabla.get(`sao|planes|${id}`)?.datos as { nombre: string; descripcion: string };

    it('un cambio con la versión antigua no borra lo que otra persona cambió en otro campo', async () => {
      const { sb, repo, plan } = await dos();
      // Otra persona cambia la descripción y aquí no llega (móvil en reposo)…
      sb.fuera.guardar('planes', { ...plan, descripcion: 'La de Lara' } as { id: string });
      // …y aquí se cambia el nombre partiendo de la versión antigua.
      await repo.planes.guardar({ ...plan, nombre: 'El mío' });
      await espera(700);
      expect(enTabla(sb, plan.id)).toMatchObject({ nombre: 'El mío', descripcion: 'La de Lara' });
      // Y esta app ya ve las dos cosas, sin esperar a ponerse al día.
      expect((await repo.planes.listar()).find((p) => p.id === plan.id)).toMatchObject({ nombre: 'El mío', descripcion: 'La de Lara' });
      repo.cerrar();
    });

    it('varias ediciones seguidas envían solo los campos tocados', async () => {
      const { sb, repo, plan } = await dos();
      sb.fuera.guardar('planes', { ...plan, periodo: plan.periodo === 'mes' ? 'semana' : 'mes' } as { id: string });
      await repo.planes.guardar({ ...plan, nombre: 'Uno' });
      await repo.planes.guardar({ ...plan, nombre: 'Uno', descripcion: 'Dos' });
      await espera(700);
      expect(sb.tabla.get(`sao|planes|${plan.id}`)?.datos).toMatchObject({ nombre: 'Uno', descripcion: 'Dos', periodo: plan.periodo === 'mes' ? 'semana' : 'mes' });
      repo.cerrar();
    });

    it('importar una copia lo sustituye entero', async () => {
      const { sb, repo, plan } = await dos();
      sb.fuera.guardar('planes', { ...plan, descripcion: 'Cambiada fuera' } as { id: string });
      const datos = await repo.cargarTodo();
      await repo.reemplazarTodo(datos);
      await espera(100);
      expect(enTabla(sb, plan.id).descripcion).toBe(plan.descripcion);
      repo.cerrar();
    });

    it('sin la función nueva en la base de datos guarda como antes (el registro entero)', async () => {
      const sb = falsoSupabase();
      sb.estado.sinFusion = true;
      const { repo, plan } = await dos(sb);
      sb.fuera.guardar('planes', { ...plan, descripcion: 'La de Lara' } as { id: string });
      await repo.planes.guardar({ ...plan, nombre: 'El mío' });
      await espera(700);
      expect(repo.estadoConexion()).toMatchObject({ pendientes: 0, fallo: null });
      expect(enTabla(sb, plan.id)).toMatchObject({ nombre: 'El mío', descripcion: plan.descripcion });
      repo.cerrar();
    });

    it('al comprobar cada minuto no vuelve a bajar lo que ya tiene', async () => {
      const { sb, repo, plan } = await dos();
      let ahora = Date.now();
      const otraVez = async () => {
        ahora += 61_000;
        vi.spyOn(Date, 'now').mockReturnValue(ahora);
        documento.visibilitychange.forEach((f) => f());
        await espera(50);
      };
      await otraVez(); // la primera puede bajar lo de los últimos minutos
      sb.estado.leidas.documentos = 0;
      await otraVez();
      await otraVez();
      expect(sb.estado.leidas.documentos).toBe(0);
      // Lo propio que se acaba de guardar tampoco se vuelve a bajar.
      await repo.planes.guardar({ ...plan, nombre: 'Guardado aquí' });
      await espera(700);
      await otraVez();
      expect(sb.estado.leidas.documentos).toBe(0);
      // Un cambio de otra persona sí, y solo ese.
      sb.fuera.guardar('planes', { ...plan, nombre: 'Cambiado fuera' } as { id: string });
      await otraVez();
      expect(sb.estado.leidas.documentos).toBe(1);
      expect((await repo.planes.listar()).find((p) => p.id === plan.id)?.nombre).toBe('Cambiado fuera');
      repo.cerrar();
    });

    it('la revisión del día solo baja lo que falta y quita lo que ya no está', async () => {
      const { sb, copia, plan, repo: hoy } = await dos();
      hoy.cerrar();
      const [, otro] = [...sb.tabla.values()].filter((f) => f.coleccion === 'planes');
      // Uno nuevo que la descarga de cambios no ve y uno borrado sin dejar rastro.
      sb.tabla.set('sao|planes|escapado', { espacio: 'sao', coleccion: 'planes', id: 'escapado', datos: { ...plan, id: 'escapado' }, origen: 'otra', actualizado: '2020-01-01T00:00:00.000Z' });
      sb.tabla.delete(`sao|planes|${otro.id}`);
      sb.estado.leidas.documentos = 0;
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 25 * 3600 * 1000);
      const repo = new RepositorioSupabase(sb.db, 'sao', copia);
      await repo.cargarTodo();
      await espera(100);
      const ids = (await repo.planes.listar()).map((p) => p.id);
      expect(ids).toContain('escapado');
      expect(ids).not.toContain(otro.id);
      // Lo que falta y, como mucho, lo de los últimos minutos (al abrir se repasan por si acaso); no todo.
      expect(sb.estado.leidas.documentos).toBeLessThanOrEqual(2);
      expect(sb.estado.leidas.documentos).toBeLessThan(sb.tabla.size);
      repo.cerrar();
    });

    it('una vez al mes lo descarga todo', async () => {
      const { sb, copia, repo: hoy } = await dos();
      hoy.cerrar();
      sb.estado.leidas.documentos = 0;
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 24 * 3600 * 1000);
      const repo = new RepositorioSupabase(sb.db, 'sao', copia);
      await repo.cargarTodo();
      await espera(100);
      expect(sb.estado.leidas.documentos).toBe(sb.tabla.size);
      repo.cerrar();
    });
  });

  describe('meses antiguos', () => {
    const viejo = sumarMeses(inicioVentana(), -2);
    const reciente = mesActual();
    const pieza = (id: string, mes: string, estado: string) => ({ id, clienteId: 'c1', mes, estado, tipo: 'reel', fecha: `${mes}-10` });
    const preparar = async () => {
      const sb = falsoSupabase();
      const copia = copiaEnMemoria();
      await new RepositorioSupabase(sb.db, 'sao', copia).cargarTodo(); // siembra
      sb.fuera.guardar('clientes', { id: 'c1', nombreComercial: 'Cliente' } as { id: string });
      sb.fuera.guardar('piezas', pieza('vieja-subida', viejo, 'subido'));
      sb.fuera.guardar('piezas', pieza('vieja-pendiente', viejo, 'pendiente'));
      sb.fuera.guardar('piezas', pieza('reciente', reciente, 'subido'));
      sb.fuera.guardar('eventos', { id: 'grabacion-vieja', fecha: `${viejo}-03`, hecho: true, tipo: 'grabacion', titulo: 'G' } as { id: string });
      await espera(200);
      const repo = new RepositorioSupabase(sb.db, 'sao', copia);
      await repo.cargarTodo();
      await espera(50);
      return { sb, repo, copia };
    };
    const ids = (xs: { id: string }[]) => xs.map((x) => x.id).sort();

    it('al abrir solo carga lo reciente y lo pendiente', async () => {
      const { repo, copia } = await preparar();
      expect(ids((await repo.cargarTodo()).piezas)).toEqual(['reciente', 'vieja-pendiente']);
      expect((await repo.cargarTodo()).eventos).toHaveLength(0);
      expect(repo.mesCargado(viejo)).toBe(false);
      expect(repo.mesCargado(reciente)).toBe(true);
      // En el dispositivo está todo.
      expect(copia.docs.has('piezas/vieja-subida')).toBe(true);
    });

    it('carga un mes antiguo al pedirlo', async () => {
      const { repo } = await preparar();
      const aviso = vi.fn();
      repo.suscribir(aviso);
      await repo.cargarMes(viejo);
      expect(repo.mesCargado(viejo)).toBe(true);
      expect(aviso).toHaveBeenCalled();
      const datos = await repo.cargarTodo();
      expect(ids(datos.piezas)).toEqual(['reciente', 'vieja-pendiente', 'vieja-subida']);
      expect(ids(datos.eventos)).toEqual(['grabacion-vieja']);
    });

    it('la copia completa incluye los meses sin abrir', async () => {
      const { repo } = await preparar();
      expect(ids((await repo.cargarCompleto()).piezas)).toEqual(['reciente', 'vieja-pendiente', 'vieja-subida']);
    });

    it('reemplazar todo borra también lo de los meses sin abrir', async () => {
      const { sb, repo } = await preparar();
      await repo.reemplazarTodo(datosIniciales());
      expect([...sb.tabla.keys()].filter((k) => k.startsWith('sao|piezas|'))).toHaveLength(0);
    });

    it('marcar como subida una pieza pendiente antigua la saca de lo cargado', async () => {
      const { repo, copia } = await preparar();
      const p = (await repo.piezas.listar()).find((x) => x.id === 'vieja-pendiente')!;
      await repo.piezas.guardar({ ...p, estado: 'subido' });
      expect(ids(await repo.piezas.listar())).toEqual(['reciente']);
      await espera(200);
      expect((copia.docs.get('piezas/vieja-pendiente') as { estado: string }).estado).toBe('subido');
      await repo.cargarMes(viejo);
      expect(ids(await repo.piezas.listar())).toEqual(['reciente', 'vieja-pendiente', 'vieja-subida']);
    });
  });

  it('si Supabase no reconoce la sesión no vacía la copia ni siembra datos de ejemplo', async () => {
    const sb = falsoSupabase();
    const copia = copiaEnMemoria();
    await new RepositorioSupabase(sb.db, 'sao', copia).cargarTodo();
    await espera(200);
    const antes = copia.docs.size;

    sb.estado.sinSesion = true;
    const repo = new RepositorioSupabase(sb.db, 'sao', copia);
    const datos = await repo.cargarTodo();
    await espera(50);
    expect(datos.planes.length).toBe(datosIniciales().planes.length);
    expect(copia.docs.size).toBe(antes);

    // Primera vez en un dispositivo sin sesión válida: error, nada de datos de ejemplo.
    await expect(new RepositorioSupabase(sb.db, 'sao').cargarTodo()).rejects.toThrow();
  });
});

describe('marcaHora y camposCambiados', () => {
  it('la misma hora escrita de formas distintas es la misma', () => {
    expect(marcaHora('2026-12-11T14:20:00.123456+00:00')).toBe(marcaHora('2026-12-11 14:20:00.123456+00'));
    expect(marcaHora('2026-12-11T14:20:00.1234+00:00')).toBe(marcaHora('2026-12-11T14:20:00.123400+00:00'));
    expect(marcaHora('2026-12-11T14:20:00.123456+00:00')).not.toBe(marcaHora('2026-12-11T14:20:00.123457+00:00'));
    expect(marcaHora('2026-12-11T14:20:00Z')).toBe(marcaHora('2026-12-11T14:20:00.000000+00:00'));
  });
  it('compara campo a campo sin fijarse en el orden de las claves', () => {
    expect(camposCambiados({ a: 1, b: { x: 1, y: 2 }, c: 'x' }, { a: 1, b: { y: 2, x: 1 }, c: 'y', d: true })).toEqual(['c', 'd']);
    // Un campo que esta versión no conoce (de una versión más nueva) no se borra.
    expect(camposCambiados({ a: 1, b: 2 }, { a: 1 })).toEqual([]);
    expect(camposCambiados({ a: 1, precio: 30000 }, { a: 2 })).toEqual(['a']);
  });
});

describe('tipoDeError', () => {
  it('distingue sin red, sesión caducada, sin permiso y otros', () => {
    expect(tipoDeError({ message: 'TypeError: Failed to fetch' })).toBe('red');
    expect(tipoDeError({ message: 'AbortError: signal is aborted without reason' })).toBe('red');
    expect(tipoDeError(new Error('Tiempo de espera agotado: Supabase no responde'))).toBe('red');
    expect(tipoDeError({ code: 'PGRST303', message: 'JWT expired' })).toBe('sesion');
    expect(tipoDeError(new Error('Sin sesión: no se puede descargar'))).toBe('sesion');
    expect(tipoDeError({ code: '42501', message: 'new row violates row-level security policy' })).toBe('permiso');
    expect(tipoDeError({ code: '22P02', message: 'invalid input syntax for type json' })).toBe('otro');
  });
});
