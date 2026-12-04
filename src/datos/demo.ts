import type { Cliente, DatosApp, EstadoPieza, Evento, Mes } from '../modelo/tipos';
import { generarMes } from '../logica/piezas';
import { hoyISO, mesActual, sumarDias } from '../logica/fechas';
import { datosIniciales } from './semilla';

/** Datos ficticios para probar la app. Ningún cliente real. */
export function datosDemo(mes: Mes = mesActual()): DatosApp {
  const d = datosIniciales();
  d.ajustes.equipo = [
    { id: 'demo-ana', nombre: 'Ana' },
    { id: 'demo-bea', nombre: 'Bea' },
    { id: 'demo-carla', nombre: 'Carla' },
  ];
  const clientes: Cliente[] = [
    { id: 'demo-aurora', nombreComercial: 'Cafetería Aurora', sector: 'Hostelería', color: '#9c4dcc', planId: 'plan-crecimiento', responsable: 'demo-ana', enlaceDocMensual: '', activo: true, notas: 'Tono cercano, mucho producto de temporada.', creadoEn: new Date().toISOString() },
    { id: 'demo-lirio', nombreComercial: 'Floristería Lirio', sector: 'Floristería', color: '#e53950', planId: 'plan-presencia', responsable: 'demo-bea', enlaceDocMensual: '', activo: true, notas: '', creadoEn: new Date().toISOString() },
    { id: 'demo-brillo', nombreComercial: 'Joyería Brillo', sector: 'Joyería', color: '#8d6e63', planId: 'plan-referente', responsable: 'demo-carla', enlaceDocMensual: '', activo: true, notas: 'Fotos siempre con fondo neutro.', creadoEn: new Date().toISOString() },
  ];
  d.clientes = clientes;

  const titulos: Record<string, string[]> = {
    reel: ['Así preparamos el café de especialidad', 'Un día en el obrador', 'Tres combinaciones para regalar', 'Detrás del escaparate', 'Lo más pedido del mes', 'Te ayudo a elegir', 'Resumen del mes'],
    historia: ['Encuesta: ¿dulce o salado?', 'Novedades de la semana', 'Horario especial', 'Pieza del día', 'Pregunta a la dueña', 'Lo que más se lleva', 'Cuenta atrás', 'Gracias por venir'],
  };
  const objetivos = ['Comunidad', 'Venta', 'Marca', 'Confianza'];
  const hoy = hoyISO();

  for (const c of clientes) {
    const plan = d.planes.find((p) => p.id === c.planId)!;
    const { crear } = generarMes(c.id, plan, mes, [], 'completar', c.responsable);
    crear.forEach((p, i) => {
      const lista = titulos[p.tipo] ?? titulos.reel;
      p.titulo = i % 5 === 4 ? '' : lista[i % lista.length];
      p.objetivo = objetivos[i % objetivos.length];
      p.contenido = p.titulo ? `Idea: ${p.titulo.toLowerCase()} contado en primera persona.` : '';
      if (p.tipo === 'reel' && i % 3 === 0) p.guion = 'GANCHO (0-3 s)\n¿Sabías que…?\n\nDESARROLLO\nPlano 1: detalle del producto\nPlano 2: manos trabajando\n\nCIERRE\nTe esperamos en tienda.';
      if (i % 2 === 0) p.copy = `${p.titulo || 'Nueva publicación'} ✨ Te lo contamos todo en tienda.`;
      let estado: EstadoPieza = 'pendiente';
      if (p.fecha && p.fecha < hoy) estado = i % 6 === 0 ? 'editado' : 'subido';
      else if (p.fecha && p.fecha <= sumarDias(hoy, 5)) estado = i % 2 ? 'grabado' : 'editado';
      p.estado = estado;
      p.subidoEn = estado === 'subido' ? p.fecha : null;
      p.necesitaInfo = i % 7 === 2;
      p.preparacionPrevia = i % 9 === 4;
    });
    d.piezas.push(...crear);
  }

  const eventos: Evento[] = [
    { id: 'demo-e1', clienteId: 'demo-brillo', tipo: 'grabacion', titulo: 'Grabar montaje del escaparate', fecha: `${mes}-06`, hora: '10:00', hecho: false, responsable: 'demo-carla', notas: 'Llevar trípode y luz.' },
    { id: 'demo-e2', clienteId: 'demo-aurora', tipo: 'reunion', titulo: 'Revisar planificación', fecha: `${mes}-04`, hora: '13:00', hecho: false, responsable: null, notas: '' },
  ];
  d.eventos = eventos;
  d.meses = [{ id: `demo-aurora_${mes}`, clienteId: 'demo-aurora', mes, estado: 'aceptado', notas: '' }];
  return d;
}
