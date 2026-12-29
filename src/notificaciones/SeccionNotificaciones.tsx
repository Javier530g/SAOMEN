import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import type { DatosApp } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Icono } from '../componentes/Icono';
import { hoyISO } from '../logica/fechas';
import { AJUSTES_AVISOS, MINUTOS_ANTES, avisosDeEjemplo, citasDe, type AjustesAvisos, type Cita, type Fila } from '../../supabase/functions/avisos/programar';
import {
  activar,
  bloqueadas,
  claveDelServidor,
  desactivar,
  enviarAjustes,
  enviarPrueba,
  ErrorNotificaciones,
  esIos,
  guardarAjustesAqui,
  leerLocales,
  nombreDispositivo,
  soporte,
  type NotificacionesLocales,
} from './notificaciones';
import { supabaseNotificaciones } from './cliente';
import { DibujoCampana, DibujoMismoDia, DibujoTardeAntes } from './dibujos';

/**
 * Ajustes › Notificaciones: activarlas en este dispositivo y elegir cuándo y
 * de qué llegan, con una vista previa de cómo se verán. Cada dispositivo se
 * activa aparte (lo que se elige aquí vale solo para este).
 */

const textoAntes = (m: number) => (m < 60 ? `${m} min` : `${m / 60} h`);
const mensajeDe = (e: unknown) => (e instanceof Error && e.message ? e.message : 'No se ha podido hacer. Prueba otra vez.');

