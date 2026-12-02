import type { Repositorio } from './Repositorio';
import { RepositorioLocal } from './RepositorioLocal';

/**
 * Punto único donde se elige la implementación del repositorio.
 * Para usar Firebase: `export const repositorio = new RepositorioFirebase(...)`.
 */
export function crearRepositorio(): Repositorio {
  return new RepositorioLocal();
}

export type { Repositorio } from './Repositorio';
