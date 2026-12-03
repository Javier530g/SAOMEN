import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { Repositorio } from '../datos/Repositorio';
import { RepositorioLocal } from '../datos/RepositorioLocal';
import { RepositorioSupabase } from '../datos/RepositorioSupabase';
import { Isotipo } from '../componentes/Isotipo';
import { ESPACIO, supabaseConfig } from '../datos/supabaseConfig';

/**
 * Decide de dónde salen los datos:
 * - Sin configuración de Supabase → modo local (este navegador).
 * - Con Supabase → hay que entrar con Google y el email debe estar en la
 *   tabla `acceso`. Todos ven lo mismo en tiempo real.
 *
 * La sesión se guarda en el navegador y se renueva sola: no caduca por tiempo.
 */

interface Sesion {
  modo: 'local' | 'nube';
  email: string | null;
  nombre: string | null;
  cerrarSesion: () => void;
}

const Contexto = createContext<Sesion>({ modo: 'local', email: null, nombre: null, cerrarSesion: () => {} });
export const useSesion = () => useContext(Contexto);

let cliente: SupabaseClient | null = null;
function supabase() {
  if (!supabaseConfig) return null;
  cliente ??= createClient(supabaseConfig.url, supabaseConfig.clave, {
    // PKCE devuelve ?code=… en vez de #access_token=…, que chocaría con las
    // rutas con almohadilla (HashRouter).
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return cliente;
}

/** Quita de la barra de direcciones lo que añade Google al volver (?code=…). */
function limpiarUrl() {
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
}

/** Error que Supabase deja en la URL si el inicio de sesión falla. */
function errorEnUrl(): string | undefined {
  const p = new URLSearchParams(location.search);
  const error = p.get('error_description') ?? p.get('error');
  return error ? `No se ha podido entrar (${error}).` : undefined;
}

type Estado =
  | { fase: 'cargando' }
  | { fase: 'sin-sesion'; error?: string }
  | { fase: 'sin-permiso'; usuario: User }
  | { fase: 'error'; usuario: User }
  | { fase: 'dentro'; usuario: User };

export function Acceso({ children }: { children: (repo: Repositorio) => ReactNode }) {
  const sb = supabase();
  const [usuario, setUsuario] = useState<User | null | undefined>(undefined);
  const [estado, setEstado] = useState<Estado>(() => (sb ? { fase: 'cargando' } : { fase: 'sin-sesion' }));
  const [intento, setIntento] = useState(0);

  // Sesión: al abrir, al volver de Google y al cerrar sesión.
  useEffect(() => {
    if (!sb) return;
    const error = errorEnUrl();
    const { data } = sb.auth.onAuthStateChange((_evento, sesion) => {
      // Solo cambia el objeto si cambia la persona (la renovación del token no cuenta).
      setUsuario((antes) => (antes && sesion?.user && antes.id === sesion.user.id ? antes : (sesion?.user ?? null)));
      if (sesion) limpiarUrl();
      else if (error) setEstado({ fase: 'sin-sesion', error });
    });
    return () => data.subscription.unsubscribe();
  }, [sb]);

  // ¿Está su email en la lista de acceso?
  const uid = usuario?.id ?? null;
  useEffect(() => {
    if (!sb || usuario === undefined) return;
    if (!usuario) {
      setEstado((e) => (e.fase === 'sin-sesion' ? e : { fase: 'sin-sesion', error: errorEnUrl() }));
      limpiarUrl();
      return;
    }
    let vigente = true;
    setEstado({ fase: 'cargando' });
    sb.rpc('tiene_acceso').then(({ data, error }) => {
      if (!vigente) return;
      if (error) {
        console.error(error);
        setEstado({ fase: 'error', usuario });
      } else setEstado({ fase: data ? 'dentro' : 'sin-permiso', usuario });
    });
    return () => {
      vigente = false;
    };
  }, [sb, uid, intento]);

  const dentro = estado.fase === 'dentro';
  const repo = useMemo<Repositorio | null>(() => {
    if (!sb) return new RepositorioLocal();
    return dentro && uid ? new RepositorioSupabase(sb, ESPACIO) : null;
  }, [sb, dentro, uid]);
  // Al cambiar de usuario (o cerrar sesión) se cortan las conexiones del anterior.
  const anterior = useRef<Repositorio | null>(null);
  useEffect(() => {
    if (anterior.current !== repo && anterior.current instanceof RepositorioSupabase) anterior.current.cerrar();
    anterior.current = repo;
  }, [repo]);

  const salir = () => void sb?.auth.signOut();
  const entrar = async () => {
    if (!sb) return;
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } },
    });
    if (error) setEstado({ fase: 'sin-sesion', error: `No se ha podido entrar (${error.message}).` });
  };

  if (!sb && repo) {
    return (
      <Contexto.Provider value={{ modo: 'local', email: null, nombre: null, cerrarSesion: () => {} }}>
        {children(repo)}
      </Contexto.Provider>
    );
  }

  if (estado.fase === 'dentro' && repo) {
    const meta = estado.usuario.user_metadata ?? {};
    return (
      <Contexto.Provider
        value={{
          modo: 'nube',
          email: estado.usuario.email ?? null,
          nombre: (meta.full_name ?? meta.name ?? null) as string | null,
          cerrarSesion: salir,
        }}
      >
        {children(repo)}
      </Contexto.Provider>
    );
  }

  return (
    <div className="acceso">
      <div className="acceso-tarjeta">
        <span className="marca acceso-marca">
          <Isotipo />
        </span>
        <span className="marca-sub">Planificador de contenido</span>
        {estado.fase === 'cargando' && <p className="tenue">Conectando…</p>}
        {estado.fase === 'sin-sesion' && (
          <>
            <p className="tenue">Entra con tu cuenta de Google para ver y editar la planificación del equipo.</p>
            <button className="boton boton-primario boton-bloque" onClick={entrar}>
              Entrar con Google
            </button>
            {estado.error && <p className="texto-retrasada pequeno">{estado.error}</p>}
          </>
        )}
        {estado.fase === 'sin-permiso' && (
          <>
            <p>
              La cuenta <b>{estado.usuario.email}</b> no tiene acceso.
            </p>
            <p className="tenue pequeno">Pide que añadan este email a la lista de acceso y vuelve a entrar.</p>
            <button className="boton boton-bloque" onClick={salir}>
              Entrar con otra cuenta
            </button>
          </>
        )}
        {estado.fase === 'error' && (
          <>
            <p>No se ha podido conectar con la base de datos.</p>
            <p className="tenue pequeno">Comprueba la conexión a internet y vuelve a intentarlo.</p>
            <button className="boton boton-primario boton-bloque" onClick={() => setIntento((n) => n + 1)}>
              Reintentar
            </button>
            <button className="boton boton-bloque" onClick={salir}>
              Cerrar sesión
            </button>
          </>
        )}
      </div>
    </div>
  );
}
