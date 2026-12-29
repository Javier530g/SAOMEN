import { useState, type FormEvent } from 'react';
import type { ClienteWeb, FechaISO, PackHoras, ProyectoWeb } from '../modelo/tipos';
import { ESTADOS_PROYECTO, TIPOS_PROYECTO } from '../modelo/tipos';
import { COLORES_CLIENTE } from '../modelo/catalogo';
import { useDatos } from '../estado/DatosProvider';
import { Modal } from '../componentes/Modal';
import { Campo, TextoAuto } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { CampoResponsable } from '../componentes/Equipo';
import { EnlacesDelTexto } from '../componentes/Enlaces';
import { conTecladoFisico } from '../componentes/useMedia';
import { ahora, nuevoId } from '../logica/util';
import { hoyISO } from '../logica/fechas';
import { entregaDe, formatoMinutos, minutosDeHoras } from '../logica/web';
import {
  alAceptarProyecto,
  alEntregarProyecto,
  cobroPuntual,
  formatoEuros,
  idCobroPack,
  idCobroProyecto,
  textoDeCentimos,
} from '../logica/cobros';
import { EditorPrecio, estadoPrecioInicial, validarPrecio, type EstadoPrecio } from '../cobros/Formularios';
import { useIvaCliente } from '../cobros/Condiciones';
import type { Cobro, Plazo } from '../modelo/tipos';
import { ETIQUETA_ESTADO_PROYECTO, ETIQUETA_TIPO_PROYECTO, ICONO_PROYECTO } from './catalogoWeb';

/**
 * Formularios de la parte web. Como los de redes: se edita una copia y solo
 * se guarda al pulsar el botón; cerrar la ventana no cambia nada.
 */

// ---------- Cliente web ----------

export function nuevoClienteWeb(n: number): ClienteWeb {
  return {
    id: nuevoId(),
    nombre: '',
    sector: '',
    color: COLORES_CLIENTE[(n + 6) % COLORES_CLIENTE.length],
    responsable: null,
    activo: true,
    notas: '',
    clienteRedesId: null,
    creadoEn: ahora(),
  };
}

export function FormularioClienteWeb({
  cliente,
  onCerrar,
  onCreado,
}: {
  cliente: ClienteWeb | null;
  onCerrar: () => void;
  onCreado?: (c: ClienteWeb) => void;
}) {
  const { datos, acciones } = useDatos();
  const [c, setC] = useState<ClienteWeb | null>(cliente);
  const [previo, setPrevio] = useState(cliente);
  if (cliente !== previo) {
    setPrevio(cliente);
    setC(cliente);
  }
  if (!c) return null;
  const esNuevo = !datos.clientesWeb.some((x) => x.id === c.id);
  const set = (cambios: Partial<ClienteWeb>) => setC({ ...c, ...cambios });
  // Los de redes que aún no están en web, para no escribirlos dos veces.
  const yaEnWeb = new Set(datos.clientesWeb.map((x) => x.clienteRedesId));
  const deRedes = datos.clientes
    .filter((x) => x.activo && (!yaEnWeb.has(x.id) || x.id === c.clienteRedesId))
    .sort((a, b) => a.nombreComercial.localeCompare(b.nombreComercial, 'es'));

  function guardar(e: FormEvent) {
    e.preventDefault();
    if (!c || !c.nombre.trim()) return;
    const guardado = { ...c, nombre: c.nombre.trim() };
    acciones.guardarWeb('clientesWeb', guardado);
    onCerrar();
    if (esNuevo) onCreado?.(guardado);
  }

  return (
    <Modal
      abierto
      titulo={esNuevo ? 'Nuevo cliente web' : `Editar ${cliente?.nombre}`}
      onCerrar={onCerrar}
      ancho={560}
      pie={
        <>
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" form="form-cliente-web" type="submit" disabled={!c.nombre.trim()}>
            {esNuevo ? 'Crear cliente' : 'Guardar'}
          </button>
        </>
      }
    >
      <form id="form-cliente-web" className="formulario" onSubmit={guardar}>
        {deRedes.length > 0 && (
          <Campo
            etiqueta="¿Ya es cliente de redes?"
            ancho="completo"
            ayuda={c.clienteRedesId ? 'Se copian el nombre, el sector y el color.' : 'Si lo es, elígelo y se copian sus datos.'}
          >
            <select
              value={c.clienteRedesId ?? ''}
              onChange={(e) => {
                const r = datos.clientes.find((x) => x.id === e.target.value);
                if (!r) return set({ clienteRedesId: null });
                set({
                  clienteRedesId: r.id,
                  nombre: r.nombreComercial,
                  sector: r.sector,
                  color: r.color,
                  responsable: c.responsable ?? r.responsable,
                });
              }}
            >
              <option value="">No, solo web</option>
              {deRedes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombreComercial}
                </option>
              ))}
            </select>
          </Campo>
        )}
        <Campo etiqueta="Nombre *">
          <input
            autoFocus={esNuevo && conTecladoFisico()}
            value={c.nombre}
            onChange={(e) => set({ nombre: e.target.value })}
            placeholder="Joyería Mabel"
            required
          />
        </Campo>
        <Campo etiqueta="Sector">
          <input value={c.sector} onChange={(e) => set({ sector: e.target.value })} placeholder="Joyería, hostelería…" />
        </Campo>
        <Campo etiqueta="Color" ancho="completo">
          <div className="selector-color">
            {COLORES_CLIENTE.map((col) => (
              <button
                key={col}
                type="button"
                className={`muestra-color ${c.color === col ? 'activo' : ''}`}
                style={{ background: col }}
                onClick={() => set({ color: col })}
                aria-label={`Color ${col}`}
              />
            ))}
            <input type="color" value={c.color} onChange={(e) => set({ color: e.target.value })} aria-label="Otro color" />
          </div>
        </Campo>
        <CampoResponsable etiqueta="Lo lleva" valor={c.responsable} onCambiar={(responsable) => set({ responsable })} />
        <Campo etiqueta="Notas generales" ancho="completo">
          <TextoAuto
            value={c.notas}
            onChange={(e) => set({ notas: e.target.value })}
            placeholder="Dónde está alojada la web, quién decide los cambios…"
          />
        </Campo>
        {!esNuevo && (
          <label className="interruptor campo-completo">
            <input type="checkbox" checked={c.activo} onChange={(e) => set({ activo: e.target.checked })} />
            <span>Cliente activo</span>
          </label>
        )}
        <p className="nota-privacidad campo-completo">
          No guardes teléfonos, emails, DNI, direcciones, datos bancarios ni contraseñas.
        </p>
      </form>
    </Modal>
  );
}

