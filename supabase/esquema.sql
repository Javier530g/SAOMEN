-- Saó · Planificador de contenido — base de datos en Supabase
-- Pégalo entero en Supabase → SQL Editor → New query y pulsa Run.
-- Antes, cambia el email de la última línea por el tuyo (en minúsculas).

-- Lista de personas con acceso. Nadie puede leerla desde la app:
-- se edita solo desde el panel de Supabase (Table Editor → acceso).
create table if not exists public.acceso (
  email text primary key check (email = lower(email))
);
alter table public.acceso enable row level security;

-- Todos los datos de la app: un registro por plan, cliente, mes, pieza,
-- evento y ajustes. `datos` guarda el objeto completo en JSON.
create table if not exists public.documentos (
  espacio     text not null,
  coleccion   text not null,
  id          text not null,
  datos       jsonb not null,
  origen      text,                      -- pestaña que hizo el último cambio
  actualizado timestamptz not null default now(),
  primary key (espacio, coleccion, id)
);
alter table public.documentos enable row level security;
alter table public.documentos replica identity full;

-- ¿El usuario que ha entrado está en la lista de acceso?
create or replace function public.tiene_acceso()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.acceso
    where email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke execute on function public.tiene_acceso() from public, anon;
grant execute on function public.tiene_acceso() to authenticated;

-- Desde 2026 Supabase no publica las tablas nuevas en su API si no se dice
-- expresamente. Solo las personas que han entrado (y que la política de abajo
-- deja pasar) pueden leer y escribir; la tabla `acceso` no se publica.
grant select, insert, update, delete on public.documentos to authenticated;
revoke all on public.documentos from anon;
revoke all on public.acceso from anon, authenticated;

drop policy if exists "equipo" on public.documentos;
create policy "equipo" on public.documentos
  for all to authenticated
  using (public.tiene_acceso())
  with check (public.tiene_acceso());

-- Latido diario (tarea de GitHub «Mantener Supabase despierto»): una consulta
-- mínima para que el plan gratuito no pause el proyecto si pasa una semana sin
-- uso (vacaciones). No devuelve nada.
create or replace function public.latido()
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  perform 1 from public.documentos limit 1;
end;
$$;
revoke execute on function public.latido() from public;
grant execute on function public.latido() to anon, authenticated;

-- Cambios en tiempo real para que todos vean lo mismo al momento.
do $$
begin
  alter publication supabase_realtime add table public.documentos;
exception when duplicate_object then null;
end $$;

-- ↓↓↓ Cambia este email por el tuyo. Añade más líneas iguales para el equipo.
insert into public.acceso (email) values ('tu.email@gmail.com') on conflict do nothing;
