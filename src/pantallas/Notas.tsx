import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Atras, CON_ATRAS, usePorSesion } from '../estado/Navegacion';
import { conTransicion } from '../estado/transiciones';
import { RELEVANCIAS, type Nota, type Relevancia } from '../modelo/tipos';
import { ETIQUETA_RELEVANCIA } from '../modelo/catalogo';
import { useDatos } from '../estado/DatosProvider';
import { useSesion } from '../estado/Acceso';
import { leidaHasta, marcarLeida, useHilos, type HiloConNuevos } from '../estado/notasLeidas';
import { DIAS_OLVIDO, colorPersona, cuando, cuandoCorto, etiquetaDia, hora, mismoDia, nuevaNota, olvido, partirTexto } from '../logica/notas';
import { normalizar } from '../logica/util';
import { TextoAuto } from '../componentes/comunes';
import { TextoConEnlaces } from '../componentes/Enlaces';
import { Icono } from '../componentes/Icono';
import { Menu, type OpcionMenu } from '../componentes/Menu';
import { Modal, useConfirmar } from '../componentes/Modal';
import { useAviso } from '../componentes/Avisos';
import { useMedia, conTecladoFisico } from '../componentes/useMedia';
import { AvatarPersona, AvatarSao, FONDO_CHAT } from '../componentes/ChatSao';

type Filtro = 'todas' | 'sin-leer' | 'importantes' | 'resueltas';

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

