-- Corrección del error 23514 en citas_estado_cita_check.
-- Ejecutar TODO en Supabase > SQL Editor. El bloque es atómico y repetible.
-- Conserva los registros y los estados permitidos anteriormente.
-- Añade los cinco estados que usan el formulario, API y panel actuales.
do $estados$
declare
  regla record;
  columna smallint;
  permitidos text := $$estado_cita in ('Agendada','Asistió','No asistió','Cancelada','Completada')$$;
begin
  select attnum into columna from pg_catalog.pg_attribute
    where attrelid='public.citas'::regclass and attname='estado_cita' and not attisdropped;
  select oid,conkey,contype,pg_catalog.pg_get_expr(conbin,conrelid) as expresion,
    pg_catalog.obj_description(oid,'pg_constraint') as version
    into regla from pg_catalog.pg_constraint
    where conrelid='public.citas'::regclass and conname='citas_estado_cita_check';
  if found then
    if regla.contype<>'c' or regla.conkey is distinct from array[columna]::smallint[] then
      raise exception 'La restricción también afecta otras columnas; requiere revisión. No se modificaron registros.';
    end if;
    if regla.version='stack-estados-citas-v1' then return; end if;
    -- Conserva la expresión original para que los estados históricos sigan siendo válidos.
    permitidos := format('(%s) OR (%s)',regla.expresion,permitidos);
    alter table public.citas drop constraint citas_estado_cita_check;
  end if;
  execute format('alter table public.citas add constraint citas_estado_cita_check check (%s)',permitidos);
  comment on constraint citas_estado_cita_check on public.citas is 'stack-estados-citas-v1';
end;
$estados$;

select pg_catalog.pg_get_constraintdef(oid) as estados_permitidos
from pg_catalog.pg_constraint
where conrelid='public.citas'::regclass and conname='citas_estado_cita_check';
