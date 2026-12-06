import { useEffect, useRef, useState } from 'react';
import { Atras } from '../estado/Navegacion';
import type { Ajustes, CampoOpcional, TipoPieza } from '../modelo/tipos';
import { CAMPOS_OPCIONALES, TIPOS_PIEZA } from '../modelo/tipos';
import { CAMPOS, ETIQUETA_TIPO } from '../modelo/catalogo';
import { useClientesPorId, useDatos } from '../estado/DatosProvider';
import { useConfirmar } from '../componentes/Modal';
import { useAviso } from '../componentes/Avisos';
import { Icono, ICONO_TIPO } from '../componentes/Icono';
import { CAMPOS_POR_DEFECTO, datosIniciales } from '../datos/semilla';
import { crearCopiaSeguridad, leerCopiaSeguridad } from '../datos/migraciones';
import { descargar } from '../exportar/descargar';
import { generarCsv } from '../exportar/csv';
import { generarIcs } from '../exportar/ics';
import { hoyISO, partesFecha } from '../logica/fechas';
import { nuevoId } from '../logica/util';
import { decoracionNavidad, esTemporadaNavidad, setDecoracionNavidad } from '../logica/navidad';
import { useSesion } from '../estado/Acceso';
import { RepositorioLocal } from '../datos/RepositorioLocal';
import type { DatosApp } from '../modelo/tipos';

const CLAVE_ULTIMA_COPIA = 'saomen:ultimaCopia';

export function PantallaAjustes() {
  return (
    <div className="pantalla ajustes">
      <header className="cabecera">
        <Atras />
        <h1>Ajustes</h1>
      </header>
      <SeccionCuenta />
      <SeccionEquipo />
      <SeccionCampos />
      <SeccionObjetivos />
      <SeccionFechas />
      {esTemporadaNavidad() && <SeccionNavidad />}
      <SeccionCopia />
    </div>
  );
}

// ---------- Cuenta (modo compartido) ----------

function SeccionCuenta() {
  const sesion = useSesion();
  const { acciones } = useDatos();
  const confirmar = useConfirmar();
  const aviso = useAviso();
  const [locales, setLocales] = useState<DatosApp | null>(null);

  useEffect(() => {
    if (sesion.modo !== 'nube') return;
    new RepositorioLocal().cargarTodo().then((d) => setLocales(d.clientes.length > 0 ? d : null));
  }, [sesion.modo]);

  if (sesion.modo === 'local') {
    return (
      <section className="tarjeta seccion">
        <h2>Modo local</h2>
        <p className="tenue pequeno">
          Los datos solo se guardan en este navegador.
        </p>
      </section>
    );
  }

  // Solo añade: lo que ya está en la nube (de cualquiera del equipo) no se toca.
  async function subir() {
    if (!locales) return;
    const ok = await confirmar({
      titulo: 'Subir los datos de este navegador',
      mensaje: (
        <>
          Se añadirá a la nube lo de este navegador que aún no esté ({locales.clientes.length} clientes y{' '}
          {locales.piezas.length} piezas en total). No se borra ni se cambia nada de lo que ya hay. <b>Lo verá todo el equipo.</b>
        </>
      ),
      aceptar: 'Añadir lo que falte',
    });
    if (!ok) return;
    const n = await acciones.anadirQueFalte(locales);
    aviso(n ? `Añadido a la nube: ${n} ${n === 1 ? 'elemento' : 'elementos'}` : 'Ya estaba todo en la nube');
    setLocales(null);
  }

  return (
    <section className="tarjeta seccion">
      <header className="seccion-cabecera">
        <div>
          <h2>Cuenta</h2>
          <p className="tenue pequeno">
            {sesion.nombre ? `${sesion.nombre} · ` : ''}
            {sesion.email}
          </p>
        </div>
        <button className="boton boton-pequeno" onClick={sesion.cerrarSesion}>
          Cerrar sesión
        </button>
      </header>
      {locales && (
        <div className="aviso-local">
          <p className="pequeno">
            Este navegador tiene datos guardados antes de conectar la nube ({locales.clientes.length} clientes,{' '}
            {locales.piezas.length} piezas).
          </p>
          <button className="boton boton-pequeno" onClick={subir}>
            <Icono nombre="subir" tam={16} /> Subirlos a la nube
          </button>
        </div>
      )}
      <Sincronizacion />
    </section>
  );
}

