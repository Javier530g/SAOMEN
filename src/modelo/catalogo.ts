import type { CampoOpcional, EstadoMes, EstadoPieza, Relevancia, TipoEvento, TipoPieza } from './tipos';

/** Textos, iconos y colores de tipos, estados y campos. Toda la interfaz los usa desde aquí. */

export const ETIQUETA_TIPO: Record<TipoPieza, string> = {
  reel: 'Reel',
  historia: 'Historia',
  carrusel: 'Carrusel',
  post: 'Publicación',
};

export const ETIQUETA_TIPO_PLURAL: Record<TipoPieza, string> = {
  reel: 'Reels',
  historia: 'Historias',
  carrusel: 'Carruseles',
  post: 'Publicaciones',
};

/** El mismo flujo con palabras adaptadas a cada tipo. */
export function etiquetaEstado(estado: EstadoPieza, tipo?: TipoPieza): string {
  if (estado === 'grabado' && (tipo === 'carrusel' || tipo === 'post')) return 'Material listo';
  if (estado === 'editado' && (tipo === 'carrusel' || tipo === 'post')) return 'Diseñado';
  return ETIQUETA_ESTADO[estado];
}

export const ETIQUETA_ESTADO: Record<EstadoPieza, string> = {
  pendiente: 'Pendiente',
  grabado: 'Grabado',
  editado: 'Editado',
  programado: 'Programado',
  subido: 'Subido',
};

/** Colores heredados del doc mensual: editado = cian, subido = rosa. */
export const COLOR_ESTADO: Record<EstadoPieza, string> = {
  pendiente: '#9ca3af',
  grabado: '#f5b700',
  editado: '#00c2d1',
  programado: '#7e57c2',
  subido: '#c2185b',
};

export const ETIQUETA_ESTADO_MES: Record<EstadoMes, string> = {
  borrador: 'Borrador',
  enviado: 'Enviado al cliente',
  aceptado: 'Aceptado',
};

export const ETIQUETA_TIPO_EVENTO: Record<TipoEvento, string> = {
  grabacion: 'Grabación',
  reunion: 'Reunión',
  entrega: 'Entrega',
  otro: 'Otro',
};

/** Niveles de las notas: cuanto más arriba, más se destaca. */
export const ETIQUETA_RELEVANCIA: Record<Relevancia, string> = {
  alta: 'Muy importante',
  media: 'Importante',
  baja: 'A tener en cuenta',
};

interface DefCampo {
  etiqueta: string;
  /** Etiqueta específica por tipo, si cambia. */
  porTipo?: Partial<Record<TipoPieza, string>>;
  ayuda?: string;
}

export const CAMPOS: Record<CampoOpcional, DefCampo> = {
  objetivo: { etiqueta: 'Objetivo', ayuda: 'Comunidad, venta, marca…' },
  contenido: { etiqueta: 'Contenido', ayuda: 'La idea en una o dos frases' },
  guion: { etiqueta: 'Guion', porTipo: { carrusel: 'Texto de las slides' } },
  copy: { etiqueta: 'Copy', porTipo: { carrusel: 'Pie de foto', post: 'Pie de foto' } },
  hora: { etiqueta: 'Hora de subida' },
  musica: { etiqueta: 'Música' },
  cantidad: { etiqueta: 'Nº de historias' },
  numSlides: { etiqueta: 'Nº de slides' },
  enlaceMaterial: {
    etiqueta: 'Enlace al material',
    porTipo: { post: 'Enlace a la imagen', historia: 'Enlace' },
  },
  notas: { etiqueta: 'Notas internas' },
};

export function etiquetaCampo(campo: CampoOpcional, tipo: TipoPieza): string {
  return CAMPOS[campo].porTipo?.[tipo] ?? CAMPOS[campo].etiqueta;
}

export const COLORES_CLIENTE = [
  '#9c4dcc', '#e53950', '#8d6e63', '#f4511e', '#f6bf26', '#33b679',
  '#039be5', '#3f51b5', '#d81b60', '#7cb342', '#616161', '#6e1414',
];

/** Plantilla que se inserta al empezar un guion vacío. */
export const PLANTILLA_GUION = `GANCHO (0-3 s)
Lo primero que se ve y se oye:

DESARROLLO
Plano 1:
Plano 2:
Plano 3:

CIERRE / LLAMADA A LA ACCIÓN
`;
