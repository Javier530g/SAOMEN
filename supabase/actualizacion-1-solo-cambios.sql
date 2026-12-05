-- Saó · Actualización 1: la app descarga solo lo que ha cambiado.
-- Pégalo en Supabase → SQL Editor → New query y pulsa Run. Se puede ejecutar
-- más de una vez sin problema. No toca los datos ni la lista de acceso.
-- (Ya incluido en esquema.sql para proyectos nuevos.)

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

-- 3. El latido diario también limpia lo borrado hace más de 60 días.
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