export function SeccionNotificaciones() {
  const sb = supabaseNotificaciones();
  const puede = useMemo(soporte, []);
  const dispositivo = useMemo(nombreDispositivo, []);
  const aviso = useAviso();
  const [locales, setLocales] = useState<NotificacionesLocales | null>(leerLocales);
  const [ajustes, setAjustes] = useState<AjustesAvisos>(() => locales?.ajustes ?? AJUSTES_AVISOS);
  /** La clave del servidor (null mientras se pide): si llega, Supabase está listo. */
  const [clave, setClave] = useState<{ intento: number; valor: string | ErrorNotificaciones } | null>(null);
  const [intento, setIntento] = useState(0);
  const [ocupado, setOcupado] = useState<'activar' | 'prueba' | 'desactivar' | null>(null);
  const [bloqueada, setBloqueada] = useState(bloqueadas);
  const envio = useRef<number | undefined>(undefined);

  // Si se da permiso desde los ajustes del móvil y se vuelve a la app.
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === 'visible') setBloqueada(bloqueadas());
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, []);

  // Sin activar: ¿está listo Supabase? Así la clave ya está al tocar «Activar».
  const preparar = !!sb && puede === 'si' && !locales;
  useEffect(() => {
    if (!preparar || !sb) return;
    let vigente = true;
    claveDelServidor(sb).then(
      (valor) => vigente && setClave({ intento, valor }),
      (e: unknown) => vigente && setClave({ intento, valor: e instanceof ErrorNotificaciones ? e : new ErrorNotificaciones('otro', mensajeDe(e)) }),
    );
    return () => {
      vigente = false;
    };
  }, [preparar, sb, intento]);
  const valorClave = clave?.intento === intento ? clave.valor : null;

  // Lo que se cambia con la pantalla abierta se envía al dejar de tocar; si se sale antes, al salir.
  useEffect(
    () => () => {
      if (envio.current === undefined || !sb) return;
      window.clearTimeout(envio.current);
      void enviarAjustes(sb).catch((e: unknown) => console.warn(e));
    },
    [sb],
  );

  function cambiar(parcial: Partial<AjustesAvisos>) {
    const nuevos = { ...ajustes, ...parcial };
    setAjustes(nuevos);
    // Sin activar, se envían al activar.
    if (!locales || !sb) return;
    guardarAjustesAqui(nuevos);
    window.clearTimeout(envio.current);
    envio.current = window.setTimeout(() => {
      envio.current = undefined;
      enviarAjustes(sb).catch((e: unknown) => aviso(mensajeDe(e), 'error'));
    }, 700);
  }

  function alActivar() {
    if (!sb || typeof valorClave !== 'string') return;
    setOcupado('activar');
    // Sin esperar a nada antes: el permiso tiene que pedirse justo al tocar.
    activar(sb, valorClave, ajustes)
      .then((r) => {
        if (r === 'bloqueadas') {
          setBloqueada(bloqueadas());
          if (!bloqueadas()) aviso('Para recibirlas hay que permitir las notificaciones', 'error');
          return;
        }
        setLocales(r);
        aviso(`Notificaciones activadas en este ${dispositivo}`);
      }, (e: unknown) => aviso(mensajeDe(e), 'error'))
      .finally(() => setOcupado(null));
  }

  async function alProbar() {
    if (!sb) return;
    setOcupado('prueba');
    try {
      const r = await enviarPrueba(sb);
      if (r === 'ok') aviso('Enviada: te llegará en unos segundos');
      else if (r === 'caducada') {
        setLocales(null);
        aviso('Este dispositivo ya no podía recibirlas: vuelve a activarlas', 'error');
      } else aviso('No se ha podido enviar. Prueba otra vez en un rato.', 'error');
    } catch (e) {
      aviso(mensajeDe(e), 'error');
    } finally {
      setOcupado(null);
    }
  }

  async function alDesactivar() {
    setOcupado('desactivar');
    window.clearTimeout(envio.current);
    envio.current = undefined;
    try {
      await desactivar(sb);
      setLocales(null);
      aviso(`Notificaciones desactivadas en este ${dispositivo}`);
    } catch (e) {
      aviso(mensajeDe(e), 'error');
    } finally {
      setOcupado(null);
    }
  }

  const ios = esIos();
  const verPreferencias = !!sb && puede === 'si' && !bloqueada && (!!locales || typeof valorClave === 'string');

  return (
    <section className="tarjeta seccion notif" aria-labelledby="titulo-notificaciones">
      <header className="notif-cabecera">
        <DibujoCampana activa={!!locales && !bloqueada} />
        <div>
          <h2 id="titulo-notificaciones">Notificaciones</h2>
          <p className="tenue pequeno">Para no olvidar ninguna grabación, reunión ni entrega: te llegan aunque la app esté cerrada.</p>
        </div>
      </header>

      {!sb ? (
        <p className="aviso-suave notif-mensaje">Funcionan con la cuenta del equipo: en modo local no se pueden activar.</p>
      ) : puede === 'instalar' ? (
        <div className="notif-instalar">
          <p className="notif-instalar-titulo">
            En el {dispositivo}, solo llegan a <b>la app de la pantalla de inicio</b>:
          </p>
          <ol className="notif-pasos">
            <li>
              <span className="notif-paso-n">1</span>
              <span>
                Abre <b>Saó desde su icono</b> (no desde Safari).
              </span>
            </li>
            <li>
              <span className="notif-paso-n">2</span>
              <span>
                ¿Aún no lo tienes? En Safari, toca <b>Compartir</b> <Icono nombre="subir" tam={15} /> y luego <b>«Añadir a pantalla de inicio»</b>.
              </span>
            </li>
            <li>
              <span className="notif-paso-n">3</span>
              <span>Vuelve aquí, a Ajustes, y actívalas.</span>
            </li>
          </ol>
        </div>
      ) : puede === 'actualizar' ? (
        <p className="aviso-suave notif-mensaje">
          <Icono nombre="alerta" tam={16} />
          <span>
            Hace falta <b>iOS 16.4 o posterior</b>. Actualiza el {dispositivo} en Ajustes › General › Actualización de software.
          </span>
        </p>
      ) : puede === 'no' ? (
        <p className="aviso-suave notif-mensaje">
          <Icono nombre="alerta" tam={16} />
          <span>Este navegador no puede recibir notificaciones. Prueba con Safari, Chrome o Edge.</span>
        </p>
      ) : bloqueada ? (
        <p className="aviso-suave notif-mensaje">
          <Icono nombre="alerta" tam={16} />
          {ios ? (
            <span>
              <b>Están bloqueadas en este {dispositivo}.</b> Para recibirlas, abre los Ajustes del {dispositivo} › Notificaciones › Saó y activa
              «Permitir notificaciones». Luego vuelve aquí.
            </span>
          ) : (
            <span>
              <b>Están bloqueadas en este navegador.</b> Toca el candado junto a la dirección de la página › Notificaciones › Permitir, y vuelve a
              cargar la página.
            </span>
          )}
        </p>
      ) : locales ? (
        <div className="notif-activas">
          <span className="notif-activas-check" aria-hidden="true">
            <Icono nombre="check" tam={18} />
          </span>
          <span className="notif-activas-texto">
            <b>Activadas en este {dispositivo}</b>
            <span>En cada móvil u ordenador se activan aparte.</span>
          </span>
          <span className="notif-activas-botones">
            <button className="boton boton-pequeno" onClick={alProbar} disabled={!!ocupado}>
              <Icono nombre="enviar" tam={15} />
              {ocupado === 'prueba' ? 'Enviando…' : 'Probar'}
            </button>
            <button className="boton boton-pequeno" onClick={alDesactivar} disabled={!!ocupado}>
              {ocupado === 'desactivar' ? 'Desactivando…' : 'Desactivar'}
            </button>
          </span>
        </div>
      ) : valorClave instanceof ErrorNotificaciones ? (
        valorClave.tipo === 'servidor' ? (
          <div className="aviso-suave notif-mensaje notif-error">
            <Icono nombre="reloj" tam={16} />
            <span>
              <b>Aún no se pueden activar:</b> no se ha podido conectar con el servidor de las notificaciones. Si acabamos de prepararlas, prueba
              otra vez en un rato.
            </span>
            <button className="boton boton-pequeno" onClick={() => setIntento((n) => n + 1)}>
              Reintentar
            </button>
          </div>
        ) : (
          <div className="aviso-suave notif-mensaje notif-error">
            <Icono nombre="alerta" tam={16} />
            <span>{valorClave.message}</span>
            <button className="boton boton-pequeno" onClick={() => setIntento((n) => n + 1)}>
              Reintentar
            </button>
          </div>
        )
      ) : (
        <div className="notif-activar">
          <button className="boton boton-primario boton-bloque notif-boton-activar" onClick={alActivar} disabled={valorClave === null || !!ocupado}>
            {ocupado === 'activar' ? 'Activando…' : valorClave === null ? 'Preparando…' : `Activar en este ${dispositivo}`}
          </button>
          <span className="campo-ayuda">
            {ios
              ? `El ${dispositivo} te preguntará si permites las notificaciones: toca «Permitir».`
              : 'El navegador te preguntará si permites las notificaciones: elige «Permitir».'}
          </span>
        </div>
      )}

      {verPreferencias && <Preferencias ajustes={ajustes} cambiar={cambiar} bloqueado={ocupado === 'activar'} />}
    </section>
  );
}

