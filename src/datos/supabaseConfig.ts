/**
 * Proyecto de Supabase del equipo.
 * Estos datos no son secretos: la clave «anon» (publishable) solo identifica
 * el proyecto. Quién puede leer y escribir lo decide la política de seguridad
 * de supabase/esquema.sql y la lista de la tabla `acceso`.
 * Pon `null` para volver al modo local (solo este navegador).
 */
export const supabaseConfig: { url: string; clave: string } | null = {
  url: 'https://cnltfzbzrlsuhfjaesjc.supabase.co',
  clave: 'sb_publishable_GKGhHv0ElOgotVW6nNZi8A_DoJ95t6Y',
};

/** Espacio de trabajo dentro de la tabla `documentos`. */
export const ESPACIO = 'sao';