/** «hace 3 min», «hace 2 h»… */
function haceCuanto(iso: string, ahora: number) {
  const s = Math.max(0, Math.round((ahora - Date.parse(iso)) / 1000));
  if (s < 45) return 'hace unos segundos';
  const min = Math.round(s / 60);
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
}

/**
 * Si este dispositivo está al día con el resto del equipo, y un botón para
 * forzarlo (envía lo pendiente y lo vuelve a descargar todo).
 */
function Sincronizacion() {
  const { conexion, sincronizarAhora } = useSesion();
  const aviso = useAviso();
  const [trabajando, setTrabajando] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), 15000);
    return () => clearInterval(reloj);
  }, []);
  if (!conexion) return null;
  const { enLinea, pendientes: n, alDia, fallo, tiempoReal } = conexion;

  async function sincronizar() {
    if (!sincronizarAhora) return;
    setTrabajando(true);
    try {
      await sincronizarAhora();
      aviso('Sincronizado: tienes lo último del equipo');
    } catch (e) {
      aviso(e instanceof Error ? e.message : 'No se ha podido sincronizar', 'error');
    } finally {
      setTrabajando(false);
      setAhora(Date.now());
    }
  }

  const estado = !enLinea
    ? 'Sin conexión'
    : fallo?.tipo === 'sesion'
      ? 'Sesión caducada'
      : fallo?.tipo === 'permiso'
        ? 'Sin permiso para guardar'
        : fallo
          ? 'Con errores'
          : 'Conectado';
  const mal = !enLinea || !!fallo;

  return (
    <div className="sincronizacion">
      <h3>Sincronización</h3>
      <dl className="sincronizacion-datos">
        <dt>Estado</dt>
        <dd className={mal ? 'texto-retrasada' : ''}>{estado}</dd>
        <dt>Al día</dt>
        <dd>{alDia ? haceCuanto(alDia, ahora) : 'Todavía no'}</dd>
        <dt>Sin enviar</dt>
        <dd className={n ? 'texto-retrasada' : ''}>{n ? `${n} ${n === 1 ? 'cambio' : 'cambios'}` : 'Nada'}</dd>
        <dt>Tiempo real</dt>
        <dd>{tiempoReal ? 'Conectado' : 'Sin conectar: se pone al día cada minuto'}</dd>
        <dt>Versión</dt>
        <dd>{__VERSION__}</dd>
      </dl>
      {fallo && <p className="pequeno texto-retrasada">{fallo.mensaje}</p>}
      <div className="fila-botones-izq">
        <button className="boton boton-pequeno" onClick={sincronizar} disabled={trabajando || !sincronizarAhora}>
          <Icono nombre="sincronizar" tam={16} /> {trabajando ? 'Sincronizando…' : 'Sincronizar ahora'}
        </button>
      </div>
      <p className="tenue pequeno">
        Si alguien no ve lo mismo que tú, que pulse «Sincronizar ahora» y compare la versión: si es más antigua, que cierre y
        vuelva a abrir la app.
      </p>
    </div>
  );
}

// ---------- Campos por tipo ----------

