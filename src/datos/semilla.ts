import type { Ajustes, CampoOpcional, DatosApp, Plan, TipoPieza } from '../modelo/tipos';

/**
 * Planes de ejemplo del estudio. Son editables desde la pantalla Planes.
 * "Contenido" se genera como reel; en la ficha se puede cambiar a
 * carrusel o publicación.
 */
export const PLANES_INICIALES: Plan[] = [
  {
    id: 'plan-presencia',
    nombre: 'Presencia',
    descripcion: '1 contenido y 2 historias a la semana',
    periodo: 'semana',
    incluye: { reel: 1, historia: 2, carrusel: 0, post: 0 },
  },
  {
    id: 'plan-crecimiento',
    nombre: 'Crecimiento',
    descripcion: '2 contenidos y 2 historias a la semana',
    periodo: 'semana',
    incluye: { reel: 2, historia: 2, carrusel: 0, post: 0 },
  },
  {
    id: 'plan-referente',
    nombre: 'Referente',
    descripcion: '3 contenidos y 2 historias a la semana',
    periodo: 'semana',
    incluye: { reel: 3, historia: 2, carrusel: 0, post: 0 },
  },
];

const COMUNES: CampoOpcional[] = ['objetivo', 'contenido', 'copy', 'hora', 'avisos', 'notas'];

export const CAMPOS_POR_DEFECTO: Record<TipoPieza, CampoOpcional[]> = {
  reel: [...COMUNES, 'guion', 'musica', 'enlaceMaterial', 'subidoEn'],
  historia: [...COMUNES, 'guion', 'cantidad', 'enlaceMaterial', 'subidoEn'],
  carrusel: [...COMUNES, 'guion', 'numSlides', 'enlaceMaterial', 'subidoEn'],
  post: [...COMUNES, 'enlaceMaterial', 'subidoEn'],
};

export const AJUSTES_INICIALES: Ajustes = {
  camposActivos: CAMPOS_POR_DEFECTO,
  objetivos: ['Comunidad', 'Venta', 'Marca', 'Confianza', 'Educación', 'Entretenimiento'],
  mostrarFechasSenaladas: true,
  fechasPropias: [],
  equipo: [],
};

export function datosIniciales(): DatosApp {
  return {
    planes: structuredClone(PLANES_INICIALES),
    clientes: [],
    meses: [],
    piezas: [],
    eventos: [],
    ajustes: structuredClone(AJUSTES_INICIALES),
  };
}
