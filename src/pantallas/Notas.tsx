import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useParams } from 'react-router-dom';
import { Atras, useIr, usePorSesion } from '../estado/Navegacion';
import { RELEVANCIAS, type Nota, type Relevancia } from '../modelo/tipos';
import { ETIQUETA_RELEVANCIA } from '../modelo/catalogo';
import { useDatos } from '../estado/DatosProvider';
import { useSesion } from '../estado/Acceso';
import { marcarLeida, useHilos } from '../estado/notasLeidas';
import { cuando, nuevaNota, type Hilo } from '../logica/notas';
import { TextoAuto, Vacio } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { Menu, type OpcionMenu } from '../componentes/Menu';
import { useConfirmar } from '../componentes/Modal';
import { useAviso } from '../componentes/Avisos';
import { conTecladoFisico } from '../componentes/useMedia';

/** Enter envía con teclado físico (Mayúsculas+Enter, salto de línea); en el móvil, el botón. */
function alPulsarEnter(enviar: () => void) {
  return (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    if (e.metaKey || e.ctrlKey || (!e.shiftKey && conTecladoFisico())) {
      e.preventDefault();
      enviar();
    }
  };
}

/** Quién lo escribió: «Tú» si es mío. */
const nombreDe = (n: Nota, yo: string | null) => (yo && n.autorId === yo ? 'Tú' : n.autor || 'Alguien');
const respuestasTexto = (n: number) => `${n} ${n === 1 ? 'respuesta' : 'respuestas'}`;

/**
 * Notas del equipo: lo importante que no se puede olvidar. Cada nota tiene
 * un nivel (cuanto más importante, más destaca) y se puede responder como
 * en un chat. Lo nuevo de los demás se marca hasta que se abre.
 */
