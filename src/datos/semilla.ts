import type { Ajustes, CampoOpcional, DatosApp, Plan, TipoPieza } from '../modelo/tipos';

/**
 * Planes de ejemplo del estudio. Son editables desde la pantalla Planes.
 * Cada publicación se genera como reel; en la ficha se puede cambiar a
 * carrusel o publicación.
 */
export const PLANES_INICIALES: Plan[] = [
  {
    id: 'plan-presencia',
    nombre: 'Presencia',
    descripcion: '1 publicación y 2 historias a la semana',
    periodo: 'semana',
    incluye: { publicaciones: 1, historias: 2 },
    precio: null,
  },
  {
    id: 'plan-crecimiento',
    nombre: 'Crecimiento',
    descripcion: '2 publicaciones y 2 historias a la semana',
    periodo: 'semana',
    incluye: { publicaciones: 2, historias: 2 },
    precio: null,
  },
  {
    id: 'plan-referente',
    nombre: 'Referente',
    descripcion: '3 publicaciones y 2 historias a la semana',
    periodo: 'semana',
    incluye: { publicaciones: 3, historias: 2 },
    precio: null,
  },
];

const COMUNES: CampoOpcional[] = ['objetivo', 'contenido', 'copy', 'hora', 'notas'];

export const CAMPOS_POR_DEFECTO: Record<TipoPieza, CampoOpcional[]> = {
  reel: [...COMUNES, 'guion', 'musica', 'enlaceMaterial'],
  historia: [...COMUNES, 'guion', 'cantidad', 'enlaceMaterial'],
  carrusel: [...COMUNES, 'guion', 'numSlides', 'enlaceMaterial'],
  post: [...COMUNES, 'enlaceMaterial'],
};

export const AJUSTES_INICIALES: Ajustes = {
  camposActivos: CAMPOS_POR_DEFECTO,
  objetivos: ['Comunidad', 'Venta', 'Marca', 'Confianza', 'Educación', 'Entretenimiento'],
  mostrarFechasSenaladas: true,
  fechasPropias: [],
  equipo: [],
  tarifasWeb: { hora: null, proyecto: { web: null, ecommerce: null, landing: null, otro: null } },
  iva: { porDefecto: 21, criterioCaja: false },
  preciosExtra: { reel: null, carrusel: null, post: null, historia: null, otro: null },
};

export function datosIniciales(): DatosApp {
  return {
    planes: structuredClone(PLANES_INICIALES),
    clientes: [],
    meses: [],
    piezas: [],
    eventos: [],
    notas: [],
    clientesWeb: [],
    proyectos: [],
    fechasWeb: [],
    packs: [],
    tiempos: [],
    cobros: [],
    extras: [],
    traspasosIva: [],
    condicionesCobro: [],
    ajustes: structuredClone(AJUSTES_INICIALES),
  };
}
