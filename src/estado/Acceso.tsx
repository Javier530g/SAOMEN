import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { Repositorio } from '../datos/Repositorio';
import { RepositorioLocal } from '../datos/RepositorioLocal';
import { RepositorioSupabase, type EstadoConexion } from '../datos/RepositorioSupabase';
import { copiaIndexedDB } from '../datos/copiaLocal';
import { Isotipo } from '../componentes/Isotipo';
import { ESPACIO, supabaseConfig } from '../datos/supabaseConfig';
import { desactivarAlSalir } from '../notificaciones/notificaciones';

/**
 * Decide de dónde salen los datos:
 * - Sin configuración de Supabase → modo local (este navegador).
 * - Con Supabase → hay que entrar con Google y el email debe estar en la
 *   tabla `acceso`. Todos ven lo mismo en tiempo real.
 *
 * La sesión se guarda en el navegador y se renueva sola: no caduca por tiempo.
 *
 * Sin cobertura: si en este dispositivo ya se entró con acceso, se deja pasar
 * con la copia guardada aunque no se pueda comprobar nada con Supabase; al
 * volver la red, la sesión se renueva y los cambios se envían solos.
 */

interface Sesion {
  modo: 'local' | 'nube';
  /** Id de la cuenta (no el email): sirve para saber qué notas son mías. */
  uid: string | null;
  email: string | null;
  nombre: string | null;
  cerrarSesion: () => void;
  /** Solo en la nube: si hay conexión y cuántos cambios faltan por enviar. */
  conexion: EstadoConexion | null;
  /** Solo en la nube: envía lo pendiente y lo vuelve a descargar todo. */
  sincronizarAhora?: () => Promise<void>;
  /**
   * Solo en la nube: vuelve a entrar con Google sin cerrar sesión, para
   * renovar una sesión caducada sin perder lo que falta por enviar.
   */
  volverAEntrar?: () => void;
}

const Contexto = createContext<Sesion>({ modo: 'local', uid: 'local', email: null, nombre: null, cerrarSesion: () => {}, conexion: null });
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

/** El cliente de Supabase (null en modo local), para lo que no son los datos: las notificaciones. */
export const clienteSupabase = supabase;

/** Última cuenta a la que Supabase confirmó el acceso en este dispositivo. */
const CLAVE_ACCESO = 'saomen:acceso';
const accesoRecordado = () => localStorage.getItem(CLAVE_ACCESO);

/**
 * Sin red, Supabase no da por buena una sesión cuyo token ha caducado (dura
 * una hora) aunque la siga guardando para renovarla luego. Si es la de alguien
 * que ya tenía acceso aquí, se usa esa persona mientras vuelve la conexión.
 */
function usuarioSinConexion(): User | null {
  if (!supabaseConfig) return null;
  try {
    const ref = new URL(supabaseConfig.url).hostname.split('.')[0];
    const guardada = JSON.parse(localStorage.getItem(`sb-${ref}-auth-token`) ?? 'null') as { user?: User } | null;
    const usuario = guardada?.user;
    return usuario && usuario.id === accesoRecordado() ? usuario : null;
  } catch {
    return null;
  }
}

/** Olvida el acceso y borra la copia de los datos de este dispositivo. */
function olvidarDispositivo() {
  localStorage.removeItem(CLAVE_ACCESO);
  copiaIndexedDB(ESPACIO)
    .borrar()
    .catch((e) => console.error(e));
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
      const actual = sesion?.user ?? usuarioSinConexion();
      setUsuario((antes) => (antes && actual && antes.id === actual.id ? antes : actual));
      if (sesion) limpiarUrl();
      else if (error) setEstado({ fase: 'sin-sesion', error });
    });
    return () => data.subscription.unsubscribe();
  }, [sb]);

  // ¿Está su email en la lista de acceso?
  // undefined = aún no se sabe; null = nadie ha entrado. Deben ser distintos
  // para que el efecto se repita al confirmarse que no hay sesión.
  const uid = usuario === undefined ? undefined : (usuario?.id ?? null);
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
        // Sin conexión: si ya entró antes en este dispositivo, adelante con la copia guardada.
        console.warn(error);
        setEstado({ fase: accesoRecordado() === usuario.id ? 'dentro' : 'error', usuario });
      } else if (data) {
        localStorage.setItem(CLAVE_ACCESO, usuario.id);
        setEstado({ fase: 'dentro', usuario });
      } else {
        olvidarDispositivo();
        setEstado({ fase: 'sin-permiso', usuario });
      }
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

  // Si hay conexión y cambios por enviar (de los que el resto aún no sabe).
  const [conexion, setConexion] = useState<EstadoConexion | null>(null);
  useEffect(() => {
    if (!(repo instanceof RepositorioSupabase)) return setConexion(null);
    const actualizar = () => setConexion(repo.estadoConexion());
    actualizar();
    const quitar = repo.suscribirConexion(actualizar);
    return () => void quitar();
  }, [repo]);

  const salir = () => {
    const pendientes = repo instanceof RepositorioSupabase ? repo.estadoConexion().pendientes : 0;
    if (
      pendientes &&
      !window.confirm(
        `Hay ${pendientes === 1 ? '1 cambio' : `${pendientes} cambios`} sin enviar por falta de conexión. Si cierras sesión se perderán. ¿Cerrar sesión igualmente?`,
      )
    )
      return;
    if (repo instanceof RepositorioSupabase) repo.cerrar();
    olvidarDispositivo();
    // Este dispositivo deja de recibir notificaciones (antes de cerrar la sesión, que hace falta para quitarlo).
    void desactivarAlSalir(sb).finally(() => sb?.auth.signOut());
  };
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
      <Contexto.Provider value={{ modo: 'local', uid: 'local', email: null, nombre: null, cerrarSesion: () => {}, conexion: null }}>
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
          uid: estado.usuario.id,
          email: estado.usuario.email ?? null,
          nombre: (meta.full_name ?? meta.name ?? null) as string | null,
          cerrarSesion: salir,
          conexion,
          sincronizarAhora: repo instanceof RepositorioSupabase ? () => repo.sincronizarAhora() : undefined,
          volverAEntrar: () => void entrar(),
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
