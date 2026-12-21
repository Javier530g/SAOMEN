import type { EstadoPieza, TipoEvento, TipoPieza } from '../modelo/tipos';

/** Iconos SVG propios (trazo de 24 px) para no depender de librerías. */
const TRAZOS = {
  reel: 'M4 5h16v14H4zM4 9h16M8 5l2 4M13 5l2 4M10 12.5v4l3.5-2z',
  historia: 'M12 3a9 9 0 1 0 9 9M12 3a9 9 0 0 1 6.4 2.6M21 12a9 9 0 0 0-.7-3.4M12 8v4l2.5 2',
  carrusel: 'M7 6h10v12H7zM3 8v8M21 8v8',
  post: 'M4 4h16v16H4zM4 15l4.5-4.5 4 4 2.5-2.5L20 17M15 8.5h.01',
  calendario: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  entrega: 'M4 7.5l8-4 8 4v9l-8 4-8-4zM4 7.5l8 4 8-4M12 11.5v9M8 5.5l8 4',
  otro: 'M6 12h.01M12 12h.01M18 12h.01',
  reunion: 'M7 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3 15.5c.5-2.4 2-3.5 4-3.5s3.5 1.1 4 3.5M13 15.5c.5-2.4 2-3.5 4-3.5s3.5 1.1 4 3.5M2 18.5h20',
  volver: 'M19 12H5M11 6l-6 6 6 6',
  programado: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4',
  mover: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15h6M13 13l2 2-2 2',
  clientes: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6 6 0 0 1 3.5 6',
  planes: 'M5 4h14v16H5zM9 9h6M9 13h6M9 17h3',
  ajustes:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  mas: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7',
  camara: 'M3 8h3l2-3h8l2 3h3v11H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  tijera: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12',
  subir: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4',
  circulo: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z',
  alerta: 'M12 3l9.5 17h-19zM12 10v4M12 17h.01',
  enlace: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  cerrar: 'M6 6l12 12M18 6L6 18',
  izq: 'M15 5l-7 7 7 7',
  der: 'M9 5l7 7-7 7',
  buscar: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  filtro: 'M3 5h18l-7 8.5V19l-4 2v-7.5z',
  papelera: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  copiar: 'M9 9h11v11H9zM5 15H4V4h11v1',
  descargar: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  imprimir: 'M7 9V3h10v6M7 17H4v-8h16v8h-3M7 14h10v7H7z',
  guion: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 15.5h7M9 19h4',
  editar: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  mas_vert: 'M12 6h.01M12 12h.01M12 18h.01',
  lista: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  cuadricula: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  externo: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  hoy: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M12 13v4',
  archivo: 'M3 5h18v4H3zM5 9v11h14V9M10 13h4',
  pantalla: 'M4 4h6M4 4v6M20 4h-6M20 4v6M4 20h6M4 20v-6M20 20h-6M20 20v-6',
  notas: 'M4 5h16v11H10l-6 4zM8 9h8M8 12.5h5',
  chincheta: 'M9 3.5h6M10 3.5l-.6 6.2L6.5 13h11l-2.9-3.3L14 3.5M12 13v7.5',
  lapiz: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  enviar: 'M4 12l16-8-6 16-3-6.5zM11 13.5L20 4',
  sincronizar: 'M20 11a8 8 0 0 0-14.3-4.9L4 8M4 3v5h5M4 13a8 8 0 0 0 14.3 4.9L20 16M20 21v-5h-5',
  // Parte web
  reloj: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2',
  cronometro: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9.5V13l2.5 1.5M9.5 2.5h5M12 2.5V5M18.4 6.6l1.4-1.4',
  play: 'M8 5.5v13l10.5-6.5z',
  parar: 'M7 7h10v10H7z',
  pausa: 'M9 6v12M15 6v12',
  rayo: 'M13 3L5 13.5h6L10 21l8-10.5h-6z',
  navegador: 'M3 5h18v14H3zM3 9h18M6 7h.01M8.5 7h.01M11 7h.01',
  tienda: 'M5 8h14l-1.2 12H6.2zM9 10V7a3 3 0 0 1 6 0v3',
  landing: 'M5 3h14v18H5zM8 7h8M8 10.5h5M8 15h8v3H8z',
  ojo: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  bateria: 'M3 7.5h15.5v9H3zM21 10.5v3M6 10.5v3M9.5 10.5v3',
  euro: 'M18 6.6A7 7 0 1 0 18 17.4M4 10h9M4 14h9',
  cartera: 'M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H3zM3 7V5.5A1.5 1.5 0 0 1 4.5 4H17v3M16.5 13.5h.01',
  factura: 'M6 3h9l4 4v14H6zM15 3v4h4M9 11h7M9 15h7M9 18h4',
  estrella: 'M11 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7zM18.5 14.5c.3 2 1 2.7 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.3 2.7-1 3-3z',
} as const;

export type NombreIcono = keyof typeof TRAZOS;

export function Icono({ nombre, tam = 20, className }: { nombre: NombreIcono; tam?: number; className?: string }) {
  return (
    <svg
      width={tam}
      height={tam}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}

export const ICONO_TIPO: Record<TipoPieza, NombreIcono> = {
  reel: 'reel',
  historia: 'historia',
  carrusel: 'carrusel',
  post: 'post',
};

export const ICONO_EVENTO: Record<TipoEvento, NombreIcono> = {
  grabacion: 'camara',
  reunion: 'reunion',
  entrega: 'entrega',
  otro: 'otro',
};

export const ICONO_ESTADO: Record<EstadoPieza, NombreIcono> = {
  pendiente: 'circulo',
  grabado: 'camara',
  editado: 'tijera',
  programado: 'programado',
  subido: 'check',
};
