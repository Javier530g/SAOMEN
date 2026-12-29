import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { clienteSupabase } from '../estado/Acceso';

let dePrueba: SupabaseClient | null = null;

/**
 * El Supabase con el que se activan las notificaciones: el de la app. Solo al
 * probarla en este ordenador (npm run dev, en modo local) se puede usar una
 * función de prueba poniendo `window.__supabaseDePrueba = { url, clave }`; en
 * la app publicada esto no existe.
 */
export function supabaseNotificaciones(): SupabaseClient | null {
  const sb = clienteSupabase();
  if (sb || !import.meta.env.DEV) return sb;
  const prueba = (window as unknown as { __supabaseDePrueba?: { url: string; clave: string } }).__supabaseDePrueba;
  if (!prueba) return null;
  dePrueba ??= createClient(prueba.url, prueba.clave, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return dePrueba;
}
