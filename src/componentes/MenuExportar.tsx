import type { Evento, Pieza } from '../modelo/tipos';
import { useClientesPorId } from '../estado/DatosProvider';
import { generarIcs } from '../exportar/ics';
import { generarCsv } from '../exportar/csv';
import { descargar, nombreArchivo } from '../exportar/descargar';
import { Icono } from './Icono';
import { Menu, type OpcionMenu } from './Menu';
import { useAviso } from './Avisos';

/** Exporta lo que se está viendo (respeta filtros) a .ics, CSV o impresión. */
export function MenuExportar({
  piezas,
  eventos,
  nombre,
  alImprimir,
}: {
  piezas: Pieza[];
  eventos: Evento[];
  nombre: string;
  alImprimir?: () => void;
}) {
  const clientes = useClientesPorId();
  const aviso = useAviso();
  const archivo = nombreArchivo(nombre);

  const opciones: OpcionMenu[] = [
    {
      texto: 'Google Calendar (.ics)',
      icono: 'calendario',
      alPulsar: () => {
        const conFecha = piezas.filter((p) => p.fecha).length;
        if (conFecha + eventos.length === 0) return aviso('No hay nada con fecha para exportar.', 'error');
        descargar(generarIcs(piezas, eventos, clientes, `Saó · ${nombre}`), `${archivo}.ics`, 'text/calendar;charset=utf-8');
        aviso(`${conFecha + eventos.length} eventos exportados`);
      },
    },
    {
      texto: 'Excel / Sheets (.csv)',
      icono: 'lista',
      alPulsar: () => {
        if (piezas.length === 0) return aviso('No hay piezas para exportar.', 'error');
        descargar(generarCsv(piezas, clientes), `${archivo}.csv`, 'text/csv;charset=utf-8');
      },
    },
  ];
  if (alImprimir) opciones.push({ texto: 'Imprimir / PDF para el cliente', icono: 'imprimir', alPulsar: alImprimir });

  return (
    <Menu
      etiqueta="Exportar"
      boton={
        <>
          <Icono nombre="descargar" tam={18} />
          <span className="texto-boton">Exportar</span>
        </>
      }
      opciones={opciones}
    />
  );
}