// ---------- Proyecto ----------

export function nuevoProyecto(clienteId = ''): ProyectoWeb {
  const t = ahora();
  return {
    id: nuevoId(),
    clienteId,
    tipo: 'web',
    nombre: '',
    estado: 'en-curso',
    horasPrevistas: null,
    enlaces: '',
    responsable: null,
    notas: '',
    creadoEn: t,
    actualizadoEn: t,
  };
}

const horasDeTexto = (v: string) => {
  const n = Number(v.replace(',', '.'));
  return v.trim() === '' || !Number.isFinite(n) || n < 0 ? null : Math.round(n * 100) / 100;
};

export function FormularioProyecto({
  proyecto,
  onCerrar,
  onCreado,
}: {
  proyecto: ProyectoWeb | null;
  onCerrar: () => void;
  onCreado?: (p: ProyectoWeb) => void;
}) {
  const { datos, acciones } = useDatos();
  const [p, setP] = useState<ProyectoWeb | null>(proyecto);
  const [previo, setPrevio] = useState(proyecto);
  const [entrega, setEntrega] = useState<FechaISO>('');
  const [horasTexto, setHorasTexto] = useState('');
  const guardarCobroDe = useGuardarCobroDe();
  // Lo nuevo, con el IVA de siempre de su cliente.
  const ivaNuevo = useIvaCliente('web', proyecto?.clienteId);
  const cobroDe = (x: ProyectoWeb | null) => (x ? datos.cobros.find((c) => c.id === idCobroProyecto(x.id)) : undefined);
  const [precio, setPrecio] = useState<EstadoPrecio>(() => estadoPrecioInicial(cobroDe(proyecto)?.plazos ?? [], 'mitad', ivaNuevo));
  if (proyecto !== previo) {
    setPrevio(proyecto);
    setP(proyecto);
    setEntrega('');
    setHorasTexto(proyecto?.horasPrevistas == null ? '' : String(proyecto.horasPrevistas).replace('.', ','));
    setPrecio(estadoPrecioInicial(cobroDe(proyecto)?.plazos ?? [], 'mitad', ivaNuevo));
  }
  if (!p) return null;
  const esNuevo = !datos.proyectos.some((x) => x.id === p.id);
  const cobro = cobroDe(p);
  const fechaEntrega = esNuevo ? entrega || null : (entregaDe(p.id, datos.fechasWeb)?.fecha ?? null);
  const vPrecio = validarPrecio(precio, fechaEntrega);
  const referencia = datos.ajustes.tarifasWeb.proyecto[p.tipo];
  const set = (cambios: Partial<ProyectoWeb>) => setP({ ...p, ...cambios });
  const clientes = datos.clientesWeb
    .filter((c) => c.activo || c.id === p.clienteId)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const valido = !!p.clienteId && !!p.nombre.trim() && !vPrecio.error;

  function guardar(e: FormEvent) {
    e.preventDefault();
    if (!p || !valido) return;
    const guardado = { ...p, nombre: p.nombre.trim(), horasPrevistas: horasDeTexto(horasTexto) };
    acciones.guardarWeb('proyectos', guardado);
    // Su cobro: después del proyecto, para que mande lo de aquí (con lo de aceptar o entregar ya aplicado).
    const antes = datos.proyectos.find((x) => x.id === guardado.id);
    guardarCobroDe(cobro, vPrecio.plazos, {
      id: idCobroProyecto(guardado.id),
      parte: 'web',
      clienteId: guardado.clienteId,
      origen: 'proyecto',
      refId: guardado.id,
      concepto: guardado.nombre,
    }, (c) => {
      if (!antes || antes.estado === guardado.estado) return c;
      let r = c;
      if (antes.estado === 'propuesta') r = alAceptarProyecto(r, hoyISO());
      if (guardado.estado === 'entregado' && !fechaEntrega) r = alEntregarProyecto(r, hoyISO());
      return r;
    });
    if (esNuevo && entrega) {
      acciones.guardarWeb('fechasWeb', {
        id: nuevoId(),
        clienteId: guardado.clienteId,
        proyectoId: guardado.id,
        tipo: 'entrega',
        titulo: '',
        fecha: entrega,
        hora: null,
        hecho: false,
        responsable: guardado.responsable,
        notas: '',
      });
    }
    onCerrar();
    if (esNuevo) onCreado?.(guardado);
  }

  return (
    <Modal
      abierto
      titulo={esNuevo ? 'Nuevo proyecto' : `Editar ${proyecto?.nombre}`}
      onCerrar={onCerrar}
      ancho={580}
      pie={
        <>
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          {vPrecio.error && <span className="pie-error">{vPrecio.error}</span>}
          <button className="boton boton-primario" form="form-proyecto" type="submit" disabled={!valido}>
            {esNuevo ? 'Crear proyecto' : 'Guardar'}
          </button>
        </>
      }
    >
      <form id="form-proyecto" className="formulario" onSubmit={guardar}>
        <div className="campo campo-completo">
          <span className="campo-etiqueta" id="etiqueta-tipo-proyecto">
            ¿Qué es?
          </span>
          <div className="segmentado" role="radiogroup" aria-labelledby="etiqueta-tipo-proyecto">
            {TIPOS_PROYECTO.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={p.tipo === t} className={p.tipo === t ? 'activo' : ''} onClick={() => set({ tipo: t })}>
                <Icono nombre={ICONO_PROYECTO[t]} tam={16} /> {ETIQUETA_TIPO_PROYECTO[t]}
              </button>
            ))}
          </div>
        </div>
        <Campo etiqueta="Cliente *">
          <select value={p.clienteId} onChange={(e) => set({ clienteId: e.target.value })}>
            {!p.clienteId && <option value="">Elige un cliente</option>}
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="Nombre del proyecto *">
          <input
            autoFocus={esNuevo && !!p.clienteId && conTecladoFisico()}
            value={p.nombre}
            onChange={(e) => set({ nombre: e.target.value })}
            placeholder={p.tipo === 'ecommerce' ? 'Tienda online' : p.tipo === 'landing' ? 'Landing de Navidad' : 'Web nueva'}
          />
        </Campo>
        <Campo etiqueta="Estado">
          <select value={p.estado} onChange={(e) => set({ estado: e.target.value as ProyectoWeb['estado'] })}>
            {ESTADOS_PROYECTO.map((s) => (
              <option key={s} value={s}>
                {ETIQUETA_ESTADO_PROYECTO[s]}
              </option>
            ))}
          </select>
        </Campo>
        <Campo
          etiqueta="Horas previstas"
          ayuda={horasDeTexto(horasTexto) !== null ? `${formatoMinutos(minutosDeHoras(horasDeTexto(horasTexto)!))} para comparar con lo apuntado` : 'Las del presupuesto, si las hay'}
        >
          <input inputMode="decimal" value={horasTexto} onChange={(e) => setHorasTexto(e.target.value)} placeholder="40" />
        </Campo>
        {esNuevo && (
          <Campo etiqueta="Fecha de entrega" ayuda="Sale en el calendario web. Puedes añadir revisiones después.">
            <input type="date" value={entrega} onChange={(e) => setEntrega(e.target.value)} />
          </Campo>
        )}
        <CampoResponsable valor={p.responsable} onCambiar={(responsable) => set({ responsable })} />
        <EditorPrecio valor={precio} onCambiar={setPrecio} conEntrega entrega={fechaEntrega} />
        {referencia !== null && !precio.total.trim() && precio.filas.length === 0 && (
          <p className="campo-completo tenue pequeno">
            Precio de referencia de {ETIQUETA_TIPO_PROYECTO[p.tipo].toLowerCase()}: {formatoEuros(referencia)}.{' '}
            <button type="button" className="boton boton-suave boton-pequeno" onClick={() => setPrecio({ ...precio, total: textoDeCentimos(referencia) })}>
              Usar
            </button>
          </p>
        )}
        {p.estado === 'propuesta' && (precio.total.trim() || precio.filas.length > 0) && (
          <p className="campo-completo tenue pequeno">Mientras sea propuesta, es un presupuesto: no cuenta como deuda hasta que paséis el proyecto a «En curso».</p>
        )}
        <div className="campo campo-completo">
          <label className="campo-etiqueta" htmlFor="enlaces-proyecto">
            Enlaces
          </label>
          <TextoAuto
            id="enlaces-proyecto"
            value={p.enlaces}
            onChange={(e) => set({ enlaces: e.target.value })}
            placeholder="Web, web de pruebas, diseño en Figma… (uno por línea)"
          />
          <EnlacesDelTexto texto={p.enlaces} />
        </div>
        <Campo etiqueta="Notas" ancho="completo">
          <TextoAuto value={p.notas} onChange={(e) => set({ notas: e.target.value })} placeholder="Qué incluye, qué falta del cliente…" />
        </Campo>
        <p className="nota-privacidad campo-completo">No guardes contraseñas ni accesos: solo enlaces.</p>
      </form>
    </Modal>
  );
}

