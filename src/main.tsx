import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { AvisosProvider } from './componentes/Avisos';
import { ConfirmarProvider } from './componentes/Modal';
import { DatosProvider } from './estado/DatosProvider';
import { Acceso } from './estado/Acceso';
import './estilos/base.css';
import './estilos/componentes.css';
import './estilos/pantallas.css';
import './estilos/impresion.css';
import { aplicarNavidad } from './logica/navidad';

aplicarNavidad();

// HashRouter (/#/clientes): GitHub Pages no sabe redirigir rutas a index.html,
// así que con almohadilla se puede recargar cualquier pantalla sin un 404.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <AvisosProvider>
        <ConfirmarProvider>
          <Acceso>
            {(repositorio) => (
              <DatosProvider repositorio={repositorio}>
                <App />
              </DatosProvider>
            )}
          </Acceso>
        </ConfirmarProvider>
      </AvisosProvider>
    </HashRouter>
  </StrictMode>,
);
