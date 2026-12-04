import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { RepositorioSupabase as RepositorioReal } from './RepositorioSupabase';
import { copiaEnMemoria, type CopiaLocal } from './copiaLocal';
import { datosIniciales } from './semilla';

type Fila = { espacio: string; coleccion: string; id: string; datos: unknown; origen: string | null };
type Cambio = { eventType: 'INSERT' | 'UPDATE' | 'DELETE'; new: Partial<Fila>; old: Partial<Fila> };

/** En los tests la copia del dispositivo va en memoria. */
class RepositorioSupabase extends RepositorioReal {
  constructor(db: SupabaseClient, espacio: string, copia: CopiaLocal = copiaEnMemoria()) {
    super(db, espacio, copia);
  }
}

const SIN_RED = { message: 'TypeError: Failed to fetch' };

/** Supabase de mentira: una tabla en memoria y un canal de tiempo real. Se le puede cortar la red y la sesión. */
function falsoSupabase() {
  const tabla = new Map<string, Fila>();
  const estado = { sinRed: false, sinSesion: false };
  const clave = (f: Pick<Fila, 'espacio' | 'coleccion' | 'id'>) => `${f.espacio}|${f.coleccion}|${f.id}`;
  let alCambiar: ((c: Cambio) => void) | null = null;
  const emitir = (c: Cambio) => alCambiar?.(c);

  const db = {
    auth: { getSession: async () => ({ data: { session: estado.sinSesion ? null : {} } }) },
    channel: () => {
      const canal = {
        on: (_t: string, _f: unknown, cb: (c: Cambio) => void) => ((alCambiar = cb), canal),
        subscribe: (cb: (estado: string) => void) => (cb('SUBSCRIBED'), canal),
      };
      return canal;
    },
    removeChannel: async () => {},
    from: () => {
      const filtros: [string, unknown][] = [];
      let enIds: string[] | null = null;
      let rango: [number, number] = [0, Infinity];
      const coincide = (f: Fila) =>
        filtros.every(([k, v]) => (f as unknown as Record<string, unknown>)[k] === v) && (!enIds || enIds.includes(f.id));
      const consulta = {
        select: () => consulta,
        eq: (k: string, v: unknown) => (filtros.push([k, v]), consulta),
        in: (_k: string, ids: string[]) => ((enIds = ids), consulta),
        order: () => consulta,
        range: (a: number, b: number) => ((rango = [a, b]), consulta),
        then: (ok: (r: { data: Fila[] | null; error: unknown }) => void) =>
          ok(
            estado.sinRed
              ? { data: null, error: SIN_RED }
              : { data: [...tabla.values()].filter(coincide).slice(rango[0], rango[1] + 1), error: null },
          ),
        upsert: async (filas: Fila[]) => {
          if (estado.sinRed) return { error: SIN_RED };
          for (const f of filas) {
            const existia = tabla.has(clave(f));
            const copia = structuredClone(f);
            tabla.set(clave(f), copia);
            emitir({ eventType: existia ? 'UPDATE' : 'INSERT', new: copia, old: {} });
          }
          return { error: null };
        },
        delete: () => {
          const borrar = {
            eq: (k: string, v: unknown) => (filtros.push([k, v]), borrar),
            in: (_k: string, ids: string[]) => {
              if (estado.sinRed) return Promise.resolve({ error: SIN_RED });
              enIds = ids;
              for (const f of [...tabla.values()].filter(coincide)) {
                tabla.delete(clave(f));
                emitir({ eventType: 'DELETE', new: {}, old: f });
              }
              return Promise.resolve({ error: null });
            },
          };
          return borrar;
        },
      };
      return consulta;
    },
  };
  return { db: db as unknown as SupabaseClient, tabla, emitir, estado };
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('RepositorioSupabase', () => {
  /** Eventos de la ventana (online, pagehide…) para poder lanzarlos a mano. */
  let ventana: Record<string, (() => void)[]>;
  beforeEach(() => {
    ventana = {};
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal('window', {
      addEventListener: (tipo: string, f: () => void) => (ventana[tipo] ??= []).push(f),
      removeEventListener() {},
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => vi.unstubAllGlobals());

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
    expect(repo.estadoConexion()).toEqual({ enLinea: false, pendientes: 1 });
    expect(copia.salida.has(`planes/${plan.id}`)).toBe(true);
    expect((copia.docs.get(`planes/${plan.id}`) as { nombre: string }).nombre).toBe('Sin red');
    expect(conexion).toHaveBeenCalled();

    sb.estado.sinRed = false;
    ventana.online.forEach((f) => f());
    await espera(50);
    expect((sb.tabla.get(`sao|planes|${plan.id}`)?.datos as { nombre: string }).nombre).toBe('Sin red');
    expect(repo.estadoConexion()).toEqual({ enLinea: true, pendientes: 0 });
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
    await new RepositorioSupabase(sb.db, 'sao', copia).cargarTodo();
    await espera(200);
    const [a, b] = [...sb.tabla.values()].filter((f) => f.coleccion === 'planes');
    sb.tabla.set(`sao|planes|${a.id}`, { ...a, datos: { ...(a.datos as object), nombre: 'Cambiado fuera' } });
    sb.tabla.delete(`sao|planes|${b.id}`);

    const repo = new RepositorioSupabase(sb.db, 'sao', copia);
    const aviso = vi.fn();
    repo.suscribir(aviso);
    await repo.cargarTodo(); // abre con la copia…
    await espera(50); // …y se actualiza por detrás
    const planes = await repo.planes.listar();
    expect(planes.find((p) => p.id === a.id)?.nombre).toBe('Cambiado fuera');
    expect(planes.some((p) => p.id === b.id)).toBe(false);
    expect(aviso).toHaveBeenCalled();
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