// ---------- Pack de horas ----------

export function nuevoPack(clienteId = ''): PackHoras {
  return { id: nuevoId(), clienteId, nombre: '', horas: 10, compradoEn: hoyISO(), caducaEn: null, notas: '', creadoEn: ahora() };
}

const HORAS_PACK = [5, 10, 20];

export function FormularioPack({ pack, onCerrar }: { pack: PackHoras | null; onCerrar: () => void }) {
  const { datos, acciones } = useDatos();
  const [k, setK] = useState<PackHoras | null>(pack);
  const [previo, setPrevio] = useState(pack);
  const [horasTexto, setHorasTexto] = useState('');
  const guardarCobroDe = useGuardarCobroDe();
  // Lo nuevo, con el IVA de siempre de su cliente.
  const ivaNuevo = useIvaCliente('web', pack?.clienteId);
  const inicial = (x: PackHoras | null): EstadoPrecio => ({
    ...estadoPrecioInicial((x && datos.cobros.find((c) => c.id === idCobroPack(x.id))?.plazos) || [], 'unico', ivaNuevo),
    ...(x && !datos.cobros.some((c) => c.id === idCobroPack(x.id)) ? { inicio: x.compradoEn } : {}),
  });
  const [precio, setPrecio] = useState<EstadoPrecio>(() => inicial(pack));
  if (pack !== previo) {
    setPrevio(pack);
    setK(pack);
    setHorasTexto(pack ? String(pack.horas).replace('.', ',') : '');
    setPrecio(inicial(pack));
  }
  if (!k) return null;
  const esNuevo = !datos.packs.some((x) => x.id === k.id);
  const cobro = datos.cobros.find((c) => c.id === idCobroPack(k.id));
  const vPrecio = validarPrecio(precio, null);
  const tarifa = datos.ajustes.tarifasWeb.hora;
  const set = (cambios: Partial<PackHoras>) => {
    setK({ ...k, ...cambios });
    // El pago va el día que se contrata (si no se ha cambiado a mano).
    if (cambios.compradoEn && precio.forma !== 'medida' && precio.inicio === k.compradoEn) setPrecio({ ...precio, inicio: cambios.compradoEn });
  };
  const horas = horasDeTexto(horasTexto);
  const nombreAuto = horas ? `Pack de ${String(horas).replace('.', ',')} h` : 'Pack de horas';
  const clientes = datos.clientesWeb
    .filter((c) => c.activo || c.id === k.clienteId)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const valido = !!k.clienteId && !!horas && !vPrecio.error;

  function guardar(e: FormEvent) {
    e.preventDefault();
    if (!k || !valido || !horas) return;
    const guardado = { ...k, horas, nombre: k.nombre.trim() || nombreAuto };
    acciones.guardarWeb('packs', guardado);
    guardarCobroDe(cobro, vPrecio.plazos, {
      id: idCobroPack(guardado.id),
      parte: 'web',
      clienteId: guardado.clienteId,
      origen: 'pack',
      refId: guardado.id,
      concepto: guardado.nombre,
    });
    onCerrar();
  }

  return (
    <Modal
      abierto
      titulo={esNuevo ? 'Nuevo pack de horas' : `Editar ${pack?.nombre}`}
      onCerrar={onCerrar}
      ancho={520}
      pie={
        <>
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          {vPrecio.error && <span className="pie-error">{vPrecio.error}</span>}
          <button className="boton boton-primario" form="form-pack" type="submit" disabled={!valido}>
            {esNuevo ? 'Crear pack' : 'Guardar'}
          </button>
        </>
      }
    >
      <form id="form-pack" className="formulario" onSubmit={guardar}>
        <Campo etiqueta="Cliente *">
          <select value={k.clienteId} onChange={(e) => set({ clienteId: e.target.value })}>
            {!k.clienteId && <option value="">Elige un cliente</option>}
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </Campo>
        <div className="campo">
          <label className="campo-etiqueta" htmlFor="horas-pack">
            Horas *
          </label>
          <input id="horas-pack" inputMode="decimal" value={horasTexto} onChange={(e) => setHorasTexto(e.target.value)} placeholder="10" />
          <div className="chips-filtro">
            {HORAS_PACK.map((h) => (
              <button key={h} type="button" className={`chip-filtro ${horas === h ? 'activo' : ''}`} onClick={() => setHorasTexto(String(h))}>
                {h} h
              </button>
            ))}
          </div>
        </div>
        <Campo etiqueta="Nombre" ancho="completo">
          <input value={k.nombre} onChange={(e) => set({ nombre: e.target.value })} placeholder={nombreAuto} />
        </Campo>
        <Campo etiqueta="Contratado el">
          <input type="date" value={k.compradoEn} onChange={(e) => e.target.value && set({ compradoEn: e.target.value })} />
        </Campo>
        <Campo etiqueta="Caduca el" ayuda="Déjalo vacío si no caduca">
          <input type="date" value={k.caducaEn ?? ''} onChange={(e) => set({ caducaEn: e.target.value || null })} />
        </Campo>
        <EditorPrecio valor={precio} onCambiar={setPrecio} />
        {tarifa !== null && horas !== null && horas > 0 && !precio.total.trim() && precio.filas.length === 0 && (
          <p className="campo-completo tenue pequeno">
            A {formatoEuros(tarifa)} la hora: {formatoEuros(Math.round(tarifa * horas))}.{' '}
            <button type="button" className="boton boton-suave boton-pequeno" onClick={() => setPrecio({ ...precio, total: textoDeCentimos(Math.round(tarifa * horas)) })}>
              Usar
            </button>
          </p>
        )}
        <Campo etiqueta="Notas" ancho="completo">
          <TextoAuto value={k.notas} onChange={(e) => set({ notas: e.target.value })} placeholder="Qué entra en el pack…" />
        </Campo>
      </form>
    </Modal>
  );
}

// ---------- Su cobro ----------

/**
 * Guarda el cobro de un proyecto o un pack con los plazos del formulario.
 * Sin precio, se quita (si no se ha cobrado nada: con algo cobrado, el
 * formulario no deja quitarlo).
 */
function useGuardarCobroDe() {
  const { acciones } = useDatos();
  return (
    previo: Cobro | undefined,
    plazos: Plazo[] | null,
    datos: Pick<Cobro, 'id' | 'parte' | 'clienteId' | 'origen' | 'refId' | 'concepto'>,
    ajustar: (c: Cobro) => Cobro = (c) => c,
  ) => {
    if (!plazos) {
      if (previo && !previo.plazos.some((p) => p.pagos.length > 0)) acciones.eliminarCobro(previo.id);
      return;
    }
    const base = previo ? { ...previo, ...datos, mensual: false, tramos: [], plazos } : cobroPuntual(datos, plazos);
    acciones.guardarCobro(ajustar(base));
  };
}