// ---------- Qué y cuándo ----------

function Preferencias({ ajustes, cambiar, bloqueado }: { ajustes: AjustesAvisos; cambiar: (p: Partial<AjustesAvisos>) => void; bloqueado: boolean }) {
  const { datos } = useDatos();
  const equipo = datos.ajustes.equipo;
  return (
    <fieldset className="notif-preferencias" disabled={bloqueado}>
      <div className="campo">
        <span className="campo-etiqueta">¿Cuándo te avisamos?</span>
        <div className="opciones-grandes">
          <OpcionCuando
            activa={ajustes.diaAntes}
            onClick={() => cambiar({ diaAntes: !ajustes.diaAntes })}
            Dibujo={DibujoTardeAntes}
            titulo="La tarde antes"
            texto="A las 19:00, para tenerlo en cuenta."
          />
          <OpcionCuando
            activa={ajustes.mismoDia}
            onClick={() => cambiar({ mismoDia: !ajustes.mismoDia })}
            Dibujo={DibujoMismoDia}
            titulo="El mismo día"
            texto={`${textoAntes(ajustes.antes)} antes de la hora. Si no tiene hora, a las 9:00.`}
          />
        </div>
        {ajustes.mismoDia && (
          <div className="notif-antes">
            <span className="campo-ayuda">¿Cuánto antes de la hora?</span>
            <div className="chips-filtro" role="radiogroup" aria-label="Cuánto antes de la hora">
              {MINUTOS_ANTES.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={ajustes.antes === m}
                  className={`chip-filtro ${ajustes.antes === m ? 'activo' : ''}`}
                  onClick={() => cambiar({ antes: m })}
                >
                  {textoAntes(m)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="campo">
        <span className="campo-etiqueta">¿De qué calendario?</span>
        <div className="chips-filtro">
          <button type="button" aria-pressed={ajustes.redes} className={`chip-filtro ${ajustes.redes ? 'activo' : ''}`} onClick={() => cambiar({ redes: !ajustes.redes })}>
            <Icono nombre="calendario" tam={16} /> Redes
          </button>
          <button type="button" aria-pressed={ajustes.web} className={`chip-filtro ${ajustes.web ? 'activo' : ''}`} onClick={() => cambiar({ web: !ajustes.web })}>
            <Icono nombre="navegador" tam={16} /> Web
          </button>
        </div>
      </div>

      {equipo.length > 0 && (
        <div className="campo">
          <span className="campo-etiqueta">¿De quién?</span>
          <div className="chips-filtro" role="radiogroup" aria-label="De quién">
            <button type="button" role="radio" aria-checked={!ajustes.quien} className={`chip-filtro ${!ajustes.quien ? 'activo' : ''}`} onClick={() => cambiar({ quien: null })}>
              De todo el equipo
            </button>
            {equipo.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={ajustes.quien === m.id}
                className={`chip-filtro ${ajustes.quien === m.id ? 'activo' : ''}`}
                onClick={() => cambiar({ quien: m.id })}
              >
                Solo lo de {m.nombre}
              </button>
            ))}
          </div>
          <span className="campo-ayuda">Lo que no lleva nadie os llega a todos.</span>
        </div>
      )}

      <VistaPrevia ajustes={ajustes} />
    </fieldset>
  );
}

function OpcionCuando(p: { activa: boolean; onClick: () => void; Dibujo: ComponentType; titulo: string; texto: string }) {
  return (
    <button type="button" aria-pressed={p.activa} className={`opcion-grande notif-opcion ${p.activa ? 'activo' : ''}`} onClick={p.onClick}>
      <span className="notif-opcion-marca" aria-hidden="true">
        {p.activa && <Icono nombre="check" tam={13} />}
      </span>
      <p.Dibujo />
      <b>{p.titulo}</b>
      <span>{p.texto}</span>
    </button>
  );
}

// ---------- Así te llegarán ----------

/** La próxima cita del calendario que avisaría con estos ajustes (o un ejemplo si no hay ninguna). */
function citaDeEjemplo(datos: DatosApp, ajustes: AjustesAvisos): { cita: Cita; equipo: Map<string, string>; real: boolean } {
  const hoy = hoyISO();
  const d = new Date();
  const ahora = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const filas: Fila[] = [
    ...datos.eventos.filter((d) => d.fecha >= hoy && !d.hecho).map((d) => ({ coleccion: 'eventos', id: d.id, datos: d })),
    ...datos.fechasWeb.filter((d) => d.fecha >= hoy && !d.hecho).map((d) => ({ coleccion: 'fechasWeb', id: d.id, datos: d })),
    ...datos.clientes.map((d) => ({ coleccion: 'clientes', id: d.id, datos: d })),
    ...datos.clientesWeb.map((d) => ({ coleccion: 'clientesWeb', id: d.id, datos: d })),
    ...datos.proyectos.map((d) => ({ coleccion: 'proyectos', id: d.id, datos: d })),
    { coleccion: 'config', id: 'ajustes', datos: datos.ajustes },
  ];
  const { citas, equipo } = citasDe(filas);
  const proxima = citas
    .filter((c) => c.fecha > hoy || !c.hora || c.hora >= ahora)
    .filter((c) => (c.parte === 'redes' ? ajustes.redes : ajustes.web) && !(ajustes.quien && c.responsable && c.responsable !== ajustes.quien))
    .sort((a, b) => `${a.fecha} ${a.hora ?? '99'}`.localeCompare(`${b.fecha} ${b.hora ?? '99'}`))[0];
  if (proxima) return { cita: proxima, equipo, real: true };
  const cliente = datos.clientes.find((c) => c.activo)?.nombreComercial || null;
  const ejemplo: Cita = { parte: 'redes', id: 'ejemplo', tipo: 'grabacion', titulo: 'Reels del mes', fecha: hoy, hora: '10:00', hecho: false, responsable: null, cliente, proyecto: null };
  return { cita: ejemplo, equipo, real: false };
}

function VistaPrevia({ ajustes }: { ajustes: AjustesAvisos }) {
  const { datos } = useDatos();
  const { cita, equipo, real } = useMemo(() => citaDeEjemplo(datos, ajustes), [datos, ajustes]);
  const avisos = avisosDeEjemplo(cita, ajustes, equipo);
  const ninguna = !ajustes.redes && !ajustes.web
    ? 'Con Redes y Web apagados no te llegará ninguna.'
    : !avisos.length
      ? 'Elige la tarde antes, el mismo día o los dos: si no, no te llegará ninguna.'
      : null;
  return (
    <div className="campo">
      <span className="campo-etiqueta">Así te llegarán</span>
      {ninguna ? (
        <p className="aviso-suave notif-mensaje">
          <Icono nombre="alerta" tam={16} />
          <span>{ninguna}</span>
        </p>
      ) : (
        <>
          <ol className="notif-linea">
            {avisos.map((a) => (
              <li key={a.cuando}>
                <span className="notif-cuando">{a.cuando}</span>
                <div className="notif-ejemplo" role="img" aria-label={`Notificación: ${a.titulo}. ${a.cuerpo}`}>
                  <img className="notif-ejemplo-icono" src={`${import.meta.env.BASE_URL}icono-app-180.png`} alt="" />
                  <span className="notif-ejemplo-texto">
                    <span className="notif-ejemplo-app">
                      <span>Saó</span>
                      <span>ahora</span>
                    </span>
                    <b>{a.titulo}</b>
                    <span>{a.cuerpo}</span>
                  </span>
                </div>
              </li>
            ))}
          </ol>
          <span className="campo-ayuda">{real ? 'Con lo próximo que tenéis en el calendario.' : 'Un ejemplo: aún no hay nada próximo en el calendario.'}</span>
        </>
      )}
    </div>
  );
}
