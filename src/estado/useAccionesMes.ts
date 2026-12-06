import type { Cliente, Mes } from '../modelo/tipos';
import { nombreMes } from '../logica/fechas';
import { copiarMes, generarMes, inicioGenerar } from '../logica/piezas';
import { useAviso } from '../componentes/Avisos';
import { useConfirmar } from '../componentes/Modal';
import { useDatos } from './DatosProvider';

/**
 * Acciones sobre el mes de un cliente, con sus confirmaciones y avisos.
 * Las usan la lista de clientes y la pantalla del mes.
 */
export function useAccionesMes() {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const confirmar = useConfirmar();

  const piezasDe = (clienteId: string, mes: Mes) =>
    datos.piezas.filter((p) => p.clienteId === clienteId && p.mes === mes);

  /** Crea lo que falta según el plan (en el mes en curso, desde hoy). No borra nada. */
  function generar(cliente: Cliente, mes: Mes) {
    const plan = datos.planes.find((p) => p.id === cliente.planId);
    if (!plan) {
      aviso(`${cliente.nombreComercial} no tiene plan asignado. Edita el cliente para elegir uno.`, 'error');
      return;
    }
    const desde = inicioGenerar(mes);
    const { crear } = generarMes(cliente.id, plan, mes, datos.piezas, 'completar', cliente.responsable, desde);
    if (crear.length === 0) {
      aviso(desde ? `No falta nada del plan ${plan.nombre} de aquí a fin de mes.` : `El mes ya tiene todas las piezas del plan ${plan.nombre}.`);
      return;
    }
    acciones.guardarPiezas(crear);
    aviso(`${crear.length} piezas creadas para ${nombreMes(mes, false)}`, 'ok', () =>
      acciones.eliminarPiezas(crear.map((p) => p.id)),
    );
  }

  /** Borra el mes y lo vuelve a crear desde el plan (en el mes en curso, solo de hoy en adelante). */
  async function rehacer(cliente: Cliente, mes: Mes) {
    const plan = datos.planes.find((p) => p.id === cliente.planId);
    if (!plan) return generar(cliente, mes);
    const desde = inicioGenerar(mes);
    const { crear, eliminar } = generarMes(cliente.id, plan, mes, datos.piezas, 'reemplazar', cliente.responsable, desde);
    const borradas = piezasDe(cliente.id, mes).filter((p) => eliminar.includes(p.id));
    const ok = await confirmar({
      titulo: 'Rehacer el mes desde el plan',
      mensaje: desde
        ? `Se borrarán las ${borradas.length} piezas de hoy a fin de mes (con sus textos y guiones) y se crearán de nuevo vacías según el plan ${plan.nombre}. Lo de días anteriores se queda como está.`
        : `Se borrarán las ${borradas.length} piezas de ${nombreMes(mes)} (con sus textos y guiones) y se crearán de nuevo vacías según el plan ${plan.nombre}.`,
      aceptar: 'Borrar y rehacer',
      peligro: true,
    });
    if (!ok) return;
    acciones.eliminarPiezas(eliminar);
    acciones.guardarPiezas(crear);
    aviso('Mes rehecho', 'ok', () => {
      acciones.eliminarPiezas(crear.map((p) => p.id));
      acciones.guardarPiezas(borradas);
    });
  }

  async function copiar(cliente: Cliente, origen: Mes, destino: Mes, reemplazar: boolean) {
    const deOrigen = piezasDe(cliente.id, origen);
    const enDestino = piezasDe(cliente.id, destino);
    if (deOrigen.length === 0) {
      aviso(`${nombreMes(origen)} no tiene piezas que copiar.`, 'error');
      return false;
    }
    if (reemplazar && enDestino.length > 0) {
      const ok = await confirmar({
        titulo: 'Reemplazar el mes de destino',
        mensaje: `Se borrarán las ${enDestino.length} piezas que ya hay en ${nombreMes(destino)}.`,
        aceptar: 'Reemplazar',
        peligro: true,
      });
      if (!ok) return false;
      acciones.eliminarPiezas(enDestino.map((p) => p.id));
    }
    const nuevas = copiarMes(deOrigen, destino);
    acciones.guardarPiezas(nuevas);
    aviso(`${nuevas.length} piezas copiadas a ${nombreMes(destino)}`, 'ok', () => {
      acciones.eliminarPiezas(nuevas.map((p) => p.id));
      if (reemplazar) acciones.guardarPiezas(enDestino);
    });
    return true;
  }

  async function vaciar(cliente: Cliente, mes: Mes) {
    const actuales = piezasDe(cliente.id, mes);
    if (actuales.length === 0) return;
    const ok = await confirmar({
      titulo: 'Vaciar el mes',
      mensaje: `Se borrarán las ${actuales.length} piezas de ${cliente.nombreComercial} en ${nombreMes(mes)}.`,
      aceptar: 'Vaciar',
      peligro: true,
    });
    if (!ok) return;
    acciones.eliminarPiezas(actuales.map((p) => p.id));
    aviso('Mes vaciado', 'ok', () => acciones.guardarPiezas(actuales));
  }

  return { generar, rehacer, copiar, vaciar, piezasDe };
}
