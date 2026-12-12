import { useState } from 'react';
import { useIr } from '../estado/Navegacion';
import type { Evento } from '../modelo/tipos';
import { ETIQUETA_TIPO_EVENTO } from '../modelo/catalogo';
import { useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { Modal } from '../componentes/Modal';
import { Campo, EntradaFechaHora, soltarFoco, TextoAuto } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { esDeAgenda, SelectorQue, TITULO_AGENDA } from '../componentes/SelectorQue';
import { useAviso } from '../componentes/Avisos';
import { CampoResponsable } from '../componentes/Equipo';
import { nuevoId } from '../logica/util';
import { guionesDeGrabacion } from '../logica/agenda';
import { conTecladoFisico } from '../componentes/useMedia';
import { useMarcarTarea } from '../componentes/GrabacionHecha';

/** Ficha de una tarea de producción (grabación, reunión, entrega…). */
export function FichaEvento() {
  const { datos, acciones } = useDatos();
  const { eventoAbierto, abrirEvento } = useTrabajo();
  const aviso = useAviso();
  const ir = useIr();
  const marcarTarea = useMarcarTarea();
  const [borrador, setBorrador] = useState<Evento | null>(null);
  const [previo, setPrevio] = useState(eventoAbierto);

  if (eventoAbierto !== previo) {
    setPrevio(eventoAbierto);
    if (eventoAbierto && 'nuevo' in eventoAbierto) {
      setBorrador({
        id: nuevoId(),
        clienteId: eventoAbierto.nuevo.clienteId,
        tipo: 'grabacion',
        titulo: '',
        fecha: eventoAbierto.nuevo.fecha,
        hora: null,
        hecho: false,
        grabadas: [],
        responsable: datos.clientes.find((c) => c.id === eventoAbierto.nuevo.clienteId)?.responsable ?? null,
        notas: '',
      });
    } else setBorrador(null);
  }

  const existente = eventoAbierto && 'id' in eventoAbierto ? datos.eventos.find((e) => e.id === eventoAbierto.id) : undefined;
  const e = existente ?? borrador;
  if (!eventoAbierto || !e) return null;
  const esNuevo = !existente;
  const esReunion = e.tipo === 'reunion';
  // Lo de su mes y, si se graba a final de mes, lo del siguiente.
  const guiones = esNuevo ? [] : guionesDeGrabacion(e, datos.piezas, datos.ajustes.camposActivos);
  const mesGuiones = guiones.map((p) => p.mes).sort()[0];
  const cerrar = () => abrirEvento(null);
  // Los existentes se guardan al momento (y «Guardar» cierra con lo que quede
  // a medias); los nuevos, al pulsar «Crear».
  const set = (c: Partial<Evento>) => (esNuevo ? setBorrador({ ...e, ...c }) : acciones.guardarEvento({ ...e, ...c }));

  return (
    <Modal
      abierto
      titulo={esNuevo ? 'Nueva tarea' : ETIQUETA_TIPO_EVENTO[e.tipo]}
      onCerrar={cerrar}
      ancho={520}
      pie={
        esNuevo ? (
          <button
            className="boton boton-primario"
            disabled={!e.titulo.trim()}
            onClick={() => {
              acciones.guardarEvento(e);
              cerrar();
            }}
          >
            Crear
          </button>
        ) : (
          <>
            <button
              className="boton boton-pie-eliminar"
              onClick={() => {
                acciones.eliminarEvento(e.id);
                cerrar();
                aviso(esReunion ? 'Reunión eliminada' : 'Tarea eliminada', 'ok', () => acciones.guardarEvento(e));
              }}
              aria-label="Eliminar"
              title="Eliminar"
            >
              <Icono nombre="papelera" tam={18} /> <span className="solo-ancho">Eliminar</span>
            </button>
            <button className="boton" onClick={() => marcarTarea(e)}>
              <Icono nombre="check" tam={18} /> {e.hecho ? 'Marcar pendiente' : 'Marcar hecha'}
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
        {guiones.length > 0 && (
          <button
            className="boton boton-suave campo-completo"
            onClick={() => {
              cerrar();
              ir(`/clientes/${e.clienteId}?vista=guiones`, mesGuiones);
            }}
          >
            <Icono nombre="guion" tam={18} /> Guiones por grabar ({guiones.length})
          </button>
        )}
        <div className="campo campo-completo">
          <span className="campo-etiqueta">¿Qué es?</span>
          <SelectorQue soloAgenda valor={e.tipo} onCambiar={(q) => esDeAgenda(q) && set({ tipo: q })} />
        </div>
        <Campo etiqueta={TITULO_AGENDA[e.tipo].etiqueta.replace(' *', '')} ancho="completo">
          <input
            autoFocus={esNuevo && conTecladoFisico()}
            value={e.titulo}
            onChange={(x) => set({ titulo: x.target.value })}
            placeholder={TITULO_AGENDA[e.tipo].ejemplo}
          />
        </Campo>
        <Campo etiqueta="Cliente">
          <select value={e.clienteId ?? ''} onChange={(x) => set({ clienteId: x.target.value || null })}>
            <option value="">Sin cliente</option>
            {datos.clientes
              .filter((c) => c.activo || c.id === e.clienteId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombreComercial}
                </option>
              ))}
          </select>
        </Campo>
        <CampoResponsable valor={e.responsable} onCambiar={(responsable) => set({ responsable })} />
        <Campo etiqueta="Fecha">
          <EntradaFechaHora tipo="date" valor={e.fecha} onCambiar={(fecha) => fecha && set({ fecha })} />
        </Campo>
        <Campo etiqueta="Hora">
          <EntradaFechaHora tipo="time" valor={e.hora} onCambiar={(hora) => set({ hora })} />
        </Campo>
        <Campo etiqueta="Notas" ancho="completo">
          <TextoAuto value={e.notas} onChange={(x) => set({ notas: x.target.value })} placeholder="Qué llevar, planos, material…" />
        </Campo>
      </div>
    </Modal>
  );
}
