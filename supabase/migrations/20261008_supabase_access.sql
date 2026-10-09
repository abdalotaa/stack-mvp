-- PREPARED ONLY. Not applied to Supabase by the application.
-- Apply AFTER 20261006_mvp_stack.sql and verifying actual schema/defaults.
-- Replaces existing policies on STACK tables; review them before running.
-- Seed private.stack_admin_users with exactly STACK_ADMIN_USER_IDS before enabling.
begin;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
create table if not exists private.stack_admin_users (user_id uuid primary key);
revoke all on private.stack_admin_users from public, anon, authenticated;
grant all on private.stack_admin_users to service_role;
grant usage on schema private to service_role;

create or replace function private.stack_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from private.stack_admin_users where user_id = auth.uid());
$$;
revoke all on function private.stack_is_admin() from public, anon, authenticated;
grant execute on function private.stack_is_admin() to authenticated;

-- Browser submissions cannot bypass the configured legal-consent requirement.
create or replace function private.stack_consent_allowed(version text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.configuracion_stack
    where clave = 'principal' and valor->>'legal_aprobado' = 'true'
    and version = valor->>'version_privacidad' and version <> 'pendiente');
$$;
grant usage on schema private to anon;
revoke all on function private.stack_consent_allowed(text) from public, anon, authenticated;
grant execute on function private.stack_consent_allowed(text) to anon;

-- Existing permissive policies combine with OR, so leaving them would defeat
-- these restrictions. All STACK policies are replaced transactionally.
do $$
declare p record;
begin
  for p in select schemaname, tablename, policyname from pg_policies
    where schemaname = 'public' and tablename in
    ('inventario','precios_referencia','cotizaciones_leads','citas','eventos_analitica','configuracion_stack')
  loop execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename); end loop;
end $$;
alter table public.inventario enable row level security;
revoke all on public.inventario from public, anon, authenticated;
do $$
declare c record;
begin
  for c in select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'inventario'
  loop execute format('revoke select (%I), insert (%I), update (%I), references (%I) on public.inventario from public, anon, authenticated',
    c.column_name, c.column_name, c.column_name, c.column_name); end loop;
end $$;
grant select, insert, update, delete on public.inventario to authenticated, service_role;
create policy stack_admin_all on public.inventario to authenticated
  using (private.stack_is_admin()) with check (private.stack_is_admin());
alter table public.precios_referencia enable row level security;
revoke all on public.precios_referencia from public, anon, authenticated;
do $$
declare c record;
begin
  for c in select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'precios_referencia'
  loop execute format('revoke select (%I), insert (%I), update (%I), references (%I) on public.precios_referencia from public, anon, authenticated',
    c.column_name, c.column_name, c.column_name, c.column_name); end loop;
end $$;
grant select, insert, update, delete on public.precios_referencia to authenticated, service_role;
create policy stack_admin_all on public.precios_referencia to authenticated
  using (private.stack_is_admin()) with check (private.stack_is_admin());
alter table public.cotizaciones_leads enable row level security;
revoke all on public.cotizaciones_leads from public, anon, authenticated;
do $$
declare c record;
begin
  for c in select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'cotizaciones_leads'
  loop execute format('revoke select (%I), insert (%I), update (%I), references (%I) on public.cotizaciones_leads from public, anon, authenticated',
    c.column_name, c.column_name, c.column_name, c.column_name); end loop;
end $$;
grant select, insert, update, delete on public.cotizaciones_leads to authenticated, service_role;
create policy stack_admin_all on public.cotizaciones_leads to authenticated
  using (private.stack_is_admin()) with check (private.stack_is_admin());
alter table public.citas enable row level security;
revoke all on public.citas from public, anon, authenticated;
do $$
declare c record;
begin
  for c in select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'citas'
  loop execute format('revoke select (%I), insert (%I), update (%I), references (%I) on public.citas from public, anon, authenticated',
    c.column_name, c.column_name, c.column_name, c.column_name); end loop;
end $$;
grant select, insert, update, delete on public.citas to authenticated, service_role;
create policy stack_admin_all on public.citas to authenticated
  using (private.stack_is_admin()) with check (private.stack_is_admin());
alter table public.eventos_analitica enable row level security;
revoke all on public.eventos_analitica from public, anon, authenticated;
do $$
declare c record;
begin
  for c in select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'eventos_analitica'
  loop execute format('revoke select (%I), insert (%I), update (%I), references (%I) on public.eventos_analitica from public, anon, authenticated',
    c.column_name, c.column_name, c.column_name, c.column_name); end loop;
