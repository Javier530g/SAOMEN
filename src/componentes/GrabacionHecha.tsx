import { useMemo, useState } from 'react';
import type { Evento, Id, Pieza } from '../modelo/tipos';
import { useClientesPorId, useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { piezasADesgrabar, piezasDeGrabacion } from '../logica/agenda';
import { conEstado, tituloVisible } from '../logica/piezas';
import { fechaCorta, fechaLarga, nombreMesCapital } from '../logica/fechas';
import { ETIQUETA_TIPO } from '../modelo/catalogo';
import { Modal } from './Modal';
import { Icono, ICONO_TIPO } from './Icono';
import { useAviso } from './Avisos';

/**
 * Marcar una tarea como hecha o volver a dejarla pendiente.
 * - Una grabación con piezas por grabar no se marca aquí: se abre «¿Qué
 *   habéis grabado?» y solo queda hecha al confirmar. Cerrar esa ventana (X,
 *   tocar fuera, Escape o Cancelar) no cambia nada.
 * - Volver a pendiente lo deja como estaba: lo que se marcó grabado al
 *   terminarla (y sigue así) vuelve a «Por grabar».
 */
export function useMarcarTarea() {
  const { datos, acciones } = useDatos();
  const { revisarGrabacion } = useTrabajo();
  const aviso = useAviso();
  return (e: Evento) => {
    if (e.hecho) {
      const volver = piezasADesgrabar(e, datos.piezas);
      acciones.guardarEvento({ ...e, hecho: false, grabadas: [] });
      if (volver.length) {
        acciones.guardarPiezas(volver.map((p) => conEstado(p, 'pendiente')));
        const n = volver.length;
        aviso(`Grabación pendiente: ${n === 1 ? '1 pieza vuelve' : `${n} piezas vuelven`} a «Por grabar»`, 'ok', () => {
          acciones.guardarEvento(e);
          acciones.guardarPiezas(volver);
        });
      }
      return;
    }
    if (piezasDeGrabacion(e, datos.piezas, datos.eventos).piezas.length) return revisarGrabacion(e.id);
    acciones.guardarEvento({ ...e, hecho: true });
    aviso('Tarea hecha', 'ok', () => acciones.guardarEvento(e));
  };
}

/**
 * «¿Qué habéis grabado?»: al terminar una grabación, lo que faltaba por
 * grabar de ese cliente con casillas. Viene marcado lo de esa grabación;
 * se quita lo que no se haya grabado. Hasta confirmar no se guarda nada.
 */
export function GrabacionHecha() {
  const { datos } = useDatos();
  const { grabacionHecha } = useTrabajo();
  const e = grabacionHecha ? datos.eventos.find((x) => x.id === grabacionHecha) : undefined;
  if (!e) return null;
  // La clave reinicia las casillas con cada grabación.
  return <Ventana key={e.id} evento={e} />;
}

function Ventana({ evento: e }: { evento: Evento }) {
  const { datos, acciones } = useDatos();
  const { revisarGrabacion } = useTrabajo();
  const clientes = useClientesPorId();
  const aviso = useAviso();
  // La lista se fija al abrir: no cambia mientras se marcan las casillas.
  const [{ piezas, marcadas: propuesta }] = useState(() => piezasDeGrabacion(e, datos.piezas, datos.eventos));
  const [marcadas, setMarcadas] = useState<Set<Id>>(() => new Set(propuesta));
  const porMes = useMemo(() => {
    const grupos = new Map<string, Pieza[]>();
    for (const p of piezas) grupos.set(p.mes, [...(grupos.get(p.mes) ?? []), p]);
    return [...grupos].sort(([a], [b]) => a.localeCompare(b));
  }, [piezas]);

  const cerrar = () => revisarGrabacion(null);
  const n = marcadas.size;
  const todas = n === piezas.length;

  function alternar(id: Id) {
    const s = new Set(marcadas);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    setMarcadas(s);
  }

  /** La grabación queda hecha y lo marcado, grabado. */
  function confirmar() {
    // Con lo último guardado, por si alguien la ha cambiado mientras tanto.
    const actuales = new Map(datos.piezas.map((p) => [p.id, p]));
    const antes = piezas.filter((p) => marcadas.has(p.id)).map((p) => actuales.get(p.id) ?? p);
    acciones.guardarEvento({ ...e, hecho: true, grabadas: antes.map((p) => p.id) });
    if (antes.length) acciones.guardarPiezas(antes.map((p) => conEstado(p, 'grabado')));
    aviso(n ? `Grabación hecha · ${n} ${n === 1 ? 'grabada' : 'grabadas'}` : 'Grabación hecha', 'ok', () => {
      acciones.guardarEvento(e);
      if (antes.length) acciones.guardarPiezas(antes);
    });
    cerrar();
  }

  return (
    <Modal
      abierto
      titulo="¿Qué habéis grabado?"
      onCerrar={cerrar}
      ancho={520}
      pie={
        <>
          <button className="boton" onClick={cerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" onClick={confirmar}>
            <Icono nombre="check" tam={18} /> {n === 0 ? 'Marcar hecha' : `Marcar hecha y ${n} ${n === 1 ? 'grabada' : 'grabadas'}`}
          </button>
        </>
      }
    >
      <div className="grabacion-hecha">
        <p className="tenue">
          {[e.clienteId && clientes.get(e.clienteId)?.nombreComercial, `grabación del ${fechaLarga(e.fecha).toLowerCase()}`]
            .filter(Boolean)
            .join(' · ')
            .replace(/^./, (c) => c.toUpperCase())}
          . Marca lo que se ha grabado: al confirmar, la grabación queda hecha. Si cierras sin confirmar, no cambia nada.
        </p>
        <button className="boton boton-suave boton-pequeno" onClick={() => setMarcadas(new Set(todas ? [] : piezas.map((p) => p.id)))}>
          {todas ? 'Quitar todas' : 'Marcar todas'}
        </button>
        {porMes.map(([mes, lista]) => (
          <div key={mes} className="grabacion-hecha-mes">
            {porMes.length > 1 && <h3>{nombreMesCapital(mes, false)}</h3>}
            {lista.map((p) => (
              <label key={p.id} className={`grabacion-hecha-fila ${marcadas.has(p.id) ? 'marcada' : ''}`}>
                <input type="checkbox" checked={marcadas.has(p.id)} onChange={() => alternar(p.id)} />
                <Icono nombre={ICONO_TIPO[p.tipo]} tam={18} />
                <span className="grabacion-hecha-titulo" title={ETIQUETA_TIPO[p.tipo]}>
                  {tituloVisible(p)}
                </span>
                <span className="tenue">{p.fecha ? fechaCorta(p.fecha) : 'Sin día'}</span>
              </label>
            ))}
          </div>
        ))}
      </div>
    </Modal>
  );
}
