import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  getDocs,
  initializeFirestore,
  limit,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  type Firestore,
} from 'firebase/firestore';
import type { Repositorio } from '../datos/Repositorio';
import { RepositorioLocal } from '../datos/RepositorioLocal';
import { RepositorioFirebase } from '../datos/RepositorioFirebase';
import { Isotipo } from '../componentes/Isotipo';
import { ESPACIO, firebaseConfig } from '../datos/firebaseConfig';

/**
 * Decide de dónde salen los datos:
 * - Sin configuración de Firebase → modo local (este navegador).
 * - Con Firebase → hay que entrar con Google y el email debe estar en la
 *   lista de acceso (config/acceso en Firestore). Todos ven lo mismo en
 *   tiempo real.
 */

interface Sesion {
  modo: 'local' | 'nube';
  email: string | null;
  nombre: string | null;
  cerrarSesion: () => void;
}

const Contexto = createContext<Sesion>({ modo: 'local', email: null, nombre: null, cerrarSesion: () => {} });
export const useSesion = () => useContext(Contexto);

let instancia: { app: FirebaseApp; db: Firestore } | null = null;
function firebase() {
  if (!firebaseConfig) return null;
  if (!instancia) {
    const app = initializeApp(firebaseConfig);
    // Caché local persistente: la app abre al instante y aguanta cortes de conexión.
    const db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true,
    });
    instancia = { app, db };
  }
  return instancia;
}

type Estado =
  | { fase: 'cargando' }
  | { fase: 'sin-sesion'; error?: string }
  | { fase: 'sin-permiso'; usuario: User }
  | { fase: 'dentro'; usuario: User };

export function Acceso({ children }: { children: (repo: Repositorio) => ReactNode }) {
  const fb = firebase();
  const [estado, setEstado] = useState<Estado>({ fase: fb ? 'cargando' : 'sin-sesion' });

  useEffect(() => {
    if (!fb) return;
    const auth = getAuth(fb.app);
    return onAuthStateChanged(auth, async (usuario) => {
      if (!usuario) return setEstado({ fase: 'sin-sesion' });
      setEstado({ fase: 'cargando' });
      try {
        // Lectura de prueba: si el email no está en la lista, las reglas la rechazan.
        await getDocs(query(collection(fb.db, 'espacios', ESPACIO, 'planes'), limit(1)));
        setEstado({ fase: 'dentro', usuario });
      } catch (e) {
        console.error(e);
        setEstado({ fase: 'sin-permiso', usuario });
      }
    });
  }, [fb]);

  const uid = estado.fase === 'dentro' ? estado.usuario.uid : null;
  const repo = useMemo<Repositorio | null>(() => {
    if (!fb) return new RepositorioLocal();
    return uid ? new RepositorioFirebase(fb.db, ESPACIO) : null;
  }, [fb, uid]);
  // Al cambiar de usuario (o cerrar sesión) se cortan las conexiones del anterior.
  const anterior = useRef<Repositorio | null>(null);
  useEffect(() => {
    if (anterior.current !== repo && anterior.current instanceof RepositorioFirebase) anterior.current.cerrar();
    anterior.current = repo;
  }, [repo]);

  const salir = () => fb && signOut(getAuth(fb.app));
  const entrar = async () => {
    if (!fb) return;
    try {
      await signInWithPopup(getAuth(fb.app), new GoogleAuthProvider());
    } catch (e) {
      const codigo = (e as { code?: string }).code ?? '';
      if (codigo !== 'auth/popup-closed-by-user' && codigo !== 'auth/cancelled-popup-request') {
        setEstado({ fase: 'sin-sesion', error: `No se ha podido entrar (${codigo || 'error desconocido'}).` });
      }
    }
  };

  if (!fb && repo) {
    return (
      <Contexto.Provider value={{ modo: 'local', email: null, nombre: null, cerrarSesion: () => {} }}>
        {children(repo)}
      </Contexto.Provider>
    );
  }

  if (estado.fase === 'dentro' && repo) {
    return (
      <Contexto.Provider
        value={{ modo: 'nube', email: estado.usuario.email, nombre: estado.usuario.displayName, cerrarSesion: salir }}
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
      </div>
    </div>
  );
}