/** «Javier, Lara y Neus». */
function enumerar(nombres: string[]) {
  if (nombres.length <= 1) return nombres[0] ?? '';
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

/**
 * Notas del equipo, como un WhatsApp de SAÓ: cada nota es una conversación.
 * La lista es un mosaico de tarjetas: cuanto más importante, más grande y
 * más arriba. Lo nuevo de los demás sale remarcado hasta que se abre y lo
 * poco importante se va apagando si nadie lo mueve, hasta quedar en el olvido.
 * En pantallas anchas, la conversación se abre al lado del mosaico.
 */
export function PantallaNotas() {
  const { id } = useParams();
  const ancha = useMedia('(min-width: 1100px)');
  if (!ancha) return id ? <Conversacion id={id} conVolver /> : <ListaNotas />;
  return (
    <div className={`chat-doble ${id ? 'con-conversacion' : ''}`}>
      <ListaNotas seleccionada={id} />
      {id && <Conversacion key={id} id={id} conCerrar />}
    </div>
  );
}

// ---------- Lista de notas (como la lista de chats) ----------

function ListaNotas({ seleccionada }: { seleccionada?: string }) {
  const { datos, acciones } = useDatos();
  const sesion = useSesion();
  const navigate = useNavigate();
  const { hilos } = useHilos();
  const [filtro, setFiltro] = usePorSesion<Filtro>('notas:filtro', 'todas');
  const [busqueda, setBusqueda] = useState('');
  const [nueva, setNueva] = useState(false);
  const [verOlvido, setVerOlvido] = useState(false);
  // La que acabo de apuntar se ilumina un momento para ver dónde ha caído.
  const [recien, setRecien] = useState<string | null>(null);
  useEffect(() => {
    if (!recien) return;
    const t = setTimeout(() => setRecien(null), 2400);
    return () => clearTimeout(t);
  }, [recien]);
  // El borrador se guarda aunque se cierre la ventana sin apuntarlo.
  const [borrador, setBorrador] = useState({ texto: '', relevancia: 'media' as Relevancia });

  const equipo = datos.ajustes.equipo.map((m) => m.nombre);
  const autores = [...new Set(datos.notas.map((n) => n.autor).filter(Boolean))];
  const quienes = enumerar(equipo.length ? equipo : autores) || 'Todo el equipo';

  const sinLeer = hilos.filter((h) => h.nuevos > 0).length;
  const resueltas = hilos.filter((h) => h.nota.resuelta).length;
  const importantes = hilos.filter((h) => h.nota.relevancia === 'alta' && !h.nota.resuelta).length;
  const texto = normalizar(busqueda.trim());
  const visibles = hilos.filter((h) => {
    if (texto) {
      const todo = normalizar([h.nota.texto, ...h.respuestas.map((r) => r.texto)].join(' '));
      if (!todo.includes(texto)) return false;
    }
    if (filtro === 'sin-leer') return h.nuevos > 0;
    if (filtro === 'importantes') return h.nota.relevancia === 'alta' && !h.nota.resuelta;
    if (filtro === 'resueltas') return h.nota.resuelta;
    // Una resuelta con mensajes nuevos se ve hasta que se lee; buscando, todas.
    return !h.nota.resuelta || h.nuevos > 0 || !!texto;
  });
  // Lo poco importante que nadie mueve desde hace un mes va al final, plegado
  // (buscando o filtrando se ve todo en su sitio).
  const ahora = Date.now();
  const olvidada = (h: HiloConNuevos) => filtro === 'todas' && !texto && !h.nuevos && h.nota.id !== recien && olvido(h, ahora) === 4;
  const enOlvido = visibles.filter(olvidada);
  const vivas = visibles.filter((h) => !olvidada(h));

  const abrir = (h: HiloConNuevos) => {
    const ir = () => navigate(`/notas/${h.nota.id}`, { state: CON_ATRAS, replace: !!seleccionada });
    // En el móvil la conversación entra deslizándose, como en WhatsApp. En
    // pantallas anchas se abre al lado de la lista: ahí no se anima la página.
    if (!seleccionada && window.matchMedia('(max-width: 719px)').matches) conTransicion(ir, 'adelante');
    else ir();
  };

  function apuntar() {
    if (!borrador.texto.trim()) return;
    const n = nuevaNota(borrador.texto, { id: sesion.uid, nombre: sesion.nombre }, { relevancia: borrador.relevancia });
    acciones.guardarNota(n);
    setBorrador({ texto: '', relevancia: 'media' });
    setNueva(false);
    setRecien(n.id);
    setBusqueda('');
    if (filtro !== 'todas') setFiltro('todas');
  }

  const vacio =
    filtro === 'sin-leer'
      ? 'Estás al día: no hay nada sin leer.'
      : filtro === 'importantes'
        ? 'No hay nada muy importante pendiente.'
        : filtro === 'resueltas'
          ? 'Todavía no hay notas resueltas.'
          : texto
            ? 'Nada coincide con la búsqueda.'
            : null;

  return (
    <section className="chat-lista-panel" style={FONDO_CHAT}>
      <header className="chat-cabecera">
        <AvatarSao tam={44} />
        <div className="chat-cabecera-texto">
          <h1>Notas de SAÓ</h1>
          <span>{quienes}</span>
        </div>
        <button className="chat-cabecera-nueva" onClick={() => setNueva(true)}>
          <Icono nombre="lapiz" tam={18} /> <span>Nueva nota</span>
        </button>
      </header>

      <div className="chat-herramientas">
        <label className="chat-buscar">
          <Icono nombre="buscar" tam={18} />
          <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar en las notas" aria-label="Buscar en las notas" />
        </label>
        <div className="chat-filtros" role="tablist" aria-label="Filtrar notas">
          {(
            [
              ['todas', 'Todas', 0],
              ['sin-leer', 'Sin leer', sinLeer],
              ['importantes', 'Muy importantes', importantes],
              ['resueltas', 'Resueltas', resueltas],
            ] as const
          ).map(([f, etiqueta, n]) => (
            <button key={f} role="tab" aria-selected={filtro === f} className={filtro === f ? 'activo' : ''} onClick={() => setFiltro(f)}>
              {etiqueta}
              {n > 0 && <span className="chat-filtro-n">{n}</span>}
            </button>
          ))}
        </div>
      </div>

      <div className="mosaico">
        {hilos.length === 0 ? (
          <div className="chat-vacio-lista">
            <AvatarSao tam={72} />
            <h2>Vuestro rincón para lo importante</h2>
            <p>Apunta lo que el equipo no puede olvidar. Las demás lo verán y podrán responder, como en un chat.</p>
            <button className="boton boton-primario" onClick={() => setNueva(true)}>
              <Icono nombre="lapiz" tam={18} /> Escribir la primera nota
            </button>
          </div>
        ) : visibles.length === 0 ? (
          <p className="chat-sin-resultados">{vacio ?? 'Todo resuelto. ¡Bien!'}</p>
        ) : (
          vivas.map((h) => (
            <TarjetaChat
              key={h.nota.id}
              hilo={h}
              yo={sesion.uid}
              ahora={ahora}
              activa={h.nota.id === seleccionada}
              recien={h.nota.id === recien}
              onAbrir={() => abrir(h)}
            />
          ))
        )}
      </div>

      {enOlvido.length > 0 && (
        <div className={`chat-olvido ${verOlvido ? 'abierto' : ''}`}>
          <button className="chat-olvido-boton" onClick={() => setVerOlvido((v) => !v)} aria-expanded={verOlvido}>
            <Icono nombre="der" tam={16} />
            <span>
              En el olvido <small>({enOlvido.length})</small>
            </span>
          </button>
          {verOlvido && (
            <>
              <p className="chat-olvido-ayuda">
                Notas poco importantes sin movimiento desde hace más de {DIAS_OLVIDO[DIAS_OLVIDO.length - 1]} días. Si alguien responde, vuelven.
              </p>
              <div className="mosaico mosaico-olvido">
                {enOlvido.map((h) => (
                  <TarjetaChat key={h.nota.id} hilo={h} yo={sesion.uid} ahora={ahora} activa={h.nota.id === seleccionada} recien={false} onAbrir={() => abrir(h)} />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <button className="chat-fab" onClick={() => setNueva(true)} aria-label="Nueva nota">
        <Icono nombre="lapiz" tam={24} />
      </button>

      {nueva && (
        <NuevaNota
          borrador={borrador}
          onCambiar={setBorrador}
          onApuntar={apuntar}
          onCerrar={() => setNueva(false)}
        />
      )}
    </section>
  );
}

/** Cuántos mensajes recientes se ven en la tarjeta, según su tamaño. */
const BURBUJAS: Record<Relevancia, number> = { alta: 3, media: 2, baja: 0 };

const TEXTO_OLVIDO = ['', 'Se empieza a apagar', 'Se va apagando', 'Casi olvidada', 'En el olvido'];

/**
 * Tarjeta del mosaico, como un chat en miniatura: las muy importantes son
 * grandes y en burdeos, las importantes medianas y el resto pequeñas. Lo
 * nuevo de los demás la remarca; las poco importantes se van apagando.
 */
function TarjetaChat({
  hilo: h,
  yo,
  ahora,
  activa,
  recien,
  onAbrir,
}: {
  hilo: HiloConNuevos;
  yo: string | null;
  ahora: number;
  activa: boolean;
  recien: boolean;
  onAbrir: () => void;
}) {
  const n = h.nota;
  const { titulo, resto } = partirTexto(n.texto);
  const tam = n.resuelta ? 'baja' : n.relevancia;
  const recientes = h.respuestas.slice(-BURBUJAS[tam]);
  const ultima = h.respuestas[h.respuestas.length - 1];
  const vista = ultima ? `${nombreDe(ultima, yo)}: ${ultima.texto}` : resto || 'Sin respuestas todavía';
  const esNuevo = (m: Nota) => m.autorId !== yo && m.creadoEn > h.vista;
  const notaNueva = h.nuevos > 0 && esNuevo(n);
  const apagada = h.nuevos ? 0 : olvido(h, ahora);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (recien) ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [recien]);
  return (
    <button
      ref={ref}
      className={`tarjeta-chat tam-${tam} relevancia-${n.relevancia} ${h.nuevos ? 'con-nuevos' : ''} ${n.resuelta ? 'resuelta' : ''} ${activa ? 'activa' : ''} ${recien ? 'recien' : ''} ${apagada ? `olvido-${Math.min(apagada, 3)}` : ''}`}
      onClick={onAbrir}
      aria-current={activa || undefined}
      title={apagada ? `${TEXTO_OLVIDO[apagada]}: nadie la mueve desde ${cuando(h.ultima > n.actualizadoEn ? h.ultima : n.actualizadoEn)}` : undefined}
    >
      <span className="tarjeta-chat-cabecera">
        <AvatarPersona nombre={n.autor} id={n.autorId} tam={tam === 'alta' ? 36 : 30} />
        <span className="tarjeta-chat-quien">
          <b>{nombreDe(n, yo)}</b>
          <small>{cuandoCorto(h.ultima)}</small>
        </span>
        {h.nuevos > 0 ? (
          <span className="tarjeta-chat-novedad">
            <span className="punto-vivo" aria-hidden="true" />
            {notaNueva ? (
              h.nuevos > 1 ? `Nueva · ${h.nuevos}` : 'Nueva'
            ) : (
              <>
                {h.nuevos}
                <span className="tarjeta-chat-novedad-texto">{h.nuevos === 1 ? ' nuevo' : ' nuevos'}</span>
              </>
            )}
          </span>
        ) : n.resuelta ? (
          <span className="tarjeta-chat-marca" title="Resuelta">
            <Icono nombre="check" tam={16} />
          </span>
        ) : (
          n.relevancia !== 'baja' && (
            <span className="tarjeta-chat-marca" title={ETIQUETA_RELEVANCIA[n.relevancia]}>
              <Icono nombre="chincheta" tam={16} />
            </span>
          )
        )}
      </span>

      {tam === 'alta' && <span className="tarjeta-chat-nivel">Muy importante</span>}
      <span className="tarjeta-chat-titulo">{titulo}</span>
      {resto && (tam === 'alta' || (tam === 'media' && recientes.length === 0)) && <span className="tarjeta-chat-resto">{resto}</span>}

      {recientes.length > 0 ? (
        <span className="tarjeta-chat-burbujas">
          {recientes.map((r) => (
            <span key={r.id} className={`mini-burbuja ${yo && r.autorId === yo ? 'mia' : ''} ${esNuevo(r) ? 'nueva' : ''}`}>
              {!(yo && r.autorId === yo) && <b className={`persona-texto persona-${colorDe(r)}`}>{nombreDe(r, yo)}</b>}
              <span>{r.texto}</span>
            </span>
          ))}
        </span>
      ) : (
        tam === 'baja' && <span className={`tarjeta-chat-vista ${ultima && esNuevo(ultima) ? 'nueva' : ''}`}>{vista}</span>
      )}

      <span className="tarjeta-chat-pie">
        <Icono nombre="notas" tam={14} />
        {h.respuestas.length ? respuestasTexto(h.respuestas.length) : 'Responder'}
      </span>
    </button>
  );
}

const AYUDA_RELEVANCIA: Record<Relevancia, string> = {
  alta: 'Fijada arriba del todo y en rojo',
  media: 'Fijada arriba',
  baja: 'Discreta: se va apagando si nadie la mueve',
};

/** «Nueva nota». Cerrar sin apuntar no guarda nada (el borrador sigue ahí). */
function NuevaNota({
  borrador,
  onCambiar,
  onApuntar,
  onCerrar,
}: {
  borrador: { texto: string; relevancia: Relevancia };
  onCambiar: (b: { texto: string; relevancia: Relevancia }) => void;
  onApuntar: () => void;
  onCerrar: () => void;
}) {
  return (
    <Modal
      abierto
      titulo="Nueva nota"
      onCerrar={onCerrar}
      ancho={520}
      pie={
        <>
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" disabled={!borrador.texto.trim()} onClick={onApuntar}>
            <Icono nombre="enviar" tam={18} /> Apuntar
          </button>
        </>
      }
    >
      <div className="nota-nueva">
        <TextoAuto
          value={borrador.texto}
          onChange={(e) => onCambiar({ ...borrador, texto: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              onApuntar();
            }
          }}
          placeholder="¿Qué no se nos puede olvidar? La primera línea hace de título."
          aria-label="Texto de la nota"
          autoFocus={conTecladoFisico()}
        />
        <div className="nota-nueva-niveles" role="radiogroup" aria-label="¿Cuánto importa?">
          {RELEVANCIAS.map((r) => (
            <label key={r} className={`nivel relevancia-${r} ${borrador.relevancia === r ? 'activo' : ''}`}>
              <input type="radio" name="relevancia" checked={borrador.relevancia === r} onChange={() => onCambiar({ ...borrador, relevancia: r })} />
              <span className="nivel-icono">{r === 'baja' ? <Icono nombre="notas" tam={16} /> : <Icono nombre="chincheta" tam={16} />}</span>
              <span className="nivel-texto">
                <b>{ETIQUETA_RELEVANCIA[r]}</b>
                <small>{AYUDA_RELEVANCIA[r]}</small>
              </span>
            </label>
          ))}
        </div>
        <p className="tenue pequeno">Sin teléfonos, emails ni datos bancarios.</p>
      </div>
    </Modal>
  );
}

// ---------- Conversación ----------

function Conversacion({ id, conVolver = false, conCerrar = false }: { id: string; conVolver?: boolean; conCerrar?: boolean }) {
  const { acciones } = useDatos();
  const sesion = useSesion();
  const navigate = useNavigate();
  const confirmar = useConfirmar();
  const aviso = useAviso();
  const { hilos } = useHilos();
  const h = hilos.find((x) => x.nota.id === id);
  const [texto, setTexto] = useState('');
  const [editando, setEditando] = useState<string | null>(null);
  const [elegido, setElegido] = useState<string | null>(null);
  const cuerpo = useRef<HTMLDivElement>(null);
  const corte = useRef<HTMLDivElement>(null);
  // Hasta dónde lo había leído al abrirla: ahí va «N mensajes sin leer».
  const [leidaAntes] = useState(() => leidaHasta(id));
  const cuantas = h?.respuestas.length ?? 0;

  const primeraNueva = useMemo(
    () => h?.respuestas.findIndex((r) => r.autorId !== sesion.uid && r.creadoEn > leidaAntes) ?? -1,
    // Solo al abrir: después ya se ve todo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id],
  );
  const nuevasAlAbrir = primeraNueva < 0 ? 0 : (h?.respuestas.slice(primeraNueva).filter((r) => r.autorId !== sesion.uid).length ?? 0);

  // Abrirla (o estar dentro cuando llega algo) la marca como leída.
  const ultima = h?.ultima;
  useEffect(() => {
    if (ultima) marcarLeida(id, ultima);
  }, [id, ultima]);

  // Al abrir: a lo primero sin leer o al final, como en WhatsApp.
  useLayoutEffect(() => {
    const c = cuerpo.current;
    if (!c) return;
    if (corte.current) corte.current.scrollIntoView({ block: 'center' });
    else c.scrollTop = c.scrollHeight;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  // Al llegar o enviar un mensaje, se baja hasta él.
  const antes = useRef(cuantas);
  useEffect(() => {
    if (cuantas > antes.current) cuerpo.current?.scrollTo({ top: cuerpo.current.scrollHeight, behavior: 'smooth' });
    antes.current = cuantas;
  }, [cuantas]);

  if (!h) {
    return (
      <section className="chat-panel chat-pantalla" style={FONDO_CHAT}>
        <header className="chat-cabecera">
          {conVolver && <Atras alternativa="/notas" />}
          <div className="chat-cabecera-texto">
            <h1>Nota</h1>
          </div>
        </header>
        <div className="chat-fondo">
          <p className="chat-sistema">Esta nota ya no existe.</p>
        </div>
      </section>
    );
  }
  const n = h.nota;
  const mia = (m: Nota) => !!sesion.uid && m.autorId === sesion.uid;
  const { titulo } = partirTexto(n.texto);
  const participantes = [...new Set([n, ...h.respuestas].map((m) => nombreDe(m, sesion.uid)))];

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
    navigate('/notas', { replace: true });
  }

  async function copiar(m: Nota) {
    try {
      await navigator.clipboard.writeText(m.texto);
      aviso('Copiado');
    } catch {
      aviso('No se ha podido copiar', 'error');
    }
    setElegido(null);
  }

  function borrar(m: Nota) {
    acciones.eliminarNotas([m.id]);
    aviso('Mensaje borrado', 'ok', () => acciones.guardarNotas([m]));
    setElegido(null);
  }

  function guardarEdicion() {
    if (editando === null || !editando.trim()) return;
    acciones.guardarNota({ ...n, texto: editando.trim() });
    setEditando(null);
  }

  const opciones: OpcionMenu[] = [
    ...RELEVANCIAS.filter((r) => r !== n.relevancia).map(
      (r): OpcionMenu => ({
        texto: `Pasar a «${ETIQUETA_RELEVANCIA[r]}»`,
        icono: r === 'baja' ? 'notas' : 'chincheta',
        alPulsar: () => acciones.guardarNota({ ...n, relevancia: r }),
      }),
    ),
    ...(mia(n) ? [{ texto: 'Editar la nota', icono: 'editar' as const, alPulsar: () => setEditando(n.texto) }] : []),
    { texto: 'Copiar la nota', icono: 'copiar', alPulsar: () => copiar(n) },
    { texto: 'Eliminar la nota', icono: 'papelera', peligro: true, alPulsar: eliminar },
  ];

  return (
    <section className="chat-panel chat-pantalla" style={FONDO_CHAT}>
      <header className="chat-cabecera">
        {conVolver && <Atras alternativa="/notas" />}
        <AvatarPersona nombre={n.autor} id={n.autorId} tam={40} />
        <div className="chat-cabecera-texto">
          <h1 title={titulo}>{titulo}</h1>
          <span>
            {n.resuelta ? 'Resuelta' : ETIQUETA_RELEVANCIA[n.relevancia]} · {enumerar(participantes)}
          </span>
        </div>
        <button
          className={`chat-cabecera-boton ${n.resuelta ? 'activo' : ''}`}
          onClick={alternarResuelta}
          aria-label={n.resuelta ? 'Abrir otra vez' : 'Marcar como resuelta'}
          title={n.resuelta ? 'Abrir otra vez' : 'Marcar como resuelta'}
        >
          <Icono nombre="check" tam={20} />
        </button>
        <Menu opciones={opciones} />
        {conCerrar && (
          <button className="chat-cabecera-boton" onClick={() => navigate('/notas', { replace: true })} aria-label="Cerrar la conversación" title="Cerrar">
            <Icono nombre="cerrar" tam={20} />
          </button>
        )}
      </header>

      <div className="chat-fondo" ref={cuerpo} onClick={() => setElegido(null)}>
        <div className="chat-mensajes">
          <p className="chat-sistema">{etiquetaDia(n.creadoEn)}</p>

          <article className={`chat-fijada relevancia-${n.relevancia} ${n.resuelta ? 'resuelta' : ''}`}>
            <span className="chat-fijada-cabecera">
              <Icono nombre={n.relevancia === 'baja' ? 'notas' : 'chincheta'} tam={15} />
              {ETIQUETA_RELEVANCIA[n.relevancia]}
              {n.resuelta && (
                <span className="chat-fijada-resuelta">
                  <Icono nombre="check" tam={14} /> Resuelta
                </span>
              )}
            </span>
            {editando !== null ? (
              <div className="nota-editar" onClick={(e) => e.stopPropagation()}>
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
              <p className="chat-fijada-texto">
                <b>
                  <TextoConEnlaces texto={partirTexto(n.texto).titulo} />
                </b>
                {partirTexto(n.texto).resto && (
                  <span className="chat-fijada-resto">
                    <TextoConEnlaces texto={partirTexto(n.texto).resto} />
                  </span>
                )}
              </p>
            )}
            <span className="chat-fijada-pie">
              <b className={`persona-texto persona-${colorDe(n)}`}>{nombreDe(n, sesion.uid)}</b> · {cuando(n.creadoEn)}
            </span>
          </article>

          {h.respuestas.length === 0 && <p className="chat-sistema chat-sistema-suave">Todavía no hay respuestas. Escribe la primera 👇</p>}

          {h.respuestas.map((r, i) => {
            const anterior = i === 0 ? n : h.respuestas[i - 1];
            const nuevoDia = !mismoDia(anterior.creadoEn, r.creadoEn);
            const propia = mia(r);
            const seguido =
              i > 0 &&
              !nuevoDia &&
              anterior.autorId === r.autorId &&
              Date.parse(r.creadoEn) - Date.parse(anterior.creadoEn) < 10 * 60 * 1000 &&
              i !== primeraNueva;
            const activa = elegido === r.id;
            return (
              <Fragment key={r.id}>
                {nuevoDia && <p className="chat-sistema">{etiquetaDia(r.creadoEn)}</p>}
                {i === primeraNueva && nuevasAlAbrir > 0 && (
                  <div className="chat-corte" ref={corte}>
                    {nuevasAlAbrir === 1 ? '1 mensaje sin leer' : `${nuevasAlAbrir} mensajes sin leer`}
                  </div>
                )}
                <div className={`chat-fila-burbuja ${propia ? 'mia' : ''} ${seguido ? 'seguida' : ''}`}>
                  <div
                    className={`burbuja ${activa ? 'elegida' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setElegido(activa ? null : r.id);
                    }}
                  >
                    {!propia && !seguido && <span className={`burbuja-autor persona-texto persona-${colorDe(r)}`}>{nombreDe(r, sesion.uid)}</span>}
                    <span className="burbuja-texto">
                      <TextoConEnlaces texto={r.texto} />
                      <span className="burbuja-hueco" aria-hidden />
                    </span>
                    <span className="burbuja-hora">{hora(r.creadoEn)}</span>
                  </div>
                  {activa && (
                    <div className="burbuja-acciones" onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => copiar(r)}>
                        <Icono nombre="copiar" tam={15} /> Copiar
                      </button>
                      {propia && (
                        <button className="peligro" onClick={() => borrar(r)}>
                          <Icono nombre="papelera" tam={15} /> Borrar
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </Fragment>
            );
          })}

          {n.resuelta && <p className="chat-sistema">✓ Nota resuelta</p>}
        </div>
      </div>

      <div className="chat-escribir">
        <div className="chat-caja">
          <TextoAuto
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={alPulsarEnter(responder)}
            placeholder="Mensaje"
            aria-label="Escribir un mensaje"
          />
        </div>
        <button className="chat-enviar" disabled={!texto.trim()} onClick={responder} aria-label="Enviar">
          <Icono nombre="enviar" tam={22} />
        </button>
      </div>
    </section>
  );
}

/** El color de cada persona (el mismo que su avatar). */
const colorDe = (n: Nota) => colorPersona(n.autorId || n.autor);
