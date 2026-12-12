import { useState } from 'react';
import type { FechaWeb } from '../modelo/tipos';
import { TIPOS_FECHA_WEB } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useIr } from '../estado/Navegacion';
import { Modal } from '../componentes/Modal';
import { Campo, EntradaFechaHora, soltarFoco, TextoAuto } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { useAviso } from '../componentes/Avisos';
import { CampoResponsable } from '../componentes/Equipo';
import { conTecladoFisico } from '../componentes/useMedia';
import { nuevoId } from '../logica/util';
import { hoyISO } from '../logica/fechas';
import { proyectoAbierto } from '../logica/web';
import { useWeb } from './EstadoWeb';
import { EJEMPLO_FECHA, ETIQUETA_TIPO_FECHA, ICONO_FECHA } from './catalogoWeb';
import { tituloFecha } from './comunesWeb';

/**
 * Ficha de una fecha de la parte web (entrega, revisión, reunión…). Las que
 * ya existen se guardan al momento («Guardar» cierra con lo que quede a
 * medias); las nuevas, al pulsar «Crear».
 */
export function FichaFechaWeb() {
  const { datos, acciones } = useDatos();
  const { fechaAbierta, abrirFecha } = useWeb();
  const aviso = useAviso();
  const ir = useIr();
  const [borrador, setBorrador] = useState<FechaWeb | null>(null);
  const [previa, setPrevia] = useState(fechaAbierta);

  if (fechaAbierta !== previa) {
    setPrevia(fechaAbierta);
    if (fechaAbierta && 'nueva' in fechaAbierta) {
      const n = fechaAbierta.nueva;
      const activos = datos.clientesWeb.filter((c) => c.activo);
      const proyecto = datos.proyectos.find((p) => p.id === n.proyectoId);
      const clienteId = n.clienteId ?? proyecto?.clienteId ?? (activos.length === 1 ? activos[0].id : '');
      setBorrador({
        id: nuevoId(),
        clienteId,
        proyectoId: n.proyectoId ?? null,
        tipo: n.tipo ?? 'entrega',
        titulo: n.titulo ?? '',
        fecha: n.fecha ?? hoyISO(),
        hora: n.hora ?? null,
        hecho: false,
        responsable: proyecto?.responsable ?? datos.clientesWeb.find((c) => c.id === clienteId)?.responsable ?? null,
        notas: '',
      });
    } else setBorrador(null);
  }

  const existente = fechaAbierta && 'id' in fechaAbierta ? datos.fechasWeb.find((f) => f.id === fechaAbierta.id) : undefined;
  const f = existente ?? borrador;
  if (!fechaAbierta || !f) return null;
  const esNueva = !existente;
  const proyecto = datos.proyectos.find((p) => p.id === f.proyectoId);
  const proyectos = datos.proyectos.filter((p) => p.clienteId === f.clienteId && (proyectoAbierto(p.estado) || p.id === f.proyectoId));
  const clientes = datos.clientesWeb
    .filter((c) => c.activo || c.id === f.clienteId)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const cerrar = () => abrirFecha(null);
  const set = (c: Partial<FechaWeb>) => (esNueva ? setBorrador({ ...f, ...c }) : acciones.guardarWeb('fechasWeb', { ...f, ...c }));

  return (
    <Modal
      abierto
      titulo={esNueva ? 'Nueva fecha' : tituloFecha(f, proyecto)}
      onCerrar={cerrar}
      ancho={540}
      pie={
        esNueva ? (
          <>
            <button className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button
              className="boton boton-primario"
              disabled={!f.clienteId}
              onClick={() => {
                acciones.guardarWeb('fechasWeb', { ...f, titulo: f.titulo.trim() });
                cerrar();
              }}
            >
              Crear
            </button>
          </>
        ) : (
          <>
            <button
              className="boton boton-pie-eliminar"
              onClick={() => {
                acciones.eliminarWeb('fechasWeb', [f.id]);
                cerrar();
                aviso('Fecha eliminada', 'ok', () => acciones.guardarWeb('fechasWeb', f));
              }}
              aria-label="Eliminar"
              title="Eliminar"
            >
              <Icono nombre="papelera" tam={18} /> <span className="solo-ancho">Eliminar</span>
            </button>
            <button className="boton" onClick={() => set({ hecho: !f.hecho })}>
              <Icono nombre="check" tam={18} /> {f.hecho ? 'Marcar pendiente' : 'Marcar hecha'}
            </button>
            <button
              className="boton boton-primario"
              onClick={() => {
                soltarFoco();
                cerrar();
                aviso('Cambios guardados');
              }}
            >
              Guardar
            </button>
          </>
        )
      }
    >
      <div className="formulario">
        {!esNueva && proyecto && (
          <button
            className="boton boton-suave campo-completo"
            onClick={() => {
              cerrar();
              ir(`/web/proyectos/${proyecto.id}`);
            }}
          >
            <Icono nombre="navegador" tam={18} /> Ver el proyecto
          </button>
        )}
        <div className="campo campo-completo">
          <span className="campo-etiqueta" id="etiqueta-tipo-fecha">
            ¿Qué es?
          </span>
          <div className="segmentado" role="radiogroup" aria-labelledby="etiqueta-tipo-fecha">
            {TIPOS_FECHA_WEB.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={f.tipo === t} className={f.tipo === t ? 'activo' : ''} onClick={() => set({ tipo: t })}>
                <Icono nombre={ICONO_FECHA[t]} tam={16} /> {ETIQUETA_TIPO_FECHA[t]}
              </button>
            ))}
          </div>
        </div>
        <Campo etiqueta="Título" ancho="completo" ayuda={f.titulo.trim() ? undefined : `Si lo dejas vacío: «${tituloFecha({ ...f, titulo: '' }, proyecto)}»`}>
          <input
            autoFocus={esNueva && !!f.clienteId && conTecladoFisico()}
            value={f.titulo}
            onChange={(e) => set({ titulo: e.target.value })}
            placeholder={EJEMPLO_FECHA[f.tipo]}
          />
        </Campo>
        <Campo etiqueta="Cliente *">
          <select
            value={f.clienteId}
            onChange={(e) => {
              const clienteId = e.target.value;
              if (clienteId) set({ clienteId, proyectoId: null });
            }}
          >
            {!f.clienteId && <option value="">Elige un cliente</option>}
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="Proyecto">
          <select value={f.proyectoId ?? ''} disabled={!f.clienteId} onChange={(e) => set({ proyectoId: e.target.value || null })}>
            <option value="">Sin proyecto</option>
            {proyectos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="Fecha">
          <EntradaFechaHora tipo="date" valor={f.fecha} onCambiar={(fecha) => fecha && set({ fecha })} />
        </Campo>
        <Campo etiqueta="Hora">
          <EntradaFechaHora tipo="time" valor={f.hora} onCambiar={(hora) => set({ hora })} />
        </Campo>
        <CampoResponsable valor={f.responsable} onCambiar={(responsable) => set({ responsable })} />
        <Campo etiqueta="Notas" ancho="completo">
          <TextoAuto value={f.notas} onChange={(e) => set({ notas: e.target.value })} placeholder="Qué hay que enseñar, qué falta del cliente…" />
        </Campo>
      </div>
    </Modal>
  );
}
