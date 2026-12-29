import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Atras } from '../estado/Navegacion';
import type { Ajustes, CampoOpcional, TipoPieza } from '../modelo/tipos';
import { CAMPOS_OPCIONALES, TIPOS_PIEZA, TIPOS_PROYECTO } from '../modelo/tipos';
import { CAMPOS, ETIQUETA_TIPO } from '../modelo/catalogo';
import { useClientesPorId, useDatos } from '../estado/DatosProvider';
import { Modal, useConfirmar } from '../componentes/Modal';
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
import { useZonaDeInicio, ZONAS, type Zona } from '../estado/Zona';
import { centimosDeTexto, textoDeCentimos } from '../logica/cobros';
import { ETIQUETA_TIPO_PROYECTO } from '../web/catalogoWeb';
import { DibujoAlCobrar, DibujoAlFacturar, DibujoHucha } from '../cobros/dibujosIva';
import { BotonGuiaIva } from '../cobros/GuiaIva';
import { SeccionNotificaciones } from '../notificaciones/SeccionNotificaciones';

const CLAVE_ULTIMA_COPIA = 'saomen:ultimaCopia';

export function PantallaAjustes() {
  return (
    <div className="pantalla ajustes">
      <header className="cabecera">
        <Atras />
        <h1>Ajustes</h1>
      </header>
      <SeccionCuenta />
      <SeccionNotificaciones />
      <SeccionInicio />
      <SeccionEquipo />
      <SeccionCampos />
      <SeccionObjetivos />
      <SeccionTarifas />
      <SeccionIva />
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

// ---------- Precios de referencia (web) ----------

/** Un precio que se guarda al salir del campo (vacío = sin precio). */
function CampoTarifa({ etiqueta, valor, onGuardar }: { etiqueta: string; valor: number | null; onGuardar: (v: number | null) => void }) {
  const [texto, setTexto] = useState(textoDeCentimos(valor));
  const [previo, setPrevio] = useState(valor);
  if (valor !== previo) {
    setPrevio(valor);
    setTexto(textoDeCentimos(valor));
  }
  const id = `tarifa-${etiqueta.toLowerCase().replace(/\W+/g, '-')}`;
  const guardar = () => {
    const c = texto.trim() ? centimosDeTexto(texto) : null;
    if (texto.trim() && !c) return setTexto(textoDeCentimos(valor));
    if (c !== valor) onGuardar(c);
  };
  return (
    <div className="campo">
      <label className="campo-etiqueta" htmlFor={id}>
        {etiqueta}
      </label>
      <div className="entrada-euros">
        <input
          id={id}
          inputMode="decimal"
          value={texto}
          placeholder="Sin precio"
          onChange={(e) => setTexto(e.target.value)}
          onBlur={guardar}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <span>€</span>
      </div>
    </div>
  );
}

function SeccionTarifas() {
  const { datos, acciones } = useDatos();
  const a = datos.ajustes;
  const t = a.tarifasWeb;
  const guardar = (tarifasWeb: typeof t) => acciones.guardarAjustes({ ...a, tarifasWeb });
  return (
    <section className="tarjeta seccion">
      <h2>Precios de referencia (web)</h2>
      <p className="tenue pequeno">
        Para no tener que acordarse: al crear un proyecto o un pack de horas, se ofrece este precio (sin IVA). Cambiarlos no cambia lo que ya tiene
        precio. Los precios de redes van en cada plan.
      </p>
      <div className="formulario formulario-tarifas">
        <CampoTarifa etiqueta="Hora (packs de horas)" valor={t.hora} onGuardar={(hora) => guardar({ ...t, hora })} />
        {TIPOS_PROYECTO.map((tipo) => (
          <CampoTarifa
            key={tipo}
            etiqueta={ETIQUETA_TIPO_PROYECTO[tipo]}
            valor={t.proyecto[tipo]}
            onGuardar={(v) => guardar({ ...t, proyecto: { ...t.proyecto, [tipo]: v } })}
          />
        ))}
      </div>
    </section>
  );
}

// ---------- IVA de los cobros ----------

const TIPOS_IVA = [21, 10, 4, 0];

function SeccionIva() {
  const { datos, acciones } = useDatos();
  const a = datos.ajustes;
  const guardar = (iva: Partial<Ajustes['iva']>) => acciones.guardarAjustes({ ...a, iva: { ...a.iva, ...iva } });
  const cuando: { caja: boolean; Dibujo: () => ReactElement; titulo: string; texto: string }[] = [
    { caja: false, Dibujo: DibujoAlFacturar, titulo: 'Al facturar (lo normal)', texto: 'El IVA de cada cuota cuenta en su trimestre, aunque el cliente aún no haya pagado.' },
    { caja: true, Dibujo: DibujoAlCobrar, titulo: 'Al cobrar (criterio de caja)', texto: 'Solo cuenta lo cobrado. Hay que estar dado de alta en ese régimen.' },
  ];
  return (
    <section className="tarjeta seccion seccion-iva">
      <header className="seccion-iva-cabecera">
        <DibujoHucha />
        <div>
          <h2>IVA de los cobros</h2>
          <p className="tenue pequeno">Escribís vuestros precios sin IVA y la app se lo suma. Lo que ya estaba apuntado se queda como estaba.</p>
        </div>
      </header>
      <BotonGuiaIva />
      <div className="campo">
        <span className="campo-etiqueta">¿Qué IVA lleváis normalmente?</span>
        <div className="chips-filtro" role="radiogroup" aria-label="IVA de lo nuevo">
          {TIPOS_IVA.map((pct) => (
            <button
              key={pct}
              type="button"
              role="radio"
              aria-checked={a.iva.porDefecto === pct}
              className={`chip-filtro ${a.iva.porDefecto === pct ? 'activo' : ''}`}
              onClick={() => guardar({ porDefecto: pct })}
            >
              {pct ? `${pct} %${pct === 21 ? ' · el general' : ''}` : 'Sin IVA'}
            </button>
          ))}
        </div>
        <span className="campo-ayuda">
          Para redes y webs, el general (21 %). Si a un cliente le cobráis distinto (con el IVA incluido o sin IVA), ponedlo en su ficha de Cobros.
        </span>
      </div>
      <div className="campo">
        <span className="campo-etiqueta">¿Cuándo pagáis el IVA a Hacienda?</span>
        <div className="opciones-grandes" role="radiogroup" aria-label="Cuándo se paga el IVA">
          {cuando.map((o) => (
            <button
              key={o.titulo}
              type="button"
              role="radio"
              aria-checked={a.iva.criterioCaja === o.caja}
              className={`opcion-grande ${a.iva.criterioCaja === o.caja ? 'activo' : ''}`}
              onClick={() => guardar({ criterioCaja: o.caja })}
            >
              <o.Dibujo />
              <b>{o.titulo}</b>
              <span>{o.texto}</span>
            </button>
          ))}
        </div>
        <span className="campo-ayuda">Sirve para la hucha del IVA de Cobros: qué entra en cada trimestre. Si no lo sabéis seguro, preguntad a la gestoría.</span>
      </div>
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

// ---------- Al abrir la app: Redes, Web o Cobros (en este dispositivo) ----------

const NOMBRE_ZONA: Record<Zona, string> = { redes: 'Redes', web: 'Web', cobros: 'Cobros' };

function SeccionInicio() {
  const [zona, setZona] = useZonaDeInicio();
  return (
    <section className="tarjeta seccion">
      <h2>Al abrir la app, empezar en</h2>
      <div className="segmentado" role="radiogroup" aria-label="Al abrir la app, empezar en">
        {ZONAS.map((z) => (
          <button key={z} role="radio" aria-checked={zona === z} className={zona === z ? 'activo' : ''} onClick={() => setZona(z)}>
            {NOMBRE_ZONA[z]}
          </button>
        ))}
      </div>
      <p className="tenue pequeno">
        Solo en este dispositivo: cada persona elige la parte que más usa. Para cambiar de parte en cualquier momento, toca «Redes | Web |
        Cobros» arriba de la primera pestaña (en el móvil) o junto al logo (en pantallas anchas).
      </p>
    </section>
  );
}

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
            {nuevos.piezas.length} piezas, {nuevos.planes.length} planes y {nuevos.clientesWeb.length} clientes web.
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

  const dias = ultima ? Math.round((Date.parse(hoyISO()) - Date.parse(ultima)) / 86400000) : null;
  const [borrando, setBorrando] = useState(false);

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
        <button className="boton boton-peligro-suave" onClick={() => setBorrando(true)}>
          <Icono nombre="papelera" tam={18} /> Borrar todos los datos
        </button>
      </div>
      {borrando && (
        <BorrarTodo
          enLaNube={modo === 'nube'}
          ultimaCopia={ultima ? (dias === 0 ? 'hoy' : `hace ${dias} ${dias === 1 ? 'día' : 'días'}`) : null}
          onExportar={exportar}
          onCerrar={() => setBorrando(false)}
          onBorrar={async () => {
            setBorrando(false);
            await acciones.reemplazarTodo(datosIniciales());
            aviso('Datos borrados');
          }}
        />
      )}
    </section>
  );
}

const FRASE_BORRAR = 'BORRAR TODO';
const ESPERA_BORRAR = 5;

/**
 * Borrar todos los datos pide confirmarlo tres veces, cada una más seria:
 * 1) qué se borra; 2) aviso en rojo, marcar «Entiendo» y esperar unos segundos;
 * 3) pantalla completa en rojo y escribir «BORRAR TODO». Cerrar en cualquier
 * paso (X, fuera, Escape, Cancelar) no borra nada.
 */
function BorrarTodo({
  enLaNube,
  ultimaCopia,
  onExportar,
  onCerrar,
  onBorrar,
}: {
  enLaNube: boolean;
  ultimaCopia: string | null;
  onExportar: () => Promise<void>;
  onCerrar: () => void;
  onBorrar: () => Promise<void>;
}) {
  const { datosCompletos } = useDatos();
  const [paso, setPaso] = useState<1 | 2 | 3>(1);
  const [cuenta, setCuenta] = useState<{ clientes: number; piezas: number; eventos: number; notas: number; web: number } | null>(null);
  const [entiendo, setEntiendo] = useState(false);
  const [espera, setEspera] = useState(ESPERA_BORRAR);
  const [frase, setFrase] = useState('');
  const quien = enLaNube ? 'para todo el equipo' : 'de este navegador';

  useEffect(() => {
    let vivo = true;
    datosCompletos().then(
      (d) =>
        vivo &&
        setCuenta({
          clientes: d.clientes.length,
          piezas: d.piezas.length,
          eventos: d.eventos.length,
          notas: d.notas.length,
          web: d.clientesWeb.length + d.proyectos.length + d.fechasWeb.length + d.packs.length + d.tiempos.length,
        }),
    );
    return () => {
      vivo = false;
    };
  }, [datosCompletos]);

  useEffect(() => {
    if (paso !== 2) return;
    setEspera(ESPERA_BORRAR);
    const t = setInterval(() => setEspera((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [paso]);

  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  const resumen = cuenta
    ? `${plural(cuenta.clientes, 'cliente', 'clientes')}, ${plural(cuenta.piezas, 'pieza', 'piezas')}, ${plural(cuenta.eventos, 'tarea o evento', 'tareas y eventos')}, ${plural(cuenta.notas, 'nota', 'notas')} y ${cuenta.web ? `${plural(cuenta.web, 'registro', 'registros')} de la parte web (clientes, proyectos, fechas, packs y tiempo)` : 'la parte web'}`
    : 'todos los clientes, piezas, tareas, eventos, notas y la parte web';

  if (paso === 1) {
    return (
      <Modal
        abierto
        titulo="¿Borrar todos los datos?"
        onCerrar={onCerrar}
        ancho={440}
        pie={
          <>
            <button className="boton" onClick={onCerrar} autoFocus>
              Cancelar
            </button>
            <button className="boton boton-peligro" onClick={() => setPaso(2)}>
              Sí, continuar
            </button>
          </>
        }
      >
        <div className="texto-confirmar">
          Se borrarán <b>{resumen}</b>, además de los ajustes, {quien}. Los planes vuelven a los de ejemplo.
        </div>
      </Modal>
    );
  }

  if (paso === 2) {
    const listo = entiendo && espera === 0;
    return (
      <Modal
        abierto
        titulo="¿Seguro de verdad?"
        onCerrar={onCerrar}
        ancho={500}
        clase="borrar-aviso"
        pie={
          <>
            <button className="boton" onClick={onCerrar} autoFocus>
              No, cancelar
            </button>
            <button className="boton boton-peligro" disabled={!listo} onClick={() => setPaso(3)}>
              {espera > 0 ? `Espera ${espera} s…` : 'Sí, estoy seguro'}
            </button>
          </>
        }
      >
        <div className="borrar-alerta">
          <Icono nombre="papelera" tam={22} />
          <p>
            <b>Esto no se puede deshacer.</b> Si no tienes una copia, se pierde todo {enLaNube ? 'para todo el equipo' : 'en este navegador'} y no hay forma de recuperarlo.
          </p>
        </div>
        <p className={ultimaCopia === 'hoy' ? 'tenue' : 'texto-retrasada'}>
          {ultimaCopia ? `Tu última copia es de ${ultimaCopia}.` : 'No has hecho ninguna copia de seguridad.'}
        </p>
        <div className="fila-botones-izq">
          <button className="boton boton-primario" onClick={onExportar}>
            <Icono nombre="descargar" tam={18} /> Exportar copia ahora
          </button>
        </div>
        <label className="borrar-entiendo">
          <input type="checkbox" checked={entiendo} onChange={(e) => setEntiendo(e.target.checked)} />
          <span>Entiendo que se borran {resumen} {quien} y que no se puede deshacer.</span>
        </label>
      </Modal>
    );
  }

  const coincide = frase.trim().toUpperCase() === FRASE_BORRAR;
  return (
    <Modal
      abierto
      completa
      titulo="Última oportunidad"
      onCerrar={onCerrar}
      clase="borrar-ultimo"
      pie={
        <>
          <button className="boton boton-primario" onClick={onCerrar}>
            No, no borrar nada
          </button>
          <button className="boton boton-peligro" disabled={!coincide} onClick={onBorrar}>
            <Icono nombre="papelera" tam={18} /> Borrar todo para siempre
          </button>
        </>
      }
    >
      <div className="borrar-final">
        <div className="borrar-final-icono" aria-hidden>
          <Icono nombre="papelera" tam={40} />
        </div>
        <h2>Vas a borrar TODO</h2>
        <p>
          {resumen.charAt(0).toUpperCase() + resumen.slice(1)} desaparecen {quien}. <b>No hay vuelta atrás.</b>
        </p>
        <label className="campo">
          <span className="campo-etiqueta">
            Para confirmarlo, escribe <b>{FRASE_BORRAR}</b>
          </span>
          <input
            value={frase}
            onChange={(e) => setFrase(e.target.value)}
            placeholder={FRASE_BORRAR}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={frase !== '' && !coincide}
          />
        </label>
      </div>
    </Modal>
  );
}
