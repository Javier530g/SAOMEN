import { useEffect, useState } from 'react';
import { useNavigationType, useSearchParams } from 'react-router-dom';
import type { Pieza } from '../modelo/tipos';
import { PLANTILLA_GUION, etiquetaCampo, etiquetaEstado } from '../modelo/catalogo';
import { useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { fechaCorta } from '../logica/fechas';
import { conEstado, estadoAlMenos, estadosDe, ordenarPiezas, seGraba, tituloVisible } from '../logica/piezas';
import { Icono, ICONO_TIPO } from './Icono';
import { TextoAuto, Vacio } from './comunes';
import { LecturaGuion } from './LecturaGuion';

/**
 * Todos los guiones del mes en una sola página, pensada para el día de
 * grabación: por defecto solo lo pendiente de grabar (reels e historias que
 * se graban), letra grande y botón para marcar grabado al terminar.
 * Con `?pieza=` en la dirección (desde «Por grabar» de Hoy) baja hasta ese
 * guion y lo resalta.
 */
export function GuionesMes({ piezas }: { piezas: Pieza[] }) {
  const { datos, acciones } = useDatos();
  const { abrirPieza } = useTrabajo();
  const [params] = useSearchParams();
  const destino = params.get('pieza');
  const navegacion = useNavigationType();
  const [leyendo, setLeyendo] = useState<Pieza | null>(null);

  const conGuion = ordenarPiezas(piezas).filter((p) => datos.ajustes.camposActivos[p.tipo].includes('guion'));
  const pendientes = conGuion.filter((p) => seGraba(p) && !estadoAlMenos(p, 'grabado'));
  // Si el guion buscado ya está grabado, se ven todos para que aparezca.
  const [soloPendientes, setSoloPendientes] = useState(() => !destino || pendientes.some((p) => p.id === destino));
  const lista = soloPendientes ? pendientes : conGuion;

  useEffect(() => {
    // Al volver con «atrás» se respeta el scroll que se tenía.
    if (!destino || navegacion === 'POP') return;
    document.getElementById(`guion-${destino}`)?.scrollIntoView({ block: 'start' });
  }, [destino, navegacion]);

  if (conGuion.length === 0) {
    return (
      <Vacio titulo="No hay piezas con guion" icono="guion">
        <p>El campo guion se activa por tipo de pieza en Ajustes.</p>
      </Vacio>
    );
  }

  return (
    <div className="guiones">
      <div className="barra-herramientas">
        <div className="segmentado">
          <button className={soloPendientes ? 'activo' : ''} onClick={() => setSoloPendientes(true)}>
            Por grabar ({pendientes.length})
          </button>
          <button className={!soloPendientes ? 'activo' : ''} onClick={() => setSoloPendientes(false)}>
            Todos ({conGuion.length})
          </button>
        </div>
      </div>
      {lista.length === 0 && <p className="tenue centrado">Todo grabado. 🎉</p>}
      {lista.map((p) => (
        <article key={p.id} id={`guion-${p.id}`} className={`tarjeta guion fila-${p.estado} ${p.id === destino ? 'guion-destacado' : ''}`}>
          <header className="guion-cabecera">
            <Icono nombre={ICONO_TIPO[p.tipo]} />
            <div className="guion-titulo">
              <h3>{tituloVisible(p)}</h3>
              <span className="tenue pequeno">
                {p.fecha ? fechaCorta(p.fecha) : 'Sin fecha'} · {etiquetaEstado(p.estado, p.tipo)}
                {p.musica && ` · Música: ${p.musica}`}
              </span>
            </div>
            <button className="boton-icono" onClick={() => setLeyendo(p)} aria-label="Leer a pantalla completa" title="Pantalla completa">
              <Icono nombre="pantalla" />
            </button>
            <button className="boton-icono" onClick={() => abrirPieza(p.id)} aria-label="Abrir ficha" title="Abrir ficha">
              <Icono nombre="editar" />
            </button>
          </header>
          {p.contenido && <p className="guion-idea">{p.contenido}</p>}
          <TextoAuto
            className="guion-texto"
            value={p.guion}
            placeholder={`${etiquetaCampo('guion', p.tipo)}…`}
            onChange={(e) => acciones.guardarPieza({ ...p, guion: e.target.value })}
            aria-label={`Guion de ${tituloVisible(p)}`}
          />
          <footer className="guion-pie">
            {!p.guion.trim() && (
              <button className="boton boton-pequeno" onClick={() => acciones.guardarPieza({ ...p, guion: PLANTILLA_GUION })}>
                Usar plantilla
              </button>
            )}
            {estadosDe(p).includes('grabado') && !estadoAlMenos(p, 'grabado') && (
              <button className="boton boton-pequeno boton-suave" onClick={() => acciones.guardarPieza(conEstado(p, 'grabado'))}>
                <Icono nombre="camara" tam={16} /> Marcar {etiquetaEstado('grabado', p.tipo).toLowerCase()}
              </button>
            )}
          </footer>
        </article>
      ))}
      {leyendo && <LecturaGuion pieza={datos.piezas.find((x) => x.id === leyendo.id) ?? leyendo} onCerrar={() => setLeyendo(null)} />}
    </div>
  );
}
