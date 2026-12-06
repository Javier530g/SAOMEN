import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * Nombre del repositorio de GitHub. GitHub Pages sirve la web en
 * https://<usuario>.github.io/<NOMBRE_REPOSITORIO>/, así que la app
 * debe construirse con esa ruta base. Si renombras el repositorio,
 * cambia solo esta constante.
 */
const NOMBRE_REPOSITORIO = 'SAOMEN';

/** Versión que se ve en Ajustes (fecha de publicación y commit), para saber si un dispositivo va atrasado. */
function version() {
  const fecha = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Madrid' }).slice(0, 16);
  try {
    return `${fecha} · ${execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()}`;
  } catch {
    return fecha;
  }
}

export default defineConfig(({ command }) => ({
  plugins: [react()],
  define: { __VERSION__: JSON.stringify(version()) },
  base: command === 'build' ? `/${NOMBRE_REPOSITORIO}/` : '/',
  test: { environment: 'node' },
}));