export function PantallaNotas() {
  const { acciones } = useDatos();
  const sesion = useSesion();
  const ir = useIr();
  const { hilos } = useHilos();
  const [texto, setTexto] = useState('');
  const [relevancia, setRelevancia] = useState<Relevancia>('media');
  const [verResueltas, setVerResueltas] = usePorSesion('notas:resueltas', false);

  // Una resuelta con mensajes nuevos se queda arriba hasta que se lee.
  const abiertas = hilos.filter((h) => !h.nota.resuelta || h.nuevos > 0);
  const resueltas = hilos.filter((h) => h.nota.resuelta && h.nuevos === 0);

  function apuntar() {
    if (!texto.trim()) return;
    acciones.guardarNota(nuevaNota(texto, { id: sesion.uid, nombre: sesion.nombre }, { relevancia }));
    setTexto('');
    setRelevancia('media');
  }

  return (
    <div className="pantalla notas">
      <header className="cabecera">
        <Atras />
        <h1>Notas</h1>
      </header>

      <section className="tarjeta nota-nueva">
        <TextoAuto
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={alPulsarEnter(apuntar)}
          placeholder="Apunta algo importante para el equipo…"
          aria-label="Nueva nota"
        />
        <div className="nota-nueva-pie">
          <div className="segmentado relevancias" role="radiogroup" aria-label="Relevancia">
            {RELEVANCIAS.map((r) => (
              <button
                key={r}
                role="radio"
                aria-checked={relevancia === r}
                className={relevancia === r ? 'activo' : ''}
                onClick={() => setRelevancia(r)}
              >
                <span className={`relevancia-punto relevancia-${r}`} />
                {ETIQUETA_RELEVANCIA[r]}
              </button>
            ))}
          </div>
          <button className="boton boton-primario" disabled={!texto.trim()} onClick={apuntar}>
            <Icono nombre="mas" /> Apuntar
          </button>
        </div>
        <p className="tenue pequeno">Sin teléfonos, emails ni datos bancarios.</p>
      </section>

      {hilos.length === 0 ? (
        <Vacio titulo="Todavía no hay notas" icono="notas">
          <p className="tenue">Apunta aquí lo que no se puede olvidar. El resto del equipo lo verá y podrá responder.</p>
        </Vacio>
      ) : (
        <>
          <div className="lista-notas">
            {abiertas.map((h) => (
              <TarjetaNota key={h.nota.id} hilo={h} yo={sesion.uid} onAbrir={() => ir(`/notas/${h.nota.id}`)} />
            ))}
            {abiertas.length === 0 && <p className="tenue">Todo resuelto.</p>}
          </div>
          {resueltas.length > 0 && (
            <section className="notas-resueltas">
              <button className="boton boton-suave boton-pequeno" onClick={() => setVerResueltas(!verResueltas)} aria-expanded={verResueltas}>
                <span className={`notas-flecha ${verResueltas ? 'abierta' : ''}`}>
                  <Icono nombre="der" tam={16} />
                </span>
                Resueltas ({resueltas.length})
              </button>
              {verResueltas && (
                <div className="lista-notas">
                  {resueltas.map((h) => (
                    <TarjetaNota key={h.nota.id} hilo={h} yo={sesion.uid} onAbrir={() => ir(`/notas/${h.nota.id}`)} />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function TarjetaNota({ hilo: h, yo, onAbrir }: { hilo: Hilo & { nuevos: number }; yo: string | null; onAbrir: () => void }) {
  const n = h.nota;
  const ultima = h.respuestas[h.respuestas.length - 1];
  return (
    <button className={`nota nota-${n.relevancia} ${n.resuelta ? 'nota-resuelta' : ''}`} onClick={onAbrir}>
      <span className="nota-cabecera">
        <span className={`relevancia-etiqueta relevancia-${n.relevancia}`}>{ETIQUETA_RELEVANCIA[n.relevancia]}</span>
        {n.resuelta && (
          <span className="nota-estado">
            <Icono nombre="check" tam={14} /> Resuelta
          </span>
        )}
        {h.nuevos > 0 && <span className="nota-nuevos">{h.nuevos === 1 ? '1 nuevo' : `${h.nuevos} nuevos`}</span>}
      </span>
      <span className="nota-texto">{n.texto}</span>
      {ultima && (
        <span className="nota-ultima">
          <b>{nombreDe(ultima, yo)}:</b> {ultima.texto}
        </span>
      )}
      <span className="nota-meta">
        {nombreDe(n, yo)} · {cuando(n.creadoEn)}
        {h.respuestas.length > 0 && (
          <>
            {' · '}
            <Icono nombre="notas" tam={14} /> {respuestasTexto(h.respuestas.length)}
          </>
        )}
      </span>
    </button>
  );
}

/** Una nota con sus respuestas, como una conversación. */
export function PantallaNota() {
  const { id } = useParams();
  const { acciones } = useDatos();
  const sesion = useSesion();
  const ir = useIr();
  const confirmar = useConfirmar();
  const aviso = useAviso();
  const { hilos } = useHilos();
  const h = hilos.find((x) => x.nota.id === id);
  const [texto, setTexto] = useState('');
  const [editando, setEditando] = useState<string | null>(null);
  const fin = useRef<HTMLDivElement>(null);
  const cuantas = h?.respuestas.length ?? 0;
  const primera = useRef(true);

  // Abrirla (o estar dentro cuando llega algo) la marca como leída.
  const ultima = h?.ultima;
  useEffect(() => {
    if (id && ultima) marcarLeida(id, ultima);
  }, [id, ultima]);
  // Al llegar o enviar un mensaje, se baja hasta él.
  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    fin.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [cuantas]);

  if (!h) {
    return (
      <div className="pantalla">
        <header className="cabecera">
          <Atras alternativa="/notas" />
          <h1>Nota</h1>
        </header>
        <Vacio titulo="Esta nota ya no existe" icono="notas">
          <button className="boton" onClick={() => ir('/notas')}>
            Ver las notas
          </button>
        </Vacio>
      </div>
    );
  }
  const n = h.nota;
  const mia = (m: Nota) => !!sesion.uid && m.autorId === sesion.uid;

  function responder() {
    if (!texto.trim()) return;
    acciones.guardarNota(nuevaNota(texto, { id: sesion.uid, nombre: sesion.nombre }, { notaId: n.id }));
    setTexto('');
  }

  function alternarResuelta() {
    acciones.guardarNota({ ...n, resuelta: !n.resuelta });
    aviso(n.resuelta ? 'Nota abierta otra vez' : 'Nota resuelta', 'ok', () => acciones.guardarNota(n));
  }

  async function eliminar() {
    const r = h!.respuestas.length;
    const ok = await confirmar({
      titulo: '¿Eliminar la nota?',
      mensaje: r ? `Se borrará para todo el equipo, con sus ${respuestasTexto(r)}.` : 'Se borrará para todo el equipo.',
      aceptar: 'Eliminar',
      peligro: true,
    });
    if (!ok) return;
    const todo = [n, ...h!.respuestas];
    acciones.eliminarNotas(todo.map((m) => m.id));
    aviso('Nota eliminada', 'ok', () => acciones.guardarNotas(todo));
    ir('/notas');
  }

  function borrarRespuesta(r: Nota) {
    acciones.eliminarNotas([r.id]);
    aviso('Mensaje borrado', 'ok', () => acciones.guardarNotas([r]));
  }

  function guardarEdicion() {
    if (editando === null || !editando.trim()) return;
    acciones.guardarNota({ ...n, texto: editando.trim() });
    setEditando(null);
  }

  const opciones: OpcionMenu[] = [
    ...RELEVANCIAS.filter((r) => r !== n.relevancia).map(
      (r): OpcionMenu => ({ texto: `Pasar a «${ETIQUETA_RELEVANCIA[r]}»`, alPulsar: () => acciones.guardarNota({ ...n, relevancia: r }) }),
    ),
    ...(mia(n) ? [{ texto: 'Editar el texto', icono: 'editar' as const, alPulsar: () => setEditando(n.texto) }] : []),
    { texto: 'Eliminar la nota', icono: 'papelera', peligro: true, alPulsar: eliminar },
  ];

  return (
    <div className="pantalla notas">
      <header className="cabecera">
        <Atras alternativa="/notas" />
        <h1>Nota</h1>
        <div className="cabecera-acciones">
          <button className="boton" onClick={alternarResuelta}>
            {n.resuelta ? (
              'Abrir otra vez'
            ) : (
              <>
                <Icono nombre="check" tam={18} /> <span className="texto-boton">Resuelta</span>
              </>
            )}
          </button>
          <Menu opciones={opciones} />
        </div>
      </header>

      <article className={`nota nota-principal nota-${n.relevancia} ${n.resuelta ? 'nota-resuelta' : ''}`}>
        <span className="nota-cabecera">
          <span className={`relevancia-etiqueta relevancia-${n.relevancia}`}>{ETIQUETA_RELEVANCIA[n.relevancia]}</span>
          {n.resuelta && (
            <span className="nota-estado">
              <Icono nombre="check" tam={14} /> Resuelta
            </span>
          )}
        </span>
        {editando !== null ? (
          <div className="nota-editar">
            <TextoAuto value={editando} onChange={(e) => setEditando(e.target.value)} aria-label="Texto de la nota" autoFocus />
            <div className="fila-botones-izq">
              <button className="boton boton-pequeno" onClick={() => setEditando(null)}>
                Cancelar
              </button>
              <button className="boton boton-primario boton-pequeno" disabled={!editando.trim()} onClick={guardarEdicion}>
                Guardar
              </button>
            </div>
          </div>
        ) : (
          <span className="nota-texto">{n.texto}</span>
        )}
        <span className="nota-meta">
          {nombreDe(n, sesion.uid)} · {cuando(n.creadoEn)}
        </span>
      </article>

      <div className="chat" aria-label="Respuestas">
        {h.respuestas.length === 0 && <p className="tenue pequeno chat-vacio">Nadie ha respondido todavía.</p>}
        {h.respuestas.map((r, i) => {
          const propia = mia(r);
          const conNombre = !propia && (i === 0 || h.respuestas[i - 1].autorId !== r.autorId);
          return (
            <div key={r.id} className={`burbuja ${propia ? 'burbuja-mia' : ''}`}>
              {conNombre && <span className="burbuja-autor">{nombreDe(r, sesion.uid)}</span>}
              <span className="burbuja-texto">{r.texto}</span>
              <span className="burbuja-pie">
                {cuando(r.creadoEn)}
                {propia && (
                  <button className="burbuja-borrar" onClick={() => borrarRespuesta(r)}>
                    Borrar
                  </button>
                )}
              </span>
            </div>
          );
        })}
        <div ref={fin} />
      </div>

      <div className="chat-escribir">
        <TextoAuto
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={alPulsarEnter(responder)}
          placeholder="Responder…"
          aria-label="Responder"
        />
        <button className="boton boton-primario chat-enviar" disabled={!texto.trim()} onClick={responder} aria-label="Enviar">
          <Icono nombre="enviar" tam={20} />
        </button>
      </div>
    </div>
  );
}
