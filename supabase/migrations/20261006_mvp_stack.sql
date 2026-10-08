-- Prepared against the five tables reviewed in STACK. Not applied automatically.
-- Existing RLS stays enabled; browser clients receive data only through server.js.
begin;
alter table public.inventario add column if not exists descripcion_estetica text;
alter table public.inventario add column if not exists garantia text;
alter table public.inventario add column if not exists precio_minimo numeric;
alter table public.inventario add column if not exists destacado boolean not null default false;
alter table public.inventario add column if not exists etiqueta_comercial text;
alter table public.inventario add column if not exists mostrar_vendido boolean not null default false;
alter table public.precios_referencia add column if not exists precio_venta_estimado numeric;
alter table public.cotizaciones_leads add column if not exists consentimiento_fecha timestamptz;
alter table public.cotizaciones_leads add column if not exists consentimiento_version text;
alter table public.cotizaciones_leads add column if not exists clasificacion_validada text;
alter table public.cotizaciones_leads add column if not exists monto_oferta_final numeric;
alter table public.cotizaciones_leads add column if not exists resultado_operacion text default 'Pendiente';
alter table public.cotizaciones_leads add column if not exists contrato_url text;
alter table public.cotizaciones_leads add column if not exists notas_revision text;
alter table public.citas add column if not exists tipo text;
alter table public.citas add column if not exists cliente_nombre text;
alter table public.citas add column if not exists cliente_whatsapp text;
alter table public.citas add column if not exists consentimiento_version text;
alter table public.citas add column if not exists ajuste_plaza numeric not null default 0;
alter table public.citas add column if not exists duracion_minutos integer not null default 30;
create table if not exists public.configuracion_stack (
  clave text primary key,
  valor jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.configuracion_stack enable row level security;
insert into public.configuracion_stack (clave,valor) values ('principal','{"whatsapp":"525646746029","bonificacion_trade_in":7,"ajuste_plaza":100,"diferencia_cex":1,"legal_aprobado":false}') on conflict (clave) do nothing;
-- If old duplicates exist, this migration fails rather than discarding user records.
create unique index if not exists precios_referencia_configuracion on public.precios_referencia (marca,modelo,capacidad,clasificacion);
create index if not exists eventos_analitica_tipo_fecha on public.eventos_analitica (tipo_evento,fecha_evento);
create index if not exists eventos_analitica_sesion on public.eventos_analitica ((datos_evento->>'sesion_id'));
create index if not exists citas_fecha on public.citas (fecha_hora);

create or replace function public.reservar_cita_stack(p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  q public.cotizaciones_leads;
  i public.inventario;
  c public.citas;
  t timestamptz := (p_datos->>'fecha_hora')::timestamptz;
  minutos integer := (p_datos->>'duracion_minutos')::integer;
begin
  -- One operator: serialize availability and inventory checks across all locations.
  perform pg_advisory_xact_lock(820260106);
  if t <= now() or minutos < 10 or minutos > 120 then raise exception 'Fecha o duración inválida'; end if;
  if exists(select 1 from public.citas a where a.estado_cita not in ('Cancelada','No asistió')
    and a.fecha_hora < t + make_interval(mins=>minutos)
    and a.fecha_hora + make_interval(mins=>a.duracion_minutos) > t) then
    raise exception 'Horario ocupado';
  end if;
  if p_datos->>'tipo' <> 'Compra' then
    select * into q from public.cotizaciones_leads where id=(p_datos->>'cotizacion_id')::uuid for update;
    if q.id is null or q.monto_oferta_preliminar is null or q.monto_oferta_preliminar <= 0
      or q.vigencia_hasta <= now() or q.estado_cotizacion='Aceptada' then
      raise exception 'Cotización no disponible o vencida';
    end if;
    update public.cotizaciones_leads set estado_cotizacion='Aceptada' where id=q.id;
  end if;
  if nullif(p_datos->>'inventario_id','') is not null then
    select * into i from public.inventario where id=(p_datos->>'inventario_id')::uuid for update;
    if i.id is null or i.estado <> 'Stock' then raise exception 'Equipo no disponible'; end if;
    update public.inventario set estado='Apartado' where id=i.id;
  end if;
  insert into public.citas (cotizacion_id,inventario_id,fecha_hora,lugar,preferencia_recepcion_valor,estado_cita,tipo,cliente_nombre,cliente_whatsapp,ajuste_plaza,duracion_minutos,consentimiento_version)
  values (q.id,i.id,t,p_datos->>'lugar',p_datos->>'preferencia_recepcion_valor','Agendada',p_datos->>'tipo',p_datos->>'cliente_nombre',p_datos->>'cliente_whatsapp',(p_datos->>'ajuste_plaza')::numeric,minutos,p_datos->>'consentimiento_version') returning * into c;
  return to_jsonb(c) - 'cliente_whatsapp' - 'cliente_nombre';
end $$;
revoke all on function public.reservar_cita_stack(jsonb) from public,anon,authenticated;
grant execute on function public.reservar_cita_stack(jsonb) to service_role;
commit;
