import type { FirebaseOptions } from 'firebase/app';

/**
 * Configuración del proyecto de Firebase.
 *
 * Mientras sea `null`, la app funciona en modo local (datos solo en este
 * navegador). Para compartir datos entre varias personas, pega aquí el
 * objeto `firebaseConfig` que da la consola de Firebase (ver README).
 *
 * Estos valores no son secretos: identifican el proyecto, pero quién puede
 * leer y escribir lo deciden las reglas de seguridad (firestore.rules) y la
 * lista de emails con acceso.
 */
export const firebaseConfig: FirebaseOptions | null = null;

/** Nombre del espacio de trabajo dentro de Firestore (espacios/{ESPACIO}/…). */
export const ESPACIO = 'sao';