function SeccionCampos() {
  const { datos, acciones } = useDatos();
  const a = datos.ajustes;
  const alternar = (tipo: TipoPieza, campo: CampoOpcional) => {
    const actuales = a.camposActivos[tipo];
    const nuevos = actuales.includes(campo) ? actuales.filter((c) => c !== campo) : [...actuales, campo];
    acciones.guardarAjustes({ ...a, camposActivos: { ...a.camposActivos, [tipo]: nuevos } });
  };
  return (
    <section className="tarjeta seccion">
      <header className="seccion-cabecera">
        <div>
          <h2>Campos visibles</h2>
        </div>
        <button
          className="boton boton-pequeno"
          onClick={() => acciones.guardarAjustes({ ...a, camposActivos: structuredClone(CAMPOS_POR_DEFECTO) })}
        >
          Restablecer
        </button>
      </header>
      <div className="matriz-campos" role="table">
        <div className="matriz-fila matriz-cabecera" role="row">
          <span role="columnheader">Campo</span>
          {TIPOS_PIEZA.map((t) => (
            <span key={t} role="columnheader" title={ETIQUETA_TIPO[t]}>
              <Icono nombre={ICONO_TIPO[t]} tam={18} />
              <span className="solo-ancho">{ETIQUETA_TIPO[t]}</span>
            </span>
          ))}
        </div>
        {CAMPOS_OPCIONALES.map((campo) => (
          <div key={campo} className="matriz-fila" role="row">
            <span role="rowheader">
              {CAMPOS[campo].etiqueta}
              {CAMPOS[campo].ayuda && <small className="tenue"> · {CAMPOS[campo].ayuda}</small>}
            </span>
            {TIPOS_PIEZA.map((t) => (
              <label key={t} role="cell" className="matriz-celda">
                <input
                  type="checkbox"
                  checked={a.camposActivos[t].includes(campo)}
                  onChange={() => alternar(t, campo)}
                  aria-label={`${CAMPOS[campo].etiqueta} en ${ETIQUETA_TIPO[t]}`}
                />
              </label>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

// ---------- Objetivos ----------

function SeccionObjetivos() {
  const { datos, acciones } = useDatos();
  const [nuevo, setNuevo] = useState('');
  const a = datos.ajustes;
  const guardar = (objetivos: string[]) => acciones.guardarAjustes({ ...a, objetivos });
  return (
    <section className="tarjeta seccion">
      <h2>Objetivos</h2>
      <div className="chips-filtro">
        {a.objetivos.map((o) => (
          <span key={o} className="chip-filtro chip-borrable">
            {o}
            <button onClick={() => guardar(a.objetivos.filter((x) => x !== o))} aria-label={`Quitar ${o}`}>
              <Icono nombre="cerrar" tam={14} />
            </button>
          </span>
        ))}
      </div>
      <form
        className="input-con-boton"
        onSubmit={(e) => {
          e.preventDefault();
          const v = nuevo.trim();
          if (v && !a.objetivos.includes(v)) guardar([...a.objetivos, v]);
          setNuevo('');
        }}
      >
        <input value={nuevo} onChange={(e) => setNuevo(e.target.value)} placeholder="Nuevo objetivo" />
        <button className="boton" type="submit" disabled={!nuevo.trim()}>
          Añadir
        </button>
      </form>
    </section>
  );
}

// ---------- Equipo ----------

function SeccionEquipo() {
  const { datos, acciones } = useDatos();
  const confirmar = useConfirmar();
  const [nuevo, setNuevo] = useState('');
  const a = datos.ajustes;
  const guardar = (equipo: Ajustes['equipo']) => acciones.guardarAjustes({ ...a, equipo });

  async function quitar(m: Ajustes['equipo'][number]) {
    const asignadas = datos.piezas.filter((p) => p.responsable === m.id && p.estado !== 'subido').length;
    if (
      asignadas > 0 &&
      !(await confirmar({
        titulo: `¿Quitar a ${m.nombre}?`,
        mensaje: `Tiene ${asignadas} piezas pendientes asignadas. Quedarán sin responsable.`,
        aceptar: 'Quitar',
        peligro: true,
      }))
    )
      return;
    guardar(a.equipo.filter((x) => x.id !== m.id));
  }

  return (
    <section className="tarjeta seccion">
      <h2>Equipo</h2>
      {a.equipo.length > 0 && (
        <div className="chips-filtro">
          {a.equipo.map((m) => (
            <span key={m.id} className="chip-filtro chip-borrable">
              {m.nombre}
              <button onClick={() => quitar(m)} aria-label={`Quitar ${m.nombre}`}>
                <Icono nombre="cerrar" tam={14} />
              </button>
            </span>
          ))}
        </div>
      )}
      <form
        className="input-con-boton"
        onSubmit={(e) => {
          e.preventDefault();
          const v = nuevo.trim();
          if (v && !a.equipo.some((m) => m.nombre.toLowerCase() === v.toLowerCase())) guardar([...a.equipo, { id: nuevoId(), nombre: v }]);
          setNuevo('');
        }}
      >
        <input value={nuevo} onChange={(e) => setNuevo(e.target.value)} placeholder="Nombre" maxLength={30} />
        <button className="boton" type="submit" disabled={!nuevo.trim()}>
          Añadir
        </button>
      </form>
    </section>
  );
}

// ---------- Fechas señaladas ----------

// ---------- Navidad (solo en temporada) ----------

function SeccionNavidad() {
  const [activa, setActiva] = useState(() => decoracionNavidad());
  return (
    <section className="tarjeta seccion">
      <h2>Navidad</h2>
      <label className="interruptor">
        <input
          type="checkbox"
          checked={activa}
          onChange={(e) => {
            setDecoracionNavidad(e.target.checked);
            setActiva(e.target.checked);
          }}
        />
        <span>Decoración navideña en este dispositivo</span>
      </label>
    </section>
  );
}

function SeccionFechas() {
  const { datos, acciones } = useDatos();
  const a = datos.ajustes;
  const [nombre, setNombre] = useState('');
  const [fecha, setFecha] = useState('');
  const [anual, setAnual] = useState(true);
  const guardar = (cambios: Partial<Ajustes>) => acciones.guardarAjustes({ ...a, ...cambios });

  return (
    <section className="tarjeta seccion">
      <h2>Fechas señaladas</h2>
      <label className="interruptor">
        <input
          type="checkbox"
          checked={a.mostrarFechasSenaladas}
          onChange={(e) => guardar({ mostrarFechasSenaladas: e.target.checked })}
        />
        <span>Festivos y fechas comerciales</span>
      </label>
      {a.fechasPropias.length > 0 && (
        <ul className="lista-simple">
          {a.fechasPropias
            .slice()
            .sort((x, y) => x.dia.localeCompare(y.dia))
            .map((f) => (
              <li key={f.id}>
                <span>
                  <b>{f.dia.split('-').reverse().join('/')}</b>
                  {f.anio ? `/${f.anio}` : ' (cada año)'} · {f.nombre}
                </span>
                <button
                  className="boton-icono"
                  onClick={() => guardar({ fechasPropias: a.fechasPropias.filter((x) => x.id !== f.id) })}
                  aria-label={`Quitar ${f.nombre}`}
                >
                  <Icono nombre="papelera" tam={18} />
                </button>
              </li>
            ))}
        </ul>
      )}
      <form
        className="fila-fecha-propia"
        onSubmit={(e) => {
          e.preventDefault();
          if (!nombre.trim() || !fecha) return;
          const [anio, m, d] = partesFecha(fecha);
          guardar({
            fechasPropias: [
              ...a.fechasPropias,
              {
                id: nuevoId(),
                nombre: nombre.trim(),
                dia: `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                anio: anual ? null : anio,
              },
            ],
          });
          setNombre('');
          setFecha('');
        }}
      >
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Fiesta local, aniversario…" />
        <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        <label className="interruptor">
          <input type="checkbox" checked={anual} onChange={(e) => setAnual(e.target.checked)} />
          <span>Cada año</span>
        </label>
        <button className="boton" type="submit" disabled={!nombre.trim() || !fecha}>
          Añadir
        </button>
      </form>
    </section>
  );
}

// ---------- Copia de seguridad ----------

function SeccionCopia() {
  const { acciones, datosCompletos } = useDatos();
  const clientes = useClientesPorId();
  const confirmar = useConfirmar();
  const aviso = useAviso();
  const input = useRef<HTMLInputElement>(null);
  const { modo } = useSesion();
  const [ultima, setUltima] = useState(() => localStorage.getItem(CLAVE_ULTIMA_COPIA));

  // Todo, también los meses antiguos que no están cargados.
  async function exportar() {
    descargar(
      JSON.stringify(crearCopiaSeguridad(await datosCompletos()), null, 2),
      `saomen-copia-${hoyISO()}.json`,
      'application/json',
    );
    localStorage.setItem(CLAVE_ULTIMA_COPIA, hoyISO());
    setUltima(hoyISO());
  }

  async function importar(archivo: File) {
    try {
      const nuevos = leerCopiaSeguridad(await archivo.text());
      const ok = await confirmar({
        titulo: 'Importar copia de seguridad',
        mensaje: (
          <>
            Se reemplazarán <b>todos los datos actuales</b> por los de la copia: {nuevos.clientes.length} clientes,{' '}
            {nuevos.piezas.length} piezas y {nuevos.planes.length} planes.
            <br />
            Si no estás seguro, exporta antes una copia de lo actual.
          </>
        ),
        aceptar: 'Reemplazar todo',
        peligro: true,
      });
      if (!ok) return;
      await acciones.reemplazarTodo(nuevos);
      aviso('Copia importada correctamente');
    } catch (e) {
      aviso(e instanceof Error ? e.message : 'No se ha podido leer el archivo.', 'error');
    } finally {
      if (input.current) input.current.value = '';
    }
  }

  async function borrarTodo() {
    const ok = await confirmar({
      titulo: '¿Borrar todos los datos?',
      mensaje:
        modo === 'nube'
          ? 'Se borrarán clientes, piezas, tareas y ajustes PARA TODO EL EQUIPO y se restaurarán los planes de ejemplo. Exporta antes una copia.'
          : 'Se borrarán clientes, piezas, tareas y ajustes de este navegador y se restaurarán los planes de ejemplo. Exporta antes una copia si la necesitas.',
      aceptar: 'Borrar todo',
      peligro: true,
    });
    if (!ok) return;
    await acciones.reemplazarTodo(datosIniciales());
    aviso('Datos borrados');
  }

  const dias = ultima ? Math.round((Date.parse(hoyISO()) - Date.parse(ultima)) / 86400000) : null;

  return (
    <section className="tarjeta seccion">
      <h2>Copia de seguridad</h2>
      <p className={`pequeno ${dias === null || dias > 7 ? 'texto-retrasada' : 'tenue'}`}>
        {ultima ? `Última copia: hace ${dias} ${dias === 1 ? 'día' : 'días'}` : 'Todavía no has hecho ninguna copia.'}
      </p>
      <div className="fila-botones-izq">
        <button className="boton boton-primario" onClick={exportar}>
          <Icono nombre="descargar" tam={18} /> Exportar copia (.json)
        </button>
        <button className="boton" onClick={() => input.current?.click()}>
          <Icono nombre="subir" tam={18} /> Importar copia
        </button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => e.target.files?.[0] && importar(e.target.files[0])}
        />
      </div>
      <h3>Exportar todo</h3>
      <div className="fila-botones-izq">
        <button
          className="boton"
          onClick={async () =>
            descargar(generarCsv((await datosCompletos()).piezas, clientes), `saomen-todas-las-piezas-${hoyISO()}.csv`, 'text/csv;charset=utf-8')
          }
        >
          <Icono nombre="lista" tam={18} /> Todas las piezas (.csv)
        </button>
        <button
          className="boton"
          onClick={async () => {
            const todo = await datosCompletos();
            descargar(generarIcs(todo.piezas, todo.eventos, clientes), `saomen-calendario-${hoyISO()}.ics`, 'text/calendar;charset=utf-8');
          }}
        >
          <Icono nombre="calendario" tam={18} /> Calendario completo (.ics)
        </button>
      </div>
      <h3 className="texto-peligro">Zona peligrosa</h3>
      <div>
        <button className="boton boton-peligro-suave" onClick={borrarTodo}>
          <Icono nombre="papelera" tam={18} /> Borrar todos los datos
        </button>
      </div>
    </section>
  );
}
