import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { RepositorioSupabase } from './RepositorioSupabase';
import { datosIniciales } from './semilla';

type Fila = { espacio: string; coleccion: string; id: string; datos: unknown; origen: string | null };
type Cambio = { eventType: 'INSERT' | 'UPDATE' | 'DELETE'; new: Partial<Fila>; old: Partial<Fila> };

/** Supabase de mentira: una tabla en memoria y un canal de tiempo real. */
function falsoSupabase() {
  const tabla = new Map<string, Fila>();
  const clave = (f: Pick<Fila, 'espacio' | 'coleccion' | 'id'>) => `${f.espacio}|${f.coleccion}|${f.id}`;
  let alCambiar: ((c: Cambio) => void) | null = null;
  const emitir = (c: Cambio) => alCambiar?.(c);

  const db = {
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
        then: (ok: (r: { data: Fila[]; error: null }) => void) =>
          ok({ data: [...tabla.values()].filter(coincide).slice(rango[0], rango[1] + 1), error: null }),
        upsert: async (filas: Fila[]) => {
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
  return { db: db as unknown as SupabaseClient, tabla, emitir };
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('RepositorioSupabase', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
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
});
