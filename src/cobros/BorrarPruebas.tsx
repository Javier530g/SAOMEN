import { useState } from 'react';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Icono } from '../componentes/Icono';
import { Modal } from '../componentes/Modal';
import { sinPagos, tienePagos } from '../logica/cobros';

/**
 * PROVISIONAL, para hacer pruebas: quitar todos los pagos o borrar todos los
 * cobros. Solo toca los cobros: clientes, planes, proyectos, packs, horas y
 * notas se quedan como están. Se puede deshacer.
 */
export function BorrarPruebas({ onCerrar }: { onCerrar: () => void }) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const [que, setQue] = useState<'pagos' | 'todo' | null>(null);
  const cobros = datos.cobros;
  const conPagos = cobros.filter(tienePagos);
  const nPagos = cobros.reduce((n, c) => n + c.plazos.reduce((m, p) => m + p.pagos.length, 0), 0);
  const conPrecioWeb = cobros.filter((c) => c.origen === 'proyecto' || c.origen === 'pack').length;
  // El contenido extra de Redes no se toca: el que estaba en un cobro vuelve a estar por cobrar.
  const idsCobros = new Set(cobros.map((c) => c.id));
  const extrasEnCobros = datos.extras.filter((x) => x.cobroId && idsCobros.has(x.cobroId)).length;
  // Lo pasado a la cuenta del IVA es de esos pagos: se va con ellos.
  const traspasos = datos.traspasosIva;

  function borrar() {
    const antes = cobros;
    if (!que) return;
    acciones.eliminarTraspasosIva(traspasos.map((t) => t.id));
    const volverTraspasos = () => acciones.guardarTraspasosIva(traspasos);
    if (que === 'pagos') {
      const tocados = cobros.filter((c) => tienePagos(c) || c.plazos.some((p) => p.facturado));
      acciones.guardarCobros(tocados.map(sinPagos));
      aviso(`Pagos quitados (${nPagos})`, 'ok', () => {
        acciones.guardarCobros(tocados);
        volverTraspasos();
      });
    } else {
      acciones.eliminarCobros(antes.map((c) => c.id));
      aviso(`Cobros borrados (${antes.length})`, 'ok', () => {
        acciones.guardarCobros(antes);
        volverTraspasos();
      });
    }
    onCerrar();
  }

  const n = (k: number, uno: string, varios: string) => (k === 1 ? `1 ${uno}` : `${k} ${varios}`);

  return (
    <Modal
      abierto
      titulo="Borrar para hacer pruebas"
      onCerrar={onCerrar}
      ancho={520}
      pie={
        <>
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-peligro" disabled={!que} onClick={borrar}>
            <Icono nombre="papelera" /> {que === 'todo' ? 'Borrar todos los cobros' : 'Quitar los pagos'}
          </button>
        </>
      }
    >
      <div className="borrar-pruebas">
        <p className="aviso-suave borrar-pruebas-aviso">
          <Icono nombre="alerta" tam={18} />
          <span>
            <b>Solo toca Cobros.</b> Los clientes, planes, proyectos, packs, horas, notas y el contenido extra se quedan como están. Se borra para todo el equipo, y justo después se puede
            deshacer.
          </span>
        </p>

        <div className="opciones-borrar" role="radiogroup" aria-label="Qué borrar">
          <button
            type="button"
            role="radio"
            aria-checked={que === 'pagos'}
            className={`opcion-borrar ${que === 'pagos' ? 'activo' : ''}`}
            disabled={nPagos === 0 && traspasos.length === 0}
            onClick={() => setQue('pagos')}
          >
            <span className="opcion-borrar-icono">
              <Icono nombre="euro" tam={20} />
            </span>
            <span className="opcion-borrar-textos">
              <b>Quitar todos los pagos</b>
              <span>Todo vuelve a estar por cobrar{traspasos.length > 0 && ', y se quita lo pasado a la cuenta del IVA'}. Se quedan las cuotas, los cobros y los precios de proyectos y packs.</span>
              <span className="opcion-borrar-cuenta">
                {nPagos ? `${n(nPagos, 'pago', 'pagos')} en ${n(conPagos.length, 'cobro', 'cobros')}` : 'No hay ningún pago apuntado'}
                {traspasos.length > 0 && ` · ${n(traspasos.length, 'traspaso al IVA', 'traspasos al IVA')}`}
              </span>
            </span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={que === 'todo'}
            className={`opcion-borrar ${que === 'todo' ? 'activo' : ''}`}
            disabled={cobros.length === 0}
            onClick={() => setQue('todo')}
          >
            <span className="opcion-borrar-icono">
              <Icono nombre="papelera" tam={20} />
            </span>
            <span className="opcion-borrar-textos">
              <b>Borrar todos los cobros</b>
              <span>
                Cobros vacío: cuotas, cobros sueltos{traspasos.length > 0 ? ', pagos y lo pasado a la cuenta del IVA' : ' y pagos'}.
                {conPrecioWeb > 0 && ' Los proyectos y packs web se quedan, pero sin precio.'} Las cuotas de los planes se vuelven a crear con «Revisar».
                {extrasEnCobros > 0 && ' El contenido extra de los clientes no se borra: vuelve a estar por cobrar.'}
              </span>
              <span className="opcion-borrar-cuenta">{cobros.length ? n(cobros.length, 'cobro', 'cobros') : 'No hay ningún cobro'}</span>
            </span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
