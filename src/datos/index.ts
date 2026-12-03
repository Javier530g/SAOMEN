import type { Repositorio } from './Repositorio';
import { RepositorioLocal } from './RepositorioLocal';

/**
 * Repositorio por defecto (modo local). Cuál se usa de verdad lo decide
 * <Acceso> (src/estado/Acceso.tsx): Supabase si está configurado en
 * src/datos/supabaseConfig.ts, localStorage si no.
 */
export function crearRepositorio(): Repositorio {
  return new RepositorioLocal();
}

export type { Repositorio } from './Repositorio';
