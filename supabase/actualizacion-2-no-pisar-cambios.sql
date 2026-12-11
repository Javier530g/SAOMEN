-- Saó · Actualización 2: que dos personas no se pisen al cambiar lo mismo.
-- Pégalo en Supabase → SQL Editor → New query y pulsa Run. Se puede ejecutar
-- más de una vez sin problema. No toca los datos ni la lista de acceso.
-- (Ya incluido en esquema.sql para proyectos nuevos.)
--
-- Antes, al cambiar algo (por ejemplo el estado de una pieza) la app subía la
-- pieza entera: si otra persona acababa de cambiar el copy y a este móvil aún
-- no le había llegado, se perdía su copy. Con esta función la app envía solo
-- los campos que ha cambiado y Supabase los junta con lo que ya hay.
--
-- Cada fila de `filas` lleva el registro entero en `datos` (por si aún no
-- existe) y, si ya existía, en `cambios` solo los campos cambiados. Devuelve
-- cómo queda cada registro, para que la app vea también lo de los demás.
-- Funciona con los permisos de quien llama: solo el equipo de la tabla
-- `acceso` puede guardar (la misma regla de siempre).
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

-- Que la app la vea ya, sin esperar a que Supabase recargue su lista de funciones.
notify pgrst, 'reload schema';
