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

-- Para descargar solo lo que ha cambiado (en vez de todo cada vez):
-- 1. La hora de cada cambio la pone el servidor, no el reloj de cada móvil.
create or replace function public.marcar_actualizado()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.actualizado := clock_timestamp();
  return new;
end;
$$;
drop trigger if exists documentos_actualizado on public.documentos;
create trigger documentos_actualizado
  before insert or update on public.documentos
  for each row execute function public.marcar_actualizado();
create index if not exists documentos_cambios on public.documentos (espacio, actualizado);

-- 2. Lo que se borra se apunta (60 días) para que los demás dispositivos se enteren.
create table if not exists public.borrados (
  espacio   text not null,
  coleccion text not null,
  id        text not null,
  cuando    timestamptz not null default clock_timestamp(),
  primary key (espacio, coleccion, id)
);
create index if not exists borrados_cuando on public.borrados (espacio, cuando);
alter table public.borrados enable row level security;
revoke all on public.borrados from anon, authenticated;
grant select on public.borrados to authenticated;
drop policy if exists "equipo" on public.borrados;
create policy "equipo" on public.borrados
  for select to authenticated
  using (public.tiene_acceso());

create or replace function public.apuntar_borrado()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    insert into public.borrados (espacio, coleccion, id)
    values (old.espacio, old.coleccion, old.id)
    on conflict (espacio, coleccion, id) do update set cuando = clock_timestamp();
    return old;
  end if;
  -- Si vuelve a crearse (p. ej. al deshacer), deja de estar borrado.
  delete from public.borrados where espacio = new.espacio and coleccion = new.coleccion and id = new.id;
  return new;
end;
$$;
revoke execute on function public.apuntar_borrado() from public, anon, authenticated;
drop trigger if exists documentos_borrados on public.documentos;
create trigger documentos_borrados
  after insert or delete on public.documentos
  for each row execute function public.apuntar_borrado();

-- 3. Latido diario (tarea de GitHub «Mantener Supabase despierto»): una
-- consulta mínima para que el plan gratuito no pause el proyecto si pasa una
-- semana sin uso (vacaciones). También limpia lo borrado hace más de 60 días.
create or replace function public.latido()
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  perform 1 from public.documentos limit 1;
  delete from public.borrados where cuando < now() - interval '60 days';
end;
$$;
revoke execute on function public.latido() from public;
grant execute on function public.latido() to anon, authenticated;

-- 4. Para que dos personas no se pisen al cambiar lo mismo: la app envía solo
-- los campos que ha cambiado y esta función los junta con lo que ya hay.
-- Devuelve cómo queda cada registro. Funciona con los permisos de quien llama.
create or replace function public.guardar_cambios(filas jsonb)
returns table (coleccion text, id text, datos jsonb, actualizado timestamptz)
language plpgsql
security invoker
set search_path = public
as $$
#variable_conflict use_column
declare
  f jsonb;
begin
  for f in select value from jsonb_array_elements(filas) loop
    return query
      with guardado as (
        insert into public.documentos as d (espacio, coleccion, id, datos, origen)
        values (f->>'espacio', f->>'coleccion', f->>'id', f->'datos', f->>'origen')
        on conflict (espacio, coleccion, id) do update
          set datos = case when f ? 'cambios' then d.datos || (f->'cambios') else excluded.datos end,
              origen = excluded.origen
        returning d.coleccion, d.id, d.datos, d.actualizado
      )
      select g.coleccion, g.id, g.datos, g.actualizado from guardado g;
  end loop;
end;
$$;
revoke execute on function public.guardar_cambios(jsonb) from public, anon;
grant execute on function public.guardar_cambios(jsonb) to authenticated;

-- Cambios en tiempo real para que todos vean lo mismo al momento.
do $$
begin
  alter publication supabase_realtime add table public.documentos;
exception when duplicate_object then null;
end $$;

-- ↓↓↓ Cambia este email por el tuyo. Añade más líneas iguales para el equipo.
insert into public.acceso (email) values ('tu.email@gmail.com') on conflict do nothing;
