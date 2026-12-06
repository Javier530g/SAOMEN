import { useState } from 'react';
import { useIr } from '../estado/Navegacion';
import type { Cliente, FechaISO, Mes, Pieza } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { generarMes, inicioGenerar } from '../logica/piezas';
import { fechaLarga, hoyISO, mesActual, nombreMesCapital, sumarMeses } from '../logica/fechas';
import { nuevoId } from '../logica/util';
import { resumenPlan } from './comunes';
import { Modal } from './Modal';
import { Icono } from './Icono';
import { ElegirDia } from './AltaRapida';
import { useAviso } from './Avisos';

/**
 * Después de crear un cliente: generar su primer mes y programar la primera
 * grabación, cada paso a pantalla completa y con «Ahora no». Al terminar se
 * abre el mes del cliente.
 */
export function AltaCliente({ cliente, onTerminar }: { cliente: Cliente; onTerminar: () => void }) {
  const { datos, acciones } = useDatos();
  const ir = useIr();
  const aviso = useAviso();
  const plan = datos.planes.find((p) => p.id === cliente.planId);
  const [paso, setPaso] = useState<'mes' | 'grabacion'>(plan ? 'mes' : 'grabacion');
  const [creadas, setCreadas] = useState<{ mes: Mes; n: number } | null>(null);

  const hoy = hoyISO();
  const actual = mesActual();
  // En el mes en curso solo se crea lo que queda desde hoy.
  const piezasDe = (mes: Mes): Pieza[] =>
    plan ? generarMes(cliente.id, plan, mes, [], 'completar', cliente.responsable, inicioGenerar(mes, hoy)).crear : [];
  const opciones = [actual, sumarMeses(actual, 1)].map((mes) => ({ mes, piezas: piezasDe(mes) }));

  function terminar(grabacion: FechaISO | null) {
    if (grabacion) {
      acciones.guardarEvento({
        id: nuevoId(),
        clienteId: cliente.id,
        tipo: 'grabacion',
        titulo: 'Primera grabación',
        fecha: grabacion,
        hora: null,
        hecho: false,
        grabadas: [],
        responsable: cliente.responsable,
        notas: '',
      });
    }
    const partes = [creadas && `${creadas.n} piezas creadas`, grabacion && `grabación el ${fechaLarga(grabacion).toLowerCase()}`].filter(Boolean);
    aviso(`${cliente.nombreComercial} listo${partes.length ? `: ${partes.join(' y ')}` : ''}`, 'ok');
    ir(`/clientes/${cliente.id}`, creadas?.mes ?? actual);
    onTerminar();
  }

  if (paso === 'mes')
    return (
      <Modal
        abierto
        completa
        titulo={
          <>
            Primer mes <span className="tenue elegir-subtitulo">· {cliente.nombreComercial}</span>
          </>
        }
        onCerrar={onTerminar}
        pie={
          <button className="boton" onClick={() => setPaso('grabacion')}>
            Ahora no
          </button>
        }
      >
        <div className="elegir-lista">
          <p className="tenue">Se crean las piezas vacías del plan {plan?.nombre} ({plan && resumenPlan(plan)}).</p>
          {opciones.map(({ mes, piezas }) => (
            <button
              key={mes}
              className="elegir-cliente"
              disabled={piezas.length === 0}
              onClick={() => {
                acciones.guardarPiezas(piezas);
                setCreadas({ mes, n: piezas.length });
                setPaso('grabacion');
              }}
            >
              <Icono nombre="calendario" tam={22} />
              <span className="elegir-texto">
                <b>{nombreMesCapital(mes, false)}</b>
                <span className="tenue">
                  {piezas.length} piezas{mes === actual ? ', desde hoy hasta fin de mes' : ''}
                </span>
              </span>
              <Icono nombre="der" tam={18} />
            </button>
          ))}
        </div>
      </Modal>
    );

  return (
    <ElegirDia
      clienteId={cliente.id}
      mesInicial={creadas?.mes ?? actual}
      titulo="Primera grabación"
      onElegir={terminar}
      onAtras={plan && !creadas ? () => setPaso('mes') : undefined}
      // Cerrar no programa la grabación; si ya se creó el mes, se termina como con «Ahora no».
      onCerrar={creadas ? () => terminar(null) : onTerminar}
      pie={
        <button className="boton" onClick={() => terminar(null)}>
          Ahora no
        </button>
      }
    />
  );
}
