import type { Evento, Pieza } from '../modelo/tipos';
import { useClientesPorId } from '../estado/DatosProvider';
import { generarIcs } from '../exportar/ics';
import { generarCsv } from '../exportar/csv';
import { descargar, nombreArchivo } from '../exportar/descargar';
import { Icono } from './Icono';
import { Menu, type OpcionMenu } from './Menu';
import { useAviso } from './Avisos';

/** Exporta lo que se está viendo (respeta filtros) a .ics o CSV, y el PDF del mes para el cliente. */
export function MenuExportar({
  piezas,
  eventos,
  nombre,
  alPdf,
}: {
  piezas: Pieza[];
  eventos: Evento[];
  nombre: string;
  /** Genera el PDF para el cliente; se descarga al momento. */
  alPdf?: () => Promise<Blob>;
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
  if (alPdf) {
    opciones.unshift({
      texto: 'PDF para el cliente',
      icono: 'archivo',
      alPulsar: async () => {
        aviso('Preparando el PDF…');
        try {
          descargar(await alPdf(), `${archivo}.pdf`, 'application/pdf');
        } catch (e) {
          console.error(e);
          aviso('No se ha podido crear el PDF.', 'error');
        }
      },
    });
  }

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