end $$;
grant select, insert, update, delete on public.eventos_analitica to authenticated, service_role;
create policy stack_admin_all on public.eventos_analitica to authenticated
  using (private.stack_is_admin()) with check (private.stack_is_admin());
alter table public.configuracion_stack enable row level security;
revoke all on public.configuracion_stack from public, anon, authenticated;
do $$
declare c record;
begin
  for c in select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'configuracion_stack'
  loop execute format('revoke select (%I), insert (%I), update (%I), references (%I) on public.configuracion_stack from public, anon, authenticated',
    c.column_name, c.column_name, c.column_name, c.column_name); end loop;
end $$;
grant select, insert, update, delete on public.configuracion_stack to authenticated, service_role;
create policy stack_admin_all on public.configuracion_stack to authenticated
  using (private.stack_is_admin()) with check (private.stack_is_admin());
-- created_at is permitted for sorting; our public API does not return it.
grant select (id, sku, marca, familia, subfamilia, modelo, clasificacion, descripcion_estetica, especificaciones, bateria_porcentaje, bateria_ciclos, accesorios_incluidos, imagenes, estado, precio_publicacion, garantia, destacado, etiqueta_comercial, mostrar_vendido, dias_en_inventario, created_at) on public.inventario to anon;
create policy stack_public_catalog on public.inventario for select to anon
  using (estado in ('Stock','Apartado') or (estado = 'Vendido' and mostrar_vendido));

-- No SELECT privilege or policy for anonymous leads/events: use return=minimal.
grant insert (cliente_nombre, cliente_whatsapp, equipo_marca, equipo_familia,
  equipo_modelo, clasificacion_declarada, especificaciones_declaradas,
  accesorios_declarados, monto_oferta_preliminar, fecha_creacion, vigencia_hasta,
  estado_cotizacion, consentimiento_fecha, consentimiento_version)
  on public.cotizaciones_leads to anon;
create policy stack_public_leads on public.cotizaciones_leads for insert to anon
  with check (
    length(btrim(cliente_nombre)) between 1 and 100
    and cliente_whatsapp ~ '^\+?[0-9 ()-]+$'
    and length(regexp_replace(cliente_whatsapp, '[^0-9]', '', 'g')) between 10 and 15
    and length(equipo_marca) between 1 and 100
    and length(equipo_modelo) between 1 and 100
    and clasificacion_declarada in ('A','B','C')
    and estado_cotizacion = 'Pendiente' and monto_oferta_preliminar >= 0
    and consentimiento_fecha is not null and consentimiento_fecha between now() - interval '5 minutes' and now() + interval '1 minute'
    and private.stack_consent_allowed(consentimiento_version)
    and fecha_creacion between now() - interval '5 minutes' and now() + interval '1 minute'
    and vigencia_hasta > fecha_creacion and vigencia_hasta <= fecha_creacion + interval '24 hours'
    and jsonb_typeof(especificaciones_declaradas) = 'object'
    and octet_length(especificaciones_declaradas::text) <= 2500
  );

grant insert (tipo_evento, datos_evento, origen_dispositivo, fecha_evento)
  on public.eventos_analitica to anon;
create policy stack_public_events on public.eventos_analitica for insert to anon
  with check (
    tipo_evento in ('busqueda_realizada', 'producto_visto', 'clic_ficha', 'clic_whatsapp', 'cotizacion_iniciada', 'cotizacion_terminada', 'oferta_mostrada', 'oferta_aceptada', 'oferta_rechazada', 'respuesta_rechazo_guardada', 'cita_iniciada', 'cita_agendada', 'forma_pago_preferida', 'trade_in_seleccionado', 'producto_interes_trade_in')
    and origen_dispositivo in ('Móvil','Escritorio','Otro')
    and fecha_evento between now() - interval '5 minutes' and now() + interval '1 minute'
    and jsonb_typeof(datos_evento) = 'object' and octet_length(datos_evento::text) <= 2500
    and datos_evento - array['producto_id', 'cotizacion_id', 'cita_id', 'termino_busqueda', 'sku', 'familia', 'modelo', 'capacidad', 'clasificacion', 'monto_oferta', 'monto_esperado', 'motivo_categoria', 'tiene_oferta_externa', 'fuente_oferta_externa', 'lugar', 'preferencia_pago', 'estado', 'resultados', 'bonificacion', 'diferencia', 'paso', 'sesion_id', 'pagina']::text[] = '{}'::jsonb
  );
-- Booking stays server-only. Authenticated callers cannot bypass the API checks.
revoke all on function public.reservar_cita_stack(jsonb) from public, anon, authenticated;
grant execute on function public.reservar_cita_stack(jsonb) to service_role;
commit;
