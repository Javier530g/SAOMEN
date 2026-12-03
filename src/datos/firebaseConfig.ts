import type { FirebaseOptions } from 'firebase/app';

/**
 * Proyecto de Firebase del equipo (consola: SAOMENN).
 * Estos datos no son secretos: solo identifican el proyecto. Quién puede leer
 * y escribir lo deciden firestore.rules y la lista config/acceso en Firestore.
 * Pon `null` para volver al modo local (solo este navegador).
 */
export const firebaseConfig: FirebaseOptions | null = {
  apiKey: 'AIzaSyDjBhMlBLy6ghPxm1yidNqqooUD287US4w',
  authDomain: 'saomennn.firebaseapp.com',
  projectId: 'saomennn',
  storageBucket: 'saomennn.firebasestorage.app',
  messagingSenderId: '131344110231',
  appId: '1:131344110231:web:73988f02cf082dc5f1cfd2',
};

/** Espacio de trabajo dentro de Firestore (espacios/sao/...). */
export const ESPACIO = 'sao';
