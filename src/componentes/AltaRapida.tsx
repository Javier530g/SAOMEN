import { useState } from 'react';
import type { FechaISO, Hora, Id, TipoEvento, TipoPieza } from '../modelo/tipos';
import { TIPOS_EVENTO, TIPOS_PIEZA } from '../modelo/tipos';
import { ETIQUETA_TIPO, ETIQUETA_TIPO_EVENTO } from '../modelo/catalogo';
import { useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { fechaLarga, mesDeFecha } from '../logica/fechas';
import { nuevaPieza } from '../logica/piezas';
import { nuevoId } from '../logica/util';
import { Modal } from './Modal';
import { Campo } from './comunes';
import { Icono, ICONO_TIPO } from './Icono';
import { useAviso } from './Avisos';
import { useAvisoChoque } from './MoverPieza';

type Que = TipoPieza | 'evento';
const CLAVE_ULTIMO = 'saomen:sesion:ultimoCliente';

/**
 * Añadir algo a un día en pocos toques: qué es (reel, historia…, o una
 * grabación), para qué cliente y un título. Lo demás se completa después.
 */
export function AltaRapida({
  fecha,
  clienteFijo,
  onCerrar,
}: {
  fecha: FechaISO | null;
  clienteFijo?: Id;
  onCerrar: () => void;
}) {
  const { datos, acciones } = useDatos();
  const { abrirPieza } = useTrabajo();
  const aviso = useAviso();
  const avisarChoque = useAvisoChoque();
  const activos = datos.clientes.filter((c) => c.activo).sort((a, b) => a.nombreComercial.localeCompare(b.nombreComercial, 'es'));
  const [que, setQue] = useState<Que>('reel');
  const [tipoEvento, setTipoEvento] = useState<TipoEvento>('grabacion');
  const [clienteId, setClienteId] = useState<Id>(() => {
    const ultimo = sessionStorage.getItem(CLAVE_ULTIMO);
    return clienteFijo ?? (activos.some((c) => c.id === ultimo) ? ultimo! : (activos[0]?.id ?? ''));
  });
  const [titulo, setTitulo] = useState('');
  const [dia, setDia] = useState<FechaISO>(fecha ?? '');
  const [hora, setHora] = useState<Hora | ''>('');
  const [previa, setPrevia] = useState(fecha);
  if (fecha !== previa) {
    setPrevia(fecha);
    setDia(fecha ?? '');
    setTitulo('');
  }
  if (fecha === null) return null;

  const puedeGuardar = !!dia && (que === 'evento' ? titulo.trim() !== '' : !!clienteId);

  const responsableCliente = datos.clientes.find((c) => c.id === clienteId)?.responsable ?? null;

  function guardar(abrir: boolean) {
    if (!puedeGuardar) return;
    sessionStorage.setItem(CLAVE_ULTIMO, clienteId);
    if (que === 'evento') {
      acciones.guardarEvento({
        id: nuevoId(),
        clienteId: clienteId || null,
        tipo: tipoEvento,
        titulo: titulo.trim(),
        fecha: dia,
        hora: hora || null,
        hecho: false,
        responsable: responsableCliente,
        notas: '',
      });
      aviso(`${ETIQUETA_TIPO_EVENTO[tipoEvento]} añadida`);
    } else {
      const p = nuevaPieza({
        clienteId,
        tipo: que,
        mes: mesDeFecha(dia),
        fecha: dia,
        hora: hora || null,
        titulo: titulo.trim(),
        responsable: responsableCliente,
        orden: Date.now(),
      });
      acciones.guardarPieza(p);
      if (abrir) abrirPieza(p.id);
      if (!avisarChoque(p) && !abrir) aviso(`${ETIQUETA_TIPO[que]} añadido`);
    }
    onCerrar();
  }

  return (
    <Modal
      abierto
      titulo={`Añadir · ${dia ? fechaLarga(dia) : ''}`}
      onCerrar={onCerrar}
      ancho={520}
      pie={
        <>
          {que !== 'evento' && (
            <button className="boton" disabled={!puedeGuardar} onClick={() => guardar(true)}>
              Añadir y completar
            </button>
          )}
          <button className="boton boton-primario" disabled={!puedeGuardar} onClick={() => guardar(false)}>
            Añadir
          </button>
        </>
      }
    >
      <form
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault();
          guardar(false);
        }}
      >
        <div className="campo campo-completo">
          <span className="campo-etiqueta">¿Qué es?</span>
          <div className="selector-que">
            {TIPOS_PIEZA.map((t) => (
              <button type="button" key={t} className={que === t ? 'activo' : ''} onClick={() => setQue(t)}>
                <Icono nombre={ICONO_TIPO[t]} tam={22} />
                {ETIQUETA_TIPO[t]}
              </button>
            ))}
            <button type="button" className={que === 'evento' ? 'activo' : ''} onClick={() => setQue('evento')}>
              <Icono nombre="camara" tam={22} />
              Grabación / tarea
            </button>
          </div>
        </div>
        {!clienteFijo && (
          <Campo etiqueta={que === 'evento' ? 'Cliente (opcional)' : 'Cliente'} ancho="completo">
            <select value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
              {que === 'evento' && <option value="">Sin cliente</option>}
              {activos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombreComercial}
                </option>
              ))}
            </select>
          </Campo>
        )}
        <Campo etiqueta={que === 'evento' ? 'Qué hay que hacer *' : 'Título'} ancho="completo">
          <input
            autoFocus
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder={que === 'evento' ? 'Grabar montaje de Navidad' : 'Novedades de Navidad'}
          />
        </Campo>
        {que === 'evento' && (
          <Campo etiqueta="Tipo de tarea">
            <select value={tipoEvento} onChange={(e) => setTipoEvento(e.target.value as TipoEvento)}>
              {TIPOS_EVENTO.map((t) => (
                <option key={t} value={t}>
                  {ETIQUETA_TIPO_EVENTO[t]}
                </option>
              ))}
            </select>
          </Campo>
        )}
        <Campo etiqueta="Fecha">
          <input type="date" value={dia} onChange={(e) => setDia(e.target.value)} required />
        </Campo>
        <Campo etiqueta="Hora (opcional)">
          <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
        </Campo>
        <button type="submit" hidden />
      </form>
      {activos.length === 0 && que !== 'evento' && (
        <p className="tenue">Primero crea un cliente en la pantalla Clientes.</p>
      )}
    </Modal>
  );
}
