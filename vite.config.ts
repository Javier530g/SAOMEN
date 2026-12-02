import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * Nombre del repositorio de GitHub. GitHub Pages sirve la web en
 * https://<usuario>.github.io/<NOMBRE_REPOSITORIO>/, así que la app
 * debe construirse con esa ruta base. Si renombras el repositorio,
 * cambia solo esta constante.
 */
const NOMBRE_REPOSITORIO = 'SAOMEN';

export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === 'build' ? `/${NOMBRE_REPOSITORIO}/` : '/',
  // Con Firebase el paquete ocupa ~950 kB (~280 kB comprimido): normal para esta app.
  build: { chunkSizeWarningLimit: 1200 },
  test: { environment: 'node' },
}));
