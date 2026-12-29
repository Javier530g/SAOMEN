-- =====================================================================
-- Saó · Actualización 3: avisos del calendario (notificaciones)
--
-- Ejecutar UNA vez en Supabase → SQL Editor → New query → pegar → Run.
-- Se puede volver a ejecutar sin estropear nada.
--
-- Qué hace:
-- 1. Crea tres tablas para los avisos: los dispositivos que los tienen
--    activados, los avisos ya enviados (para no repetirlos) y las claves con
--    las que se firman. Nadie puede leerlas desde la app: solo la función
--    `avisos` de Supabase.
-- 2. Crea una contraseña al azar, guardada en Vault (la caja fuerte de
--    Supabase): no está escrita en ningún sitio.
-- 3. Cada 5 minutos, le pide a la función `avisos` que envíe lo que toque.
--
-- No toca nada de lo que ya hay (clientes, calendario, cobros…).
-- =====================================================================

-- 1. Las tablas -------------------------------------------------------

-- Cada dispositivo (móvil, ordenador…) con los avisos activados y lo que
-- quiere recibir.
create table if not exists public.avisos_suscripciones (
  id           uuid primary key default gen_random_uuid(),
  usuario      uuid not null references auth.users (id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  ajustes      jsonb not null default '{}'::jsonb,
  dispositivo  text not null default '',
  creado       timestamptz not null default now(),
  actualizado  timestamptz not null default now()
);

-- Lo ya enviado a cada dispositivo (se limpia solo a los 7 días).
create table if not exists public.avisos_enviados (
  suscripcion  uuid not null references public.avisos_suscripciones (id) on delete cascade,
  clave        text not null,
  enviado      timestamptz not null default now(),
  primary key (suscripcion, clave)
);

-- Las claves con las que se firman los avisos (las crea la función la
-- primera vez que hacen falta).
create table if not exists public.avisos_claves (
  id       int primary key check (id = 1),
  publica  text not null,
  privada  jsonb not null,
  creado   timestamptz not null default now()
);

-- Cerradas: sin políticas, desde la app no se pueden leer ni escribir.
alter table public.avisos_suscripciones enable row level security;
alter table public.avisos_enviados enable row level security;
alter table public.avisos_claves enable row level security;
revoke all on public.avisos_suscripciones from anon, authenticated;
revoke all on public.avisos_enviados from anon, authenticated;
revoke all on public.avisos_claves from anon, authenticated;

-- 2. La contraseña de la tarea programada ------------------------------

create extension if not exists supabase_vault;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'avisos_secreto') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'avisos_secreto',
      'Saó: contraseña con la que la tarea programada llama a la función de avisos'
    );
  end if;
end $$;

-- La función `avisos` la usa para comprobar que quien la llama es la tarea.
create or replace function public.avisos_secreto_valido(intento text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'avisos_secreto' and decrypted_secret = intento
  );
$$;
revoke execute on function public.avisos_secreto_valido(text) from public, anon, authenticated;

-- 3. Cada 5 minutos ----------------------------------------------------

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- Si ya existía (al volver a ejecutar esto), se cambia por la de ahora.
select cron.unschedule(jobid) from cron.job where jobname = 'saomen-avisos';

select cron.schedule(
  'saomen-avisos',
  '*/5 * * * *',
  $tarea$
  select net.http_post(
    url := 'https://cnltfzbzrlsuhfjaesjc.supabase.co/functions/v1/avisos',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-avisos-secreto', (select decrypted_secret from vault.decrypted_secrets where name = 'avisos_secreto')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $tarea$
);

-- Para comprobar que ha ido bien (opcional):
--   select jobname, schedule, active from cron.job where jobname = 'saomen-avisos';
-- Y, pasados unos minutos, las últimas llamadas:
--   select status_code, content, created from net._http_response order by created desc limit 5;
