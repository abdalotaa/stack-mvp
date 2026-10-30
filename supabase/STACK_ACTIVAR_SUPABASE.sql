-- STACK: ejecutar TODO este archivo una vez en Supabase > SQL Editor.
-- Incluye esquema base, ampliaciones SRS, defaults, SKU, reservas y RLS.
-- No ejecutar por separado las migraciones 20261006/20261008: ya están incluidas.
-- Conserva los registros y sus identificadores. Aborta si el esquema difiere,
-- hay SKU/referencias duplicadas o relaciones huérfanas; no elimina esos datos.
-- Reemplaza las políticas RLS de las tablas STACK. El UUID autorizado es:
-- f854fac4-45f5-4109-aeb2-7c689716936a (debe existir en Supabase Authentication).
-- La privacidad permanece pendiente: aprobar texto/version desde el panel antes
-- de guardar contactos o citas. No importa datos de prueba automáticamente.
begin;
create table if not exists public.inventario (
  id uuid default gen_random_uuid() primary key,
  sku text,
  marca text not null,
  familia text not null,
  subfamilia text,
  modelo text not null,
  clasificacion text,
  estetica_score integer,
  especificaciones jsonb,
  imei text,
  numero_serie text,
  bateria_porcentaje integer,
  bateria_ciclos integer,
  accesorios_incluidos jsonb,
  imagenes text[],
  estado text default 'Stock',
  costo numeric,
  fecha_compra date,
  proveedor_origen text,
  forma_pago_compra text,
  origen text,
  precio_publicacion numeric not null,
  precio_final_venta numeric,
  comprador text,
  forma_pago_venta text,
  fecha_venta timestamptz,
  utilidad_calculada numeric,
  margen_calculado numeric,
  dias_en_inventario integer,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  descripcion_estetica text,
  garantia text,
  precio_minimo numeric,
  destacado boolean default false not null,
  etiqueta_comercial text,
  mostrar_vendido boolean default false not null
);
create table if not exists public.precios_referencia (
  id uuid default gen_random_uuid() primary key,
  marca text not null,
  modelo text not null,
  capacidad text,
  clasificacion text,
  precio_referencia numeric not null,
  ultima_actualizacion timestamptz default now(),
  precio_venta_estimado numeric
);
create table if not exists public.cotizaciones_leads (
  id uuid default gen_random_uuid() primary key,
  cliente_nombre text not null,
  cliente_whatsapp text not null,
  equipo_marca text not null,
  equipo_familia text,
  equipo_modelo text not null,
  clasificacion_declarada text,
  especificaciones_declaradas jsonb,
  accesorios_declarados text,
  monto_oferta_preliminar numeric,
  fecha_creacion timestamptz default now(),
  vigencia_hasta timestamptz default (now() + interval '24 hours'),
  estado_cotizacion text default 'Pendiente',
  motivo_rechazo text,
  monto_esperado numeric,
  tiene_oferta_externa boolean,
  fuente_oferta_externa text,
  consentimiento_fecha timestamptz,
  consentimiento_version text,
  clasificacion_validada text,
  monto_oferta_final numeric,
  resultado_operacion text default 'Pendiente',
  contrato_url text,
  notas_revision text
);
create table if not exists public.citas (
  id uuid default gen_random_uuid() primary key,
  cotizacion_id uuid,
  inventario_id uuid,
  fecha_hora timestamptz not null,
  lugar text not null,
  preferencia_recepcion_valor text,
  estado_cita text default 'Agendada',
  created_at timestamptz default now(),
  tipo text,
  cliente_nombre text,
  cliente_whatsapp text,
  consentimiento_version text,
  ajuste_plaza numeric default 0 not null,
  duracion_minutos integer default 30 not null
);
create table if not exists public.eventos_analitica (
  id uuid default gen_random_uuid() primary key,
  tipo_evento text not null,
  datos_evento jsonb,
  origen_dispositivo text,
  fecha_evento timestamptz default now()
);
create table if not exists public.configuracion_stack (
  clave text primary key,
  valor jsonb not null,
  updated_at timestamptz default now() not null
);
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
alter table public.cotizaciones_leads alter column monto_oferta_preliminar drop not null;
do $$
declare e record; actual text;
begin
  for e in select * from (values
('inventario','id','uuid'),
('inventario','sku','text'),
('inventario','marca','text'),
('inventario','familia','text'),
('inventario','subfamilia','text'),
('inventario','modelo','text'),
('inventario','clasificacion','text'),
('inventario','estetica_score','int4'),
('inventario','especificaciones','jsonb'),
('inventario','imei','text'),
('inventario','numero_serie','text'),
('inventario','bateria_porcentaje','int4'),
('inventario','bateria_ciclos','int4'),
('inventario','accesorios_incluidos','jsonb'),
('inventario','imagenes','_text'),
('inventario','estado','text'),
('inventario','costo','numeric'),
('inventario','fecha_compra','date'),
('inventario','proveedor_origen','text'),
('inventario','forma_pago_compra','text'),
('inventario','origen','text'),
('inventario','precio_publicacion','numeric'),
('inventario','precio_final_venta','numeric'),
('inventario','comprador','text'),
('inventario','forma_pago_venta','text'),
('inventario','fecha_venta','timestamptz'),
('inventario','utilidad_calculada','numeric'),
('inventario','margen_calculado','numeric'),
('inventario','dias_en_inventario','int4'),
('inventario','created_at','timestamptz'),
('inventario','updated_at','timestamptz'),
('inventario','descripcion_estetica','text'),
('inventario','garantia','text'),
('inventario','precio_minimo','numeric'),
('inventario','destacado','bool'),
('inventario','etiqueta_comercial','text'),
('inventario','mostrar_vendido','bool'),
('precios_referencia','id','uuid'),
('precios_referencia','marca','text'),
('precios_referencia','modelo','text'),
('precios_referencia','capacidad','text'),
('precios_referencia','clasificacion','text'),
('precios_referencia','precio_referencia','numeric'),
('precios_referencia','ultima_actualizacion','timestamptz'),
('precios_referencia','precio_venta_estimado','numeric'),
('cotizaciones_leads','id','uuid'),
('cotizaciones_leads','cliente_nombre','text'),
('cotizaciones_leads','cliente_whatsapp','text'),
('cotizaciones_leads','equipo_marca','text'),
('cotizaciones_leads','equipo_familia','text'),
('cotizaciones_leads','equipo_modelo','text'),
('cotizaciones_leads','clasificacion_declarada','text'),
('cotizaciones_leads','especificaciones_declaradas','jsonb'),
('cotizaciones_leads','accesorios_declarados','text'),
('cotizaciones_leads','monto_oferta_preliminar','numeric'),
('cotizaciones_leads','fecha_creacion','timestamptz'),
('cotizaciones_leads','vigencia_hasta','timestamptz'),
('cotizaciones_leads','estado_cotizacion','text'),
('cotizaciones_leads','motivo_rechazo','text'),
('cotizaciones_leads','monto_esperado','numeric'),
('cotizaciones_leads','tiene_oferta_externa','bool'),
('cotizaciones_leads','fuente_oferta_externa','text'),
('cotizaciones_leads','consentimiento_fecha','timestamptz'),
('cotizaciones_leads','consentimiento_version','text'),
('cotizaciones_leads','clasificacion_validada','text'),
('cotizaciones_leads','monto_oferta_final','numeric'),
('cotizaciones_leads','resultado_operacion','text'),
('cotizaciones_leads','contrato_url','text'),
('cotizaciones_leads','notas_revision','text'),
('citas','id','uuid'),
('citas','cotizacion_id','uuid'),
('citas','inventario_id','uuid'),
('citas','fecha_hora','timestamptz'),
('citas','lugar','text'),
('citas','preferencia_recepcion_valor','text'),
('citas','estado_cita','text'),
('citas','created_at','timestamptz'),
('citas','tipo','text'),
('citas','cliente_nombre','text'),
('citas','cliente_whatsapp','text'),
('citas','consentimiento_version','text'),
('citas','ajuste_plaza','numeric'),
('citas','duracion_minutos','int4'),
('eventos_analitica','id','uuid'),
('eventos_analitica','tipo_evento','text'),
('eventos_analitica','datos_evento','jsonb'),
('eventos_analitica','origen_dispositivo','text'),
('eventos_analitica','fecha_evento','timestamptz'),
('configuracion_stack','clave','text'),
('configuracion_stack','valor','jsonb'),
('configuracion_stack','updated_at','timestamptz')) as expected(table_name,column_name,udt_name)
  loop
    select c.udt_name into actual from information_schema.columns c
      where c.table_schema='public' and c.table_name=e.table_name and c.column_name=e.column_name;
    if actual is distinct from e.udt_name then
      raise exception 'Esquema incompatible en %.%: esperado %, encontrado %. No se modificaron los registros.',
        e.table_name,e.column_name,e.udt_name,coalesce(actual,'columna ausente');
    end if;
  end loop;
end $$;
alter table public.inventario alter column id set default gen_random_uuid();
alter table public.inventario alter column estado set default 'Stock';
alter table public.inventario alter column created_at set default now();
alter table public.inventario alter column updated_at set default now();
alter table public.inventario alter column destacado set default false;
alter table public.inventario alter column mostrar_vendido set default false;
alter table public.precios_referencia alter column id set default gen_random_uuid();
alter table public.precios_referencia alter column ultima_actualizacion set default now();
alter table public.cotizaciones_leads alter column id set default gen_random_uuid();
alter table public.cotizaciones_leads alter column fecha_creacion set default now();
alter table public.cotizaciones_leads alter column vigencia_hasta set default (now() + interval '24 hours');
alter table public.cotizaciones_leads alter column estado_cotizacion set default 'Pendiente';
alter table public.cotizaciones_leads alter column resultado_operacion set default 'Pendiente';
alter table public.citas alter column id set default gen_random_uuid();
alter table public.citas alter column estado_cita set default 'Agendada';

-- Compatibilidad con restricciones de estado del esquema existente.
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

alter table public.citas alter column created_at set default now();
alter table public.citas alter column ajuste_plaza set default 0;
alter table public.citas alter column duracion_minutos set default 30;
alter table public.eventos_analitica alter column id set default gen_random_uuid();
alter table public.eventos_analitica alter column fecha_evento set default now();
alter table public.configuracion_stack alter column updated_at set default now();
insert into public.configuracion_stack(clave,valor) values ('principal','{"whatsapp": "525646746029", "direccion": "", "garantia": "", "privacidad": "", "version_privacidad": "pendiente", "legal_aprobado": false, "ga4_id": "", "bonificacion_trade_in": 7, "ajuste_plaza": 100, "diferencia_cex": 1, "margen_minimo": 0, "capital_maximo": 0, "duracion_cita": 30, "horarios": ["10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00", "13:30", "16:00", "16:30", "17:00", "17:30"], "dias_abiertos": [1, 2, 3, 4, 5, 6], "lugares": ["Tienda STACK", "Angelópolis", "Solesta", "Galerías Serdán"], "familias": {"iPhone": {"marcas": ["Apple"], "modelos": ["iPhone 14", "iPhone 14 Plus", "iPhone 15", "iPhone 16 Pro Max"], "bateria": true, "ciclos": false}, "MacBook": {"marcas": ["Apple"], "modelos": ["MacBook Air M1", "MacBook Pro M1", "MacBook Air M2"], "bateria": true, "ciclos": true, "ram": true}, "iPad": {"marcas": ["Apple"], "modelos": ["iPad 10ª generación", "iPad Air M2", "iPad Pro M2"], "bateria": true}, "Android": {"marcas": ["Samsung", "Google", "Motorola", "Xiaomi", "Otra"], "modelos": ["Galaxy S24", "Pixel 9"], "bateria": false}, "Computadoras": {"marcas": ["Dell", "HP", "Lenovo", "Asus", "Acer", "Otra"], "modelos": ["ThinkPad", "Inspiron"], "ram": true, "procesador": true}, "Tablets": {"marcas": ["Samsung", "Lenovo", "Xiaomi", "Otra"], "modelos": ["Galaxy Tab S9"], "bateria": false}, "Consolas": {"marcas": ["Sony", "Microsoft", "Nintendo"], "modelos": ["PlayStation 5", "Xbox Series X", "Nintendo Switch"], "consola": true}}, "accesorios": {"iPhone": ["Solo equipo", "Equipo + cargador", "Equipo + caja", "Equipo + caja + cargador", "Full set"], "MacBook": ["Solo equipo", "Equipo + cargador", "Equipo + caja", "Equipo + caja + cargador", "Full set"], "iPad": ["Solo equipo", "Equipo + cargador", "Equipo + caja", "Equipo + caja + cargador", "Full set"], "Android": ["Solo equipo", "Equipo + cargador", "Equipo + caja", "Equipo + caja + cargador", "Full set"], "Computadoras": ["Solo equipo", "Equipo + cargador", "Equipo + caja", "Equipo + caja + cargador", "Full set"], "Tablets": ["Solo equipo", "Equipo + cargador", "Equipo + caja", "Equipo + caja + cargador", "Full set"], "Consolas": ["Solo equipo", "Equipo + cargador", "Equipo + caja", "Equipo + caja + cargador", "Full set"]}, "reglas": {"iPhone": {"funcional": true, "sin_bloqueo": true, "sin_pantalla_rota": true, "sin_piezas_cambiadas": true, "bateria_minima": 80}, "MacBook": {"funcional": true, "sin_bloqueo": true, "sin_pantalla_rota": true, "sin_piezas_cambiadas": false, "bateria_minima": 0}, "iPad": {"funcional": true, "sin_bloqueo": true, "sin_pantalla_rota": true, "sin_piezas_cambiadas": false, "bateria_minima": 0}, "Android": {"funcional": true, "sin_bloqueo": true, "sin_pantalla_rota": true, "sin_piezas_cambiadas": false, "bateria_minima": 0}, "Computadoras": {"funcional": true, "sin_bloqueo": true, "sin_pantalla_rota": true, "sin_piezas_cambiadas": false, "bateria_minima": 0}, "Tablets": {"funcional": true, "sin_bloqueo": true, "sin_pantalla_rota": true, "sin_piezas_cambiadas": false, "bateria_minima": 0}, "Consolas": {"funcional": true, "sin_bloqueo": true, "sin_pantalla_rota": true, "sin_piezas_cambiadas": false, "bateria_minima": 0}}}'::jsonb) on conflict(clave) do nothing;
create schema if not exists private;
create sequence if not exists private.stack_sku_sequence;
lock table public.inventario in share row exclusive mode;
select setval('private.stack_sku_sequence', greatest(coalesce(
  (select max(substring(sku from 4)::bigint) from public.inventario where sku ~ '^STK[0-9]+$'),0)+1,1),false);
create or replace function private.stack_next_sku()
returns text language plpgsql security definer set search_path='' as $$
declare n text;
begin
  n := nextval('private.stack_sku_sequence'::regclass)::text;
  return 'STK' || lpad(n,greatest(6,length(n)),'0');
end $$;
revoke all on function private.stack_next_sku() from public,anon,authenticated;
grant execute on function private.stack_next_sku() to authenticated,service_role;
alter table public.inventario alter column sku set default private.stack_next_sku();
create unique index if not exists stack_inventario_sku_unique on public.inventario(sku);
create unique index if not exists precios_referencia_configuracion on public.precios_referencia(marca,modelo,capacidad,clasificacion);
create index if not exists eventos_analitica_tipo_fecha on public.eventos_analitica(tipo_evento,fecha_evento);
create index if not exists eventos_analitica_sesion on public.eventos_analitica((datos_evento->>'sesion_id'));
create index if not exists citas_fecha on public.citas(fecha_hora);

-- Preserve existing equivalent foreign keys regardless of their constraint name.
do $$
declare rel record;
begin
  for rel in select * from (values
    ('cotizacion_id','cotizaciones_leads','stack_citas_cotizacion_fk'),
    ('inventario_id','inventario','stack_citas_inventario_fk')) as r(col,target,name)
  loop
    if not exists(select 1 from pg_constraint c
      join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey)
      where c.contype='f' and c.conrelid='public.citas'::regclass
      and c.confrelid=format('public.%I',rel.target)::regclass and a.attname=rel.col) then
      execute format('alter table public.citas add constraint %I foreign key (%I) references public.%I(id)',rel.name,rel.col,rel.target);
    end if;
  end loop;
end $$;

-- Compute sold metrics in PostgreSQL; do not write existing generated columns.
create or replace function private.stack_inventory_metrics()
returns trigger language plpgsql set search_path='' as $$
declare patch jsonb := jsonb_build_object('updated_at',now()); k text;
begin
  if new.estado='Vendido' and new.precio_final_venta is not null and new.costo is not null then
    patch := patch || jsonb_build_object('utilidad_calculada',new.precio_final_venta-new.costo,
      'margen_calculado',case when new.precio_final_venta > 0 then
        round((new.precio_final_venta-new.costo)/new.precio_final_venta*100,2) else 0 end,
      'dias_en_inventario',case when new.fecha_venta is not null and new.fecha_compra is not null then
        greatest(0,(new.fecha_venta at time zone 'America/Mexico_City')::date-new.fecha_compra) else null end);
  end if;
  for k in select a.attname from pg_attribute a where a.attrelid=TG_RELID and a.attgenerated<>''
  loop patch := patch - k; end loop;
  new := jsonb_populate_record(new,patch);
  return new;
end $$;
drop trigger if exists stack_inventory_metrics on public.inventario;
create trigger stack_inventory_metrics before insert or update on public.inventario
  for each row execute function private.stack_inventory_metrics();

-- Nuevas cotizaciones: intención, equipo solicitado y aprobación administrativa.
-- No reclasifica registros ni libera apartados anteriores.
alter table public.cotizaciones_leads add column if not exists tipo_operacion text
  check (tipo_operacion in ('Venta a STACK','Trade-In'));
alter table public.cotizaciones_leads add column if not exists inventario_id uuid references public.inventario(id);
alter table public.cotizaciones_leads add column if not exists trade_in_aprobado_en timestamptz;

-- Conserva el inventario y sus relaciones; controla únicamente la publicación.
alter table public.inventario add column if not exists visible_catalogo boolean not null default true;

create or replace function public.reservar_cita_stack(p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  q public.cotizaciones_leads; i public.inventario; c public.citas; settings jsonb;
  t timestamptz := (p_datos->>'fecha_hora')::timestamptz;
  minutos integer; local_time timestamp; pago text := case when p_datos->>'tipo'='Compra' then null else p_datos->>'preferencia_recepcion_valor' end;
begin
  perform pg_advisory_xact_lock(820260106);
  select valor into settings from public.configuracion_stack where clave='principal';
  minutos := (settings->>'duracion_cita')::integer;
  local_time := t at time zone 'America/Mexico_City';
  if settings is null or (settings->>'legal_aprobado' is distinct from 'true'
    and not coalesce((settings->>'version_privacidad' = 'mock-local-v1'
      and settings->>'privacidad' like '(ESTO ES UN MOCK)%'
      and settings->>'privacidad' like '%(ESTO ES UN MOCK)'
      and p_datos->>'mock_local' = 'true'),false))
    or nullif(settings->>'privacidad','') is null
    or nullif(settings->>'version_privacidad','') is null
    or settings->>'version_privacidad'='pendiente'
    or p_datos->>'consentimiento_version' is distinct from settings->>'version_privacidad'
    then raise exception 'Aviso de privacidad pendiente o consentimiento inválido'; end if;
  if t is null or t<=now() or minutos is null or minutos<10 or minutos>120
    or p_datos->>'lugar' is null or not (settings->'lugares' ? (p_datos->>'lugar'))
    or not (settings->'horarios' ? to_char(local_time,'HH24:MI'))
    or extract(second from local_time)<>0
    or not exists(select 1 from jsonb_array_elements_text(settings->'dias_abiertos') d
      where d::integer=extract(dow from local_time)::integer)
    then raise exception 'Fecha, lugar o duración inválidos'; end if;
  if p_datos->>'tipo' is null or p_datos->>'tipo' not in ('Compra','Venta a STACK')
    then raise exception 'Tipo de cita inválido'; end if;
  if exists(select 1 from public.citas a where coalesce(a.estado_cita,'Agendada') not in ('Cancelada','No asistió')
    and a.fecha_hora<t+make_interval(mins=>minutos)
    and a.fecha_hora+make_interval(mins=>a.duracion_minutos)>t)
    then raise exception 'Horario ocupado'; end if;
  if p_datos->>'tipo'='Compra' then
    if nullif(p_datos->>'inventario_id','') is null or nullif(p_datos->>'cliente_nombre','') is null
      or nullif(p_datos->>'cliente_whatsapp','') is null then raise exception 'Completa equipo y contacto'; end if;
  else
    if pago is null or pago not in ('Efectivo','Transferencia','Trade-In') then raise exception 'Preferencia de pago inválida'; end if;
    select * into q from public.cotizaciones_leads where id=(p_datos->>'cotizacion_id')::uuid for update;
    if q.id is null or q.monto_oferta_preliminar is null or q.monto_oferta_preliminar<=0
      or q.vigencia_hasta is null or q.vigencia_hasta<=now()
      or q.estado_cotizacion is distinct from 'Pendiente' then raise exception 'Cotización no disponible o vencida'; end if;
    if pago='Trade-In' and nullif(p_datos->>'inventario_id','') is null then raise exception 'Selecciona el equipo de Trade-In'; end if;
    if q.resultado_operacion='Aceptado' and (q.tipo_operacion is distinct from case when pago='Trade-In' then 'Trade-In' else 'Venta a STACK' end
      or (pago='Trade-In' and q.inventario_id is distinct from (p_datos->>'inventario_id')::uuid))
      then raise exception 'Cotización ya aceptada para revisión'; end if;
    update public.cotizaciones_leads set estado_cotizacion='Aceptada',
      tipo_operacion=case when pago='Trade-In' then 'Trade-In' else 'Venta a STACK' end,
      inventario_id=case when pago='Trade-In' then (p_datos->>'inventario_id')::uuid else null end
      where id=q.id;
  end if;
  if p_datos->>'tipo'<>'Compra' and pago<>'Trade-In' and nullif(p_datos->>'inventario_id','') is not null
    then raise exception 'Preferencia de pago inválida'; end if;
  if nullif(p_datos->>'inventario_id','') is not null then
    select * into i from public.inventario where id=(p_datos->>'inventario_id')::uuid for update;
    if i.id is null or (not i.visible_catalogo and not coalesce(pago='Trade-In' and q.trade_in_aprobado_en is not null and q.inventario_id=i.id,false)) or (i.estado is distinct from 'Stock' and not coalesce(pago='Trade-In' and q.trade_in_aprobado_en is not null and q.inventario_id=i.id and i.estado='Apartado',false))
      then raise exception 'Equipo no disponible'; end if;
    if p_datos->>'tipo'='Compra' then
      update public.inventario set estado='Apartado' where id=i.id;
    end if;
  end if;
  insert into public.citas(cotizacion_id,inventario_id,fecha_hora,lugar,preferencia_recepcion_valor,estado_cita,
    tipo,cliente_nombre,cliente_whatsapp,ajuste_plaza,duracion_minutos,consentimiento_version)
  values(q.id,i.id,t,p_datos->>'lugar',pago,'Agendada',p_datos->>'tipo',
    p_datos->>'cliente_nombre',p_datos->>'cliente_whatsapp',
    case when p_datos->>'lugar'='Tienda STACK' then 0 else (settings->>'ajuste_plaza')::numeric end,
    minutos,p_datos->>'consentimiento_version') returning * into c;
  return to_jsonb(c)-'cliente_nombre'-'cliente_whatsapp';
end $$;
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
    and ((estado_cotizacion='Pendiente' and monto_oferta_preliminar>0)
      or (estado_cotizacion='Sin oferta' and monto_oferta_preliminar is null))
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
-- Synchronize administrative permissions with the approved local allowlist.
-- This revokes other admin memberships; business records are never deleted.
delete from private.stack_admin_users where user_id <> 'f854fac4-45f5-4109-aeb2-7c689716936a'::uuid;
insert into private.stack_admin_users(user_id) values ('f854fac4-45f5-4109-aeb2-7c689716936a') on conflict do nothing;
notify pgrst, 'reload schema';
commit;


-- Conserva CHECK históricos de resultado, añadiendo el nuevo estado.
do $$ declare r record; begin
  for r in select c.conname,pg_get_expr(c.conbin,c.conrelid) as expression from pg_constraint c
    join pg_attribute a on a.attrelid=c.conrelid and a.attname='resultado_operacion'
    where c.conrelid='public.cotizaciones_leads'::regclass and c.contype='c' and a.attnum=any(c.conkey)
  loop
    if position('Aceptado' in r.expression)=0 then
      execute format('alter table public.cotizaciones_leads drop constraint %I',r.conname);
      execute format('alter table public.cotizaciones_leads add constraint %I check ((%s) or resultado_operacion=''Aceptado'')',r.conname,r.expression);
    end if;
  end loop;
end $$;

-- Guardar revisión y aceptar el trato forman una sola transacción.
create or replace function public.guardar_revision_cotizacion_stack(p_id uuid,p_revision jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; c public.citas; i public.inventario; resultado text;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null then raise exception 'Cotización no encontrada'; end if;
  resultado:=coalesce(p_revision->>'resultado_operacion',q.resultado_operacion,'Pendiente');
  if resultado not in ('Pendiente','Aceptado','Compra concretada','Compra no concretada') then raise exception 'Resultado inválido'; end if;
  if resultado='Aceptado' then
    if q.tipo_operacion is null then raise exception 'Tipo de cotización inválido'; end if;
    select * into c from public.citas where cotizacion_id=q.id order by created_at desc limit 1 for update;
    if c.id is not null and c.estado_cita in ('Cancelada','No asistió','No_Show','cancelada')
      then raise exception 'Cita de Trade-In no disponible'; end if;
    if q.tipo_operacion='Trade-In' then
      if q.inventario_id is null then raise exception 'Trade-In pendiente no encontrado'; end if;
      if q.trade_in_aprobado_en is null then
        select * into i from public.inventario where id=q.inventario_id for update;
        if i.id is null or i.estado is distinct from 'Stock' then raise exception 'Equipo no disponible'; end if;
        update public.inventario set estado='Apartado' where id=i.id;
        q.trade_in_aprobado_en:=now();
      end if;
    end if;
  end if;
  update public.cotizaciones_leads set
    resultado_operacion=resultado,trade_in_aprobado_en=q.trade_in_aprobado_en,
    clasificacion_validada=case when p_revision ? 'clasificacion_validada' then nullif(p_revision->>'clasificacion_validada','') else q.clasificacion_validada end,
    monto_oferta_final=case when p_revision ? 'monto_oferta_final' then (p_revision->>'monto_oferta_final')::numeric else q.monto_oferta_final end,
    contrato_url=case when p_revision ? 'contrato_url' then p_revision->>'contrato_url' else q.contrato_url end,
    notas_revision=case when p_revision ? 'notas_revision' then p_revision->>'notas_revision' else q.notas_revision end
    where id=q.id returning * into q;
  return to_jsonb(q);
end $$;
revoke all on function public.guardar_revision_cotizacion_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.guardar_revision_cotizacion_stack(uuid,jsonb) to service_role;

create or replace function public.aprobar_trade_in_stack(p_cotizacion_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(820260106);
  if not exists(select 1 from public.cotizaciones_leads where id=p_cotizacion_id and tipo_operacion='Trade-In')
    then raise exception 'Trade-In pendiente no encontrado'; end if;
  return public.guardar_revision_cotizacion_stack(p_cotizacion_id,'{"resultado_operacion":"Aceptado"}'::jsonb);
end $$;
revoke all on function public.aprobar_trade_in_stack(uuid) from public,anon,authenticated;
grant execute on function public.aprobar_trade_in_stack(uuid) to service_role;

-- La selección se guarda antes de agendar. Una reserva aprobada no puede cambiarse.
create or replace function public.actualizar_intencion_cotizacion_stack(p_id uuid,p_tipo text,p_inventario_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; i public.inventario;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null or q.estado_cotizacion is distinct from 'Pendiente' or q.trade_in_aprobado_en is not null or q.resultado_operacion='Aceptado'
    then raise exception 'Cotización ya aceptada para revisión'; end if;
  if p_tipo is null or p_tipo not in ('Venta a STACK','Trade-In') then raise exception 'Tipo de cotización inválido'; end if;
  if p_tipo='Trade-In' and p_inventario_id is not null then
    select * into i from public.inventario where id=p_inventario_id for update;
    if i.id is null or i.estado is distinct from 'Stock' or not i.visible_catalogo then raise exception 'Equipo no disponible'; end if;
  end if;
  update public.cotizaciones_leads set tipo_operacion=p_tipo,inventario_id=case when p_tipo='Trade-In' then p_inventario_id else null end
    where id=q.id returning * into q;
  return jsonb_build_object('id',q.id,'tipo_operacion',q.tipo_operacion,'inventario_id',q.inventario_id);
end $$;
revoke all on function public.actualizar_intencion_cotizacion_stack(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.actualizar_intencion_cotizacion_stack(uuid,text,uuid) to service_role;


grant insert (tipo_operacion) on public.cotizaciones_leads to anon;

-- Agenda administrativa; los bloques internos no exponen sus motivos al catálogo.
alter table public.citas add column if not exists es_bloqueo boolean not null default false;
alter table public.citas add column if not exists motivo_bloqueo text;

create or replace function private.stack_validar_agenda()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(820260106);
  if new.fecha_hora is null or new.duracion_minutos is null or new.duracion_minutos<1 or new.duracion_minutos>1440
    then raise exception 'Intervalo de agenda inválido'; end if;
  if coalesce(new.estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada') and exists(
    select 1 from public.citas c where c.id is distinct from new.id
    and coalesce(c.estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada')
    and c.fecha_hora < new.fecha_hora+make_interval(mins=>new.duracion_minutos)
    and c.fecha_hora+make_interval(mins=>c.duracion_minutos)>new.fecha_hora)
    then raise exception 'Horario ocupado'; end if;
  if new.cotizacion_id is not null and coalesce(new.estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada')
    and exists(select 1 from public.citas c where c.id is distinct from new.id and c.cotizacion_id=new.cotizacion_id
      and coalesce(c.estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada'))
    then raise exception 'Cotización con cita existente'; end if;
  return new;
end $$;
drop trigger if exists stack_validar_agenda on public.citas;
create trigger stack_validar_agenda before insert or update of fecha_hora,duracion_minutos,estado_cita on public.citas
  for each row execute function private.stack_validar_agenda();

create or replace function public.guardar_cita_admin_stack(p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  anterior public.citas; c public.citas; q public.cotizaciones_leads; settings jsonb;
  t timestamptz; final_bloqueo timestamptz; local_time timestamp; bloque boolean; minutos integer;
  nombre text; telefono text; estado text; sitio text; motivo text;
begin
  perform pg_advisory_xact_lock(820260106);
  if nullif(p_datos->>'id','') is not null then
    select * into anterior from public.citas where id=(p_datos->>'id')::uuid for update;
    if anterior.id is null then raise exception 'Cita no encontrada'; end if;
  end if;
  select valor into settings from public.configuracion_stack where clave='principal';
  bloque:=case when anterior.id is not null then anterior.es_bloqueo else coalesce((p_datos->>'es_bloqueo')::boolean,false) end;
  t:=coalesce((p_datos->>'fecha_hora')::timestamptz,anterior.fecha_hora);
  estado:=coalesce(p_datos->>'estado_cita',anterior.estado_cita,'Agendada');
  if estado not in ('Agendada','Asistió','No asistió','Cancelada','Completada') then raise exception 'Estado de cita inválido'; end if;
  if t is null or ((anterior.id is null or t is distinct from anterior.fecha_hora) and t<=now()) then raise exception 'Elige un horario futuro'; end if;
  if bloque then
    final_bloqueo:=coalesce((p_datos->>'fin_bloqueo')::timestamptz,anterior.fecha_hora+make_interval(mins=>anterior.duracion_minutos));
    if final_bloqueo is null or final_bloqueo<=t or extract(second from t)<>0 or extract(second from final_bloqueo)<>0 or extract(epoch from final_bloqueo-t)::integer%60<>0
      or (final_bloqueo at time zone 'America/Mexico_City')::date is distinct from (t at time zone 'America/Mexico_City')::date
      then raise exception 'Intervalo de agenda inválido'; end if;
    minutos:=extract(epoch from final_bloqueo-t)::integer/60;
    motivo:=coalesce(p_datos->>'motivo_bloqueo',anterior.motivo_bloqueo);
    if nullif(btrim(motivo),'') is null or length(motivo)>200 then raise exception 'Indica el motivo del bloqueo'; end if;
    sitio:='Agenda interna';
  else
    if anterior.cotizacion_id is not null or (anterior.id is null and nullif(p_datos->>'cotizacion_id','') is not null) then
      select * into q from public.cotizaciones_leads where id=coalesce(anterior.cotizacion_id,(p_datos->>'cotizacion_id')::uuid) for update;
      if q.id is null then raise exception 'Cotización no encontrada'; end if;
      if anterior.id is null and q.resultado_operacion is distinct from 'Aceptado'
        then raise exception 'Acepta la recepción antes de agendar'; end if;
      if exists(select 1 from public.citas a where a.cotizacion_id=q.id and a.id is distinct from anterior.id
        and coalesce(a.estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada'))
        then raise exception 'Cotización con cita existente'; end if;
    end if;
    minutos:=coalesce(anterior.duracion_minutos,(settings->>'duracion_cita')::integer);
    sitio:=coalesce(p_datos->>'lugar',anterior.lugar);
    local_time:=t at time zone 'America/Mexico_City';
    if anterior.id is null or t is distinct from anterior.fecha_hora or sitio is distinct from anterior.lugar then
      if settings is null or sitio is null or not(settings->'lugares' ? sitio)
        or not(settings->'horarios' ? to_char(local_time,'HH24:MI')) or extract(second from local_time)<>0
        or not exists(select 1 from jsonb_array_elements_text(settings->'dias_abiertos') d where d::integer=extract(dow from local_time)::integer)
        then raise exception 'Fecha, lugar o duración inválidos'; end if;
    end if;
    nombre:=coalesce(p_datos->>'cliente_nombre',anterior.cliente_nombre,q.cliente_nombre);
    telefono:=coalesce(p_datos->>'cliente_whatsapp',anterior.cliente_whatsapp,q.cliente_whatsapp);
    if nullif(btrim(nombre),'') is null or length(nombre)>100 or telefono is null or telefono !~ '^\+?[0-9 ()-]+$'
      or length(regexp_replace(telefono,'[^0-9]','','g')) not between 10 and 15 then raise exception 'Revisa nombre y WhatsApp'; end if;
  end if;
  if anterior.id is null then
    insert into public.citas(fecha_hora,lugar,duracion_minutos,estado_cita,es_bloqueo,motivo_bloqueo,
      cotizacion_id,inventario_id,tipo,preferencia_recepcion_valor,cliente_nombre,cliente_whatsapp,ajuste_plaza)
    values(t,sitio,minutos,estado,bloque,motivo,q.id,q.inventario_id,case when q.id is not null then 'Venta a STACK' else null end,
      case when q.tipo_operacion='Trade-In' then 'Trade-In' else null end,btrim(nombre),telefono,
      case when sitio='Tienda STACK' or bloque then 0 else coalesce((settings->>'ajuste_plaza')::numeric,0) end) returning * into c;
  else
    update public.citas set fecha_hora=t,lugar=sitio,duracion_minutos=minutos,estado_cita=estado,motivo_bloqueo=motivo,
      cliente_nombre=btrim(nombre),cliente_whatsapp=telefono where id=anterior.id returning * into c;
  end if;
  if q.id is not null then update public.cotizaciones_leads set cliente_nombre=btrim(nombre),cliente_whatsapp=telefono where id=q.id; end if;
  return to_jsonb(c);
end $$;
revoke all on function public.guardar_cita_admin_stack(jsonb) from public,anon,authenticated;
grant execute on function public.guardar_cita_admin_stack(jsonb) to service_role;

-- Elimina solo la cita o bloqueo; conserva cotizaciones y apartados de inventario.
create or replace function public.eliminar_cita_admin_stack(p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare eliminado record;
begin
  perform pg_advisory_xact_lock(820260106);
  delete from public.citas where id=p_id returning id,es_bloqueo into eliminado;
  if not found then raise exception 'Cita no encontrada'; end if;
  return jsonb_build_object('id',eliminado.id,'es_bloqueo',eliminado.es_bloqueo);
end $$;
revoke all on function public.eliminar_cita_admin_stack(uuid) from public,anon,authenticated;
grant execute on function public.eliminar_cita_admin_stack(uuid) to service_role;

grant select (visible_catalogo) on public.inventario to anon;
drop policy if exists stack_public_catalog on public.inventario;
create policy stack_public_catalog on public.inventario for select to anon
  using (visible_catalogo and (estado in ('Stock','Apartado') or (estado='Vendido' and mostrar_vendido)));

-- Eliminación de inventario con historial conservado.
begin;
alter table public.inventario add column if not exists eliminado_en timestamptz;
alter table public.inventario drop constraint if exists stack_inventario_eliminado_oculto;
alter table public.inventario add constraint stack_inventario_eliminado_oculto check (eliminado_en is null or visible_catalogo=false);

-- Preserve the row for historical references and financial reporting, while making
-- deletion final for the operational inventory. A deleted SKU is never reused.
create or replace function private.stack_proteger_inventario_eliminado()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if old.eliminado_en is not null then raise exception 'Este equipo fue eliminado.'; end if;
  return new;
end $$;
drop trigger if exists stack_proteger_inventario_eliminado on public.inventario;
create trigger stack_proteger_inventario_eliminado before update on public.inventario for each row execute function private.stack_proteger_inventario_eliminado();

-- Serialize new links with deletion so a concurrent request cannot attach a new
-- quote or appointment to a deleted product. Existing historical links remain.
create or replace function private.stack_validar_equipo_no_eliminado()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare removed timestamptz;
begin
  if new.inventario_id is not null then
    select eliminado_en into removed from public.inventario where id=new.inventario_id for update;
    if removed is not null then raise exception 'Este equipo fue eliminado.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists stack_equipo_no_eliminado on public.cotizaciones_leads;
create trigger stack_equipo_no_eliminado before insert or update of inventario_id on public.cotizaciones_leads for each row execute function private.stack_validar_equipo_no_eliminado();
drop trigger if exists stack_equipo_no_eliminado on public.citas;
create trigger stack_equipo_no_eliminado before insert on public.citas for each row execute function private.stack_validar_equipo_no_eliminado();

create or replace function public.eliminar_inventario_admin_stack(p_id uuid,p_vinculados boolean,p_cotizaciones integer,p_citas integer)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare item public.inventario%rowtype; quote_ids uuid[]; quote_count integer; appointment_count integer;
begin
  if p_vinculados is null or p_cotizaciones is null or p_citas is null or p_cotizaciones<0 or p_citas<0 then raise exception 'Confirmación de eliminación inválida.'; end if;
  perform pg_advisory_xact_lock(820260106);
  select * into item from public.inventario where id=p_id for update;
  if item.id is null or item.eliminado_en is not null then raise exception 'Equipo no encontrado o ya eliminado.'; end if;
  perform 1 from public.cotizaciones_leads where inventario_id=p_id for update;
  select coalesce(array_agg(id),array[]::uuid[]),count(*) into quote_ids,quote_count from public.cotizaciones_leads where inventario_id=p_id;
  perform 1 from public.citas where inventario_id=p_id or cotizacion_id=any(quote_ids) for update;
  select count(*) into appointment_count from public.citas where inventario_id=p_id or cotizacion_id=any(quote_ids);
  if quote_count<>p_cotizaciones or appointment_count<>p_citas then raise exception 'Los registros vinculados cambiaron. Cierra el aviso y vuelve a revisar.'; end if;
  if p_vinculados then
    delete from public.citas where inventario_id=p_id or cotizacion_id=any(quote_ids);
    delete from public.cotizaciones_leads where id=any(quote_ids);
  end if;
  update public.inventario set eliminado_en=now(),visible_catalogo=false where id=p_id;
  return jsonb_build_object('id',p_id,'cotizaciones',case when p_vinculados then quote_count else 0 end,'citas',case when p_vinculados then appointment_count else 0 end);
end $$;
revoke all on function public.eliminar_inventario_admin_stack(uuid,boolean,integer,integer) from public,anon,authenticated;
grant execute on function public.eliminar_inventario_admin_stack(uuid,boolean,integer,integer) to service_role;
revoke all on function private.stack_proteger_inventario_eliminado() from public,anon,authenticated;
revoke all on function private.stack_validar_equipo_no_eliminado() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;

begin;
-- Solicitudes públicas pendientes: mantienen el horario y el equipo solicitados.
do $$ declare r record; begin
  for r in select c.conname,pg_get_expr(c.conbin,c.conrelid) as expression
    from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attname='estado_cita'
    where c.conrelid='public.citas'::regclass and c.contype='c' and a.attnum=any(c.conkey)
  loop
    if position('Pendiente de confirmación' in r.expression)=0 then
      execute format('alter table public.citas drop constraint %I',r.conname);
      execute format('alter table public.citas add constraint %I check ((%s) or estado_cita=''Pendiente de confirmación'')',r.conname,r.expression);
    end if;
  end loop;
end $$;
create or replace function public.reservar_cita_stack(p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  q public.cotizaciones_leads; i public.inventario; c public.citas; settings jsonb;
  t timestamptz := (p_datos->>'fecha_hora')::timestamptz;
  minutos integer; local_time timestamp; pago text := case when p_datos->>'tipo'='Compra' then null else p_datos->>'preferencia_recepcion_valor' end;
begin
  perform pg_advisory_xact_lock(820260106);
  select valor into settings from public.configuracion_stack where clave='principal';
  minutos := (settings->>'duracion_cita')::integer;
  local_time := t at time zone 'America/Mexico_City';
  if settings is null or (settings->>'legal_aprobado' is distinct from 'true'
    and not coalesce((settings->>'version_privacidad' = 'mock-local-v1'
      and settings->>'privacidad' like '(ESTO ES UN MOCK)%'
      and settings->>'privacidad' like '%(ESTO ES UN MOCK)'
      and p_datos->>'mock_local' = 'true'),false))
    or nullif(settings->>'privacidad','') is null
    or nullif(settings->>'version_privacidad','') is null
    or settings->>'version_privacidad'='pendiente'
    or p_datos->>'consentimiento_version' is distinct from settings->>'version_privacidad'
    then raise exception 'Aviso de privacidad pendiente o consentimiento inválido'; end if;
  if t is null or t<=now() or minutos is null or minutos<10 or minutos>120
    or p_datos->>'lugar' is null or not (settings->'lugares' ? (p_datos->>'lugar'))
    or not (settings->'horarios' ? to_char(local_time,'HH24:MI'))
    or extract(second from local_time)<>0
    or not exists(select 1 from jsonb_array_elements_text(settings->'dias_abiertos') d
      where d::integer=extract(dow from local_time)::integer)
    then raise exception 'Fecha, lugar o duración inválidos'; end if;
  if p_datos->>'tipo' is null or p_datos->>'tipo' not in ('Compra','Venta a STACK')
    then raise exception 'Tipo de cita inválido'; end if;
  if exists(select 1 from public.citas a where coalesce(a.estado_cita,'Agendada') not in ('Cancelada','No asistió')
    and a.fecha_hora<t+make_interval(mins=>minutos)
    and a.fecha_hora+make_interval(mins=>a.duracion_minutos)>t)
    then raise exception 'Horario ocupado'; end if;
  if p_datos->>'tipo'='Compra' then
    if nullif(p_datos->>'inventario_id','') is null or nullif(p_datos->>'cliente_nombre','') is null
      or nullif(p_datos->>'cliente_whatsapp','') is null then raise exception 'Completa equipo y contacto'; end if;
  else
    if pago is null or pago not in ('Efectivo','Transferencia','Trade-In') then raise exception 'Preferencia de pago inválida'; end if;
    select * into q from public.cotizaciones_leads where id=(p_datos->>'cotizacion_id')::uuid for update;
    if q.id is null or q.vigencia_hasta is null or q.vigencia_hasta<=now()
      or q.estado_cotizacion is distinct from 'Pendiente' then raise exception 'Cotización no disponible o vencida'; end if;
    if (settings->'reglas'->q.equipo_familia->>'funcional'='true' and coalesce(q.especificaciones_declaradas->>'funcional','')<>'Sí')
      or (settings->'reglas'->q.equipo_familia->>'sin_bloqueo'='true' and q.especificaciones_declaradas->>'bloqueo' is distinct from 'No')
      or (settings->'reglas'->q.equipo_familia->>'sin_pantalla_rota'='true' and q.especificaciones_declaradas->>'pantalla_rota' is distinct from 'No')
      or (settings->'reglas'->q.equipo_familia->>'sin_piezas_cambiadas'='true' and q.especificaciones_declaradas->>'piezas_cambiadas' is distinct from 'No')
      or (coalesce((settings->'reglas'->q.equipo_familia->>'bateria_minima')::numeric,0)>0 and coalesce((q.especificaciones_declaradas->>'bateria')::numeric,-1)<(settings->'reglas'->q.equipo_familia->>'bateria_minima')::numeric)
      then raise exception 'El equipo no cumple las condiciones para solicitar una revisión'; end if;
    if pago='Trade-In' and nullif(p_datos->>'inventario_id','') is null then raise exception 'Selecciona el equipo de Trade-In'; end if;
    if (q.resultado_operacion='Aceptado' or q.trade_in_aprobado_en is not null) and (q.tipo_operacion is distinct from case when pago='Trade-In' then 'Trade-In' else 'Venta a STACK' end
      or (pago='Trade-In' and q.inventario_id is distinct from (p_datos->>'inventario_id')::uuid))
      then raise exception 'Cotización ya aceptada para revisión'; end if;
    update public.cotizaciones_leads set tipo_operacion=case when pago='Trade-In' then 'Trade-In' else 'Venta a STACK' end,
      inventario_id=case when pago='Trade-In' then (p_datos->>'inventario_id')::uuid else null end
      where id=q.id;
  end if;
  if p_datos->>'tipo'<>'Compra' and pago<>'Trade-In' and nullif(p_datos->>'inventario_id','') is not null
    then raise exception 'Preferencia de pago inválida'; end if;
  if nullif(p_datos->>'inventario_id','') is not null then
    select * into i from public.inventario where id=(p_datos->>'inventario_id')::uuid for update;
    if i.id is null or (not i.visible_catalogo and not coalesce(pago='Trade-In' and q.trade_in_aprobado_en is not null and q.inventario_id=i.id,false)) or (i.estado is distinct from 'Stock' and not coalesce(pago='Trade-In' and q.trade_in_aprobado_en is not null and q.inventario_id=i.id and i.estado='Apartado',false))
      then raise exception 'Equipo no disponible'; end if;
    if p_datos->>'tipo'='Compra' then
      update public.inventario set estado='Apartado' where id=i.id;
    end if;
  end if;
  insert into public.citas(cotizacion_id,inventario_id,fecha_hora,lugar,preferencia_recepcion_valor,estado_cita,
    tipo,cliente_nombre,cliente_whatsapp,ajuste_plaza,duracion_minutos,consentimiento_version)
  values(q.id,i.id,t,p_datos->>'lugar',pago,'Pendiente de confirmación',p_datos->>'tipo',
    case when q.id is not null then q.cliente_nombre else p_datos->>'cliente_nombre' end,
    case when q.id is not null then q.cliente_whatsapp else p_datos->>'cliente_whatsapp' end,
    case when p_datos->>'lugar'='Tienda STACK' then 0 else (settings->>'ajuste_plaza')::numeric end,
    minutos,p_datos->>'consentimiento_version') returning * into c;
  return to_jsonb(c)-'cliente_nombre'-'cliente_whatsapp';
end $$;

create or replace function public.guardar_cita_admin_stack(p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  anterior public.citas; c public.citas; q public.cotizaciones_leads; settings jsonb;
  t timestamptz; final_bloqueo timestamptz; local_time timestamp; bloque boolean; minutos integer;
  nombre text; telefono text; estado text; sitio text; motivo text;
begin
  perform pg_advisory_xact_lock(820260106);
  if nullif(p_datos->>'id','') is not null then
    select * into anterior from public.citas where id=(p_datos->>'id')::uuid for update;
    if anterior.id is null then raise exception 'Cita no encontrada'; end if;
  end if;
  select valor into settings from public.configuracion_stack where clave='principal';
  bloque:=case when anterior.id is not null then anterior.es_bloqueo else coalesce((p_datos->>'es_bloqueo')::boolean,false) end;
  t:=coalesce((p_datos->>'fecha_hora')::timestamptz,anterior.fecha_hora);
  estado:=coalesce(p_datos->>'estado_cita',anterior.estado_cita,'Agendada');
  if estado not in ('Pendiente de confirmación','Agendada','Asistió','No asistió','Cancelada','Completada') then raise exception 'Estado de cita inválido'; end if;
  if t is null or ((anterior.id is null or t is distinct from anterior.fecha_hora) and t<=now()) then raise exception 'Elige un horario futuro'; end if;
  if bloque then
    final_bloqueo:=coalesce((p_datos->>'fin_bloqueo')::timestamptz,anterior.fecha_hora+make_interval(mins=>anterior.duracion_minutos));
    if final_bloqueo is null or final_bloqueo<=t or extract(second from t)<>0 or extract(second from final_bloqueo)<>0 or extract(epoch from final_bloqueo-t)::integer%60<>0
      or (final_bloqueo at time zone 'America/Mexico_City')::date is distinct from (t at time zone 'America/Mexico_City')::date
      then raise exception 'Intervalo de agenda inválido'; end if;
    minutos:=extract(epoch from final_bloqueo-t)::integer/60;
    motivo:=coalesce(p_datos->>'motivo_bloqueo',anterior.motivo_bloqueo);
    if nullif(btrim(motivo),'') is null or length(motivo)>200 then raise exception 'Indica el motivo del bloqueo'; end if;
    sitio:='Agenda interna';
  else
    if anterior.cotizacion_id is not null or (anterior.id is null and nullif(p_datos->>'cotizacion_id','') is not null) then
      select * into q from public.cotizaciones_leads where id=coalesce(anterior.cotizacion_id,(p_datos->>'cotizacion_id')::uuid) for update;
      if q.id is null then raise exception 'Cotización no encontrada'; end if;
      if anterior.id is null and q.resultado_operacion is distinct from 'Aceptado' and not coalesce(q.tipo_operacion='Trade-In' and q.trade_in_aprobado_en is not null,false)
        then raise exception 'Acepta la recepción antes de agendar'; end if;
      if exists(select 1 from public.citas a where a.cotizacion_id=q.id and a.id is distinct from anterior.id
        and coalesce(a.estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada'))
        then raise exception 'Cotización con cita existente'; end if;
    end if;
    minutos:=coalesce(anterior.duracion_minutos,(settings->>'duracion_cita')::integer);
    sitio:=coalesce(p_datos->>'lugar',anterior.lugar);
    local_time:=t at time zone 'America/Mexico_City';
    if anterior.id is null or t is distinct from anterior.fecha_hora or sitio is distinct from anterior.lugar then
      if settings is null or sitio is null or not(settings->'lugares' ? sitio)
        or not(settings->'horarios' ? to_char(local_time,'HH24:MI')) or extract(second from local_time)<>0
        or not exists(select 1 from jsonb_array_elements_text(settings->'dias_abiertos') d where d::integer=extract(dow from local_time)::integer)
        then raise exception 'Fecha, lugar o duración inválidos'; end if;
    end if;
    nombre:=coalesce(p_datos->>'cliente_nombre',anterior.cliente_nombre,q.cliente_nombre);
    telefono:=coalesce(p_datos->>'cliente_whatsapp',anterior.cliente_whatsapp,q.cliente_whatsapp);
    if nullif(btrim(nombre),'') is null or length(nombre)>100 or telefono is null or telefono !~ '^\+?[0-9 ()-]+$'
      or length(regexp_replace(telefono,'[^0-9]','','g')) not between 10 and 15 then raise exception 'Revisa nombre y WhatsApp'; end if;
  end if;
  if anterior.id is null then
    insert into public.citas(fecha_hora,lugar,duracion_minutos,estado_cita,es_bloqueo,motivo_bloqueo,
      cotizacion_id,inventario_id,tipo,preferencia_recepcion_valor,cliente_nombre,cliente_whatsapp,ajuste_plaza)
    values(t,sitio,minutos,estado,bloque,motivo,q.id,q.inventario_id,case when q.id is not null then 'Venta a STACK' else null end,
      case when q.tipo_operacion='Trade-In' then 'Trade-In' else null end,btrim(nombre),telefono,
      case when sitio='Tienda STACK' or bloque then 0 else coalesce((settings->>'ajuste_plaza')::numeric,0) end) returning * into c;
  else
    update public.citas set fecha_hora=t,lugar=sitio,duracion_minutos=minutos,estado_cita=estado,motivo_bloqueo=motivo,
      cliente_nombre=btrim(nombre),cliente_whatsapp=telefono where id=anterior.id returning * into c;
  end if;
  if q.id is not null then update public.cotizaciones_leads set cliente_nombre=btrim(nombre),cliente_whatsapp=telefono where id=q.id; end if;
  return to_jsonb(c);
end $$;
revoke all on function public.guardar_cita_admin_stack(jsonb) from public,anon,authenticated;
grant execute on function public.guardar_cita_admin_stack(jsonb) to service_role;


create or replace function public.actualizar_intencion_cotizacion_stack(p_id uuid,p_tipo text,p_inventario_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; i public.inventario;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null or q.estado_cotizacion is distinct from 'Pendiente' or q.trade_in_aprobado_en is not null or q.resultado_operacion='Aceptado'
    or exists(select 1 from public.citas where cotizacion_id=p_id and coalesce(estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada'))
    then raise exception 'Cotización ya aceptada para revisión'; end if;
  if p_tipo is null or p_tipo not in ('Venta a STACK','Trade-In') then raise exception 'Tipo de cotización inválido'; end if;
  if p_tipo='Trade-In' and p_inventario_id is not null then
    select * into i from public.inventario where id=p_inventario_id for update;
    if i.id is null or i.estado is distinct from 'Stock' or not i.visible_catalogo then raise exception 'Equipo no disponible'; end if;
  end if;
  update public.cotizaciones_leads set tipo_operacion=p_tipo,inventario_id=case when p_tipo='Trade-In' then p_inventario_id else null end
    where id=q.id returning * into q;
  return jsonb_build_object('id',q.id,'tipo_operacion',q.tipo_operacion,'inventario_id',q.inventario_id);
end $$;
revoke all on function public.actualizar_intencion_cotizacion_stack(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.actualizar_intencion_cotizacion_stack(uuid,text,uuid) to service_role;

create or replace function public.guardar_revision_cotizacion_stack(p_id uuid,p_revision jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; c public.citas; i public.inventario; resultado text;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null then raise exception 'Cotización no encontrada'; end if;
  resultado:=coalesce(p_revision->>'resultado_operacion',q.resultado_operacion,'Pendiente');
  if resultado not in ('Pendiente','Aceptado','Compra concretada','Compra no concretada') then raise exception 'Resultado inválido'; end if;
  if resultado='Aceptado' then
    if q.tipo_operacion is null then raise exception 'Tipo de cotización inválido'; end if;
    select * into c from public.citas where cotizacion_id=q.id order by created_at desc limit 1 for update;
    if c.id is not null and c.estado_cita in ('Cancelada','No asistió','No_Show','cancelada')
      then raise exception 'Cita de Trade-In no disponible'; end if;
    if q.tipo_operacion='Trade-In' then
      if q.inventario_id is null then raise exception 'Trade-In pendiente no encontrado'; end if;
      if q.trade_in_aprobado_en is null then
        select * into i from public.inventario where id=q.inventario_id for update;
        if i.id is null or i.estado is distinct from 'Stock' then raise exception 'Equipo no disponible'; end if;
        update public.inventario set estado='Apartado' where id=i.id;
        q.trade_in_aprobado_en:=now();
      end if;
    end if;
  end if;
  update public.cotizaciones_leads set
    resultado_operacion=case when resultado='Aceptado' and q.tipo_operacion='Trade-In' then 'Pendiente' else resultado end,trade_in_aprobado_en=q.trade_in_aprobado_en,
    clasificacion_validada=case when p_revision ? 'clasificacion_validada' then nullif(p_revision->>'clasificacion_validada','') else q.clasificacion_validada end,
    monto_oferta_final=case when p_revision ? 'monto_oferta_final' then (p_revision->>'monto_oferta_final')::numeric else q.monto_oferta_final end,
    contrato_url=case when p_revision ? 'contrato_url' then p_revision->>'contrato_url' else q.contrato_url end,
    notas_revision=case when p_revision ? 'notas_revision' then p_revision->>'notas_revision' else q.notas_revision end
    where id=q.id returning * into q;
  return to_jsonb(q);
end $$;
revoke all on function public.guardar_revision_cotizacion_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.guardar_revision_cotizacion_stack(uuid,jsonb) to service_role;


notify pgrst, 'reload schema';
commit;

-- Seguimiento administrativo (26 octubre 2026)
-- Seguimiento administrativo: cierres con motivo y decisión transaccional del apartado.
alter table public.citas add column if not exists motivo_cierre text;
alter table public.citas add column if not exists seguimiento_cerrado_en timestamptz;
alter table public.citas add column if not exists decision_apartado text;
alter table public.cotizaciones_leads add column if not exists motivo_cierre text;
alter table public.cotizaciones_leads add column if not exists seguimiento_cerrado_en timestamptz;

create or replace function public.resolver_apartado_admin_stack(p_inventario_id uuid, p_cita_id uuid, p_cotizacion_id uuid, p_decision text)
returns void language plpgsql security definer set search_path='' as $$
declare i public.inventario;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into i from public.inventario where id=p_inventario_id and eliminado_en is null for update;
  if i.id is null or i.estado is distinct from 'Apartado' then return; end if;
  if p_decision is null or p_decision not in ('conservar','liberar') then raise exception 'Elige si quieres conservar o liberar el apartado.'; end if;
  if p_decision='liberar' then
    if exists(select 1 from public.citas c where c.inventario_id=i.id and c.id is distinct from p_cita_id
      and not coalesce(c.es_bloqueo,false) and c.seguimiento_cerrado_en is null
      and coalesce(c.estado_cita,'Agendada') not in ('Cancelada','cancelada','No asistió','No_Show','Completada'))
      or exists(select 1 from public.cotizaciones_leads q where q.inventario_id=i.id and q.id is distinct from p_cotizacion_id
        and coalesce(q.resultado_operacion,'Pendiente') not in ('Compra concretada','Compra no concretada')
        and coalesce(q.estado_cotizacion,'Pendiente')<>'Rechazada' and (q.trade_in_aprobado_en is not null or q.resultado_operacion='Aceptado'))
      then raise exception 'El equipo tiene otro compromiso. Conserva el apartado y revisa las otras operaciones.'; end if;
    update public.inventario set estado='Stock' where id=i.id;
  end if;
end $$;
revoke all on function public.resolver_apartado_admin_stack(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.resolver_apartado_admin_stack(uuid,uuid,uuid,text) to service_role;

create or replace function public.cerrar_cotizacion_admin_stack(p_id uuid,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; motivo text;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null then raise exception 'Cotización no encontrada.'; end if;
  if q.resultado_operacion='Compra concretada' then raise exception 'Esta compra ya está concretada. Revisa su resultado antes de cerrarla.'; end if;
  motivo:=btrim(p_datos->>'motivo_cierre');
  if nullif(motivo,'') is null or length(motivo)>500 then raise exception 'Escribe un motivo de cierre de hasta 500 caracteres.'; end if;
  update public.citas set estado_cita=case when estado_cita in ('Asistió','Completada') then 'Completada'
    when estado_cita in ('No asistió','No_Show') then 'No asistió' else 'Cancelada' end,
    motivo_cierre=motivo,seguimiento_cerrado_en=now(),decision_apartado=p_datos->>'decision_apartado'
    where cotizacion_id=q.id and not coalesce(es_bloqueo,false);
  perform public.resolver_apartado_admin_stack(q.inventario_id,null,q.id,p_datos->>'decision_apartado');
  update public.cotizaciones_leads set resultado_operacion='Compra no concretada',motivo_cierre=motivo,seguimiento_cerrado_en=now()
    where id=q.id returning * into q;
  return to_jsonb(q);
end $$;
revoke all on function public.cerrar_cotizacion_admin_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cerrar_cotizacion_admin_stack(uuid,jsonb) to service_role;

create or replace function public.guardar_cita_admin_stack(p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  anterior public.citas; c public.citas; q public.cotizaciones_leads; settings jsonb;
  t timestamptz; final_bloqueo timestamptz; local_time timestamp; bloque boolean; minutos integer;
  nombre text; telefono text; estado text; sitio text; motivo text; cerrar boolean; razon_cierre text;
begin
  perform pg_advisory_xact_lock(820260106);
  if nullif(p_datos->>'id','') is not null then
    select * into anterior from public.citas where id=(p_datos->>'id')::uuid for update;
    if anterior.id is null then raise exception 'Cita no encontrada'; end if;
  end if;
  cerrar:=coalesce((p_datos->>'cerrar_operacion')::boolean,false);
  if cerrar and (anterior.id is null or coalesce(anterior.es_bloqueo,false)) then raise exception 'Selecciona una cita de cliente para cerrar.'; end if;
  if anterior.seguimiento_cerrado_en is not null and not cerrar and coalesce(p_datos->>'estado_cita',anterior.estado_cita) not in ('Cancelada','No asistió','Completada') then raise exception 'Esta operación ya está cerrada. Crea una nueva solicitud para continuar.'; end if;
  select valor into settings from public.configuracion_stack where clave='principal';
  bloque:=case when anterior.id is not null then anterior.es_bloqueo else coalesce((p_datos->>'es_bloqueo')::boolean,false) end;
  t:=coalesce((p_datos->>'fecha_hora')::timestamptz,anterior.fecha_hora);
  estado:=coalesce(p_datos->>'estado_cita',anterior.estado_cita,'Agendada');
  if cerrar then estado:=case when anterior.estado_cita in ('Asistió','Completada') then 'Completada' when anterior.estado_cita in ('No asistió','No_Show') then 'No asistió' else 'Cancelada' end; end if;
  if estado not in ('Pendiente de confirmación','Agendada','Asistió','No asistió','Cancelada','Completada') then raise exception 'Estado de cita inválido'; end if;
  if t is null or ((anterior.id is null or t is distinct from anterior.fecha_hora) and t<=now()) then raise exception 'Elige un horario futuro'; end if;
  if bloque then
    final_bloqueo:=coalesce((p_datos->>'fin_bloqueo')::timestamptz,anterior.fecha_hora+make_interval(mins=>anterior.duracion_minutos));
    if final_bloqueo is null or final_bloqueo<=t or extract(second from t)<>0 or extract(second from final_bloqueo)<>0 or extract(epoch from final_bloqueo-t)::integer%60<>0
      or (final_bloqueo at time zone 'America/Mexico_City')::date is distinct from (t at time zone 'America/Mexico_City')::date
      then raise exception 'Intervalo de agenda inválido'; end if;
    minutos:=extract(epoch from final_bloqueo-t)::integer/60;
    motivo:=coalesce(p_datos->>'motivo_bloqueo',anterior.motivo_bloqueo);
    if nullif(btrim(motivo),'') is null or length(motivo)>200 then raise exception 'Indica el motivo del bloqueo'; end if;
    sitio:='Agenda interna';
  else
    if anterior.cotizacion_id is not null or (anterior.id is null and nullif(p_datos->>'cotizacion_id','') is not null) then
      select * into q from public.cotizaciones_leads where id=coalesce(anterior.cotizacion_id,(p_datos->>'cotizacion_id')::uuid) for update;
      if q.id is null then raise exception 'Cotización no encontrada'; end if;
      if anterior.id is null and q.resultado_operacion is distinct from 'Aceptado' and not coalesce(q.tipo_operacion='Trade-In' and q.trade_in_aprobado_en is not null,false)
        then raise exception 'Acepta la recepción antes de agendar'; end if;
      if exists(select 1 from public.citas a where a.cotizacion_id=q.id and a.id is distinct from anterior.id
        and coalesce(a.estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada'))
        then raise exception 'Cotización con cita existente'; end if;
    end if;
    minutos:=coalesce(anterior.duracion_minutos,(settings->>'duracion_cita')::integer);
    sitio:=coalesce(p_datos->>'lugar',anterior.lugar);
    local_time:=t at time zone 'America/Mexico_City';
    if anterior.id is null or t is distinct from anterior.fecha_hora or sitio is distinct from anterior.lugar then
      if settings is null or sitio is null or not(settings->'lugares' ? sitio)
        or not(settings->'horarios' ? to_char(local_time,'HH24:MI')) or extract(second from local_time)<>0
        or not exists(select 1 from jsonb_array_elements_text(settings->'dias_abiertos') d where d::integer=extract(dow from local_time)::integer)
        then raise exception 'Fecha, lugar o duración inválidos'; end if;
    end if;
    nombre:=coalesce(p_datos->>'cliente_nombre',anterior.cliente_nombre,q.cliente_nombre);
    telefono:=coalesce(p_datos->>'cliente_whatsapp',anterior.cliente_whatsapp,q.cliente_whatsapp);
    if nullif(btrim(nombre),'') is null or length(nombre)>100 or telefono is null or telefono !~ '^\+?[0-9 ()-]+$'
      or length(regexp_replace(telefono,'[^0-9]','','g')) not between 10 and 15 then raise exception 'Revisa nombre y WhatsApp'; end if;
  end if;
  if anterior.id is null then
    insert into public.citas(fecha_hora,lugar,duracion_minutos,estado_cita,es_bloqueo,motivo_bloqueo,
      cotizacion_id,inventario_id,tipo,preferencia_recepcion_valor,cliente_nombre,cliente_whatsapp,ajuste_plaza)
    values(t,sitio,minutos,estado,bloque,motivo,q.id,q.inventario_id,case when q.id is not null then 'Venta a STACK' else null end,
      case when q.tipo_operacion='Trade-In' then 'Trade-In' else null end,btrim(nombre),telefono,
      case when sitio='Tienda STACK' or bloque then 0 else coalesce((settings->>'ajuste_plaza')::numeric,0) end) returning * into c;
  else
    update public.citas set fecha_hora=t,lugar=sitio,duracion_minutos=minutos,estado_cita=estado,motivo_bloqueo=motivo,
      cliente_nombre=btrim(nombre),cliente_whatsapp=telefono where id=anterior.id returning * into c;
  end if;
  if q.id is not null then update public.cotizaciones_leads set cliente_nombre=btrim(nombre),cliente_whatsapp=telefono where id=q.id; end if;
  if cerrar then
    razon_cierre:=btrim(p_datos->>'motivo_cierre');
    if nullif(razon_cierre,'') is null or length(razon_cierre)>500 then raise exception 'Escribe un motivo de cierre de hasta 500 caracteres.'; end if;
    if c.cotizacion_id is not null then
      perform public.cerrar_cotizacion_admin_stack(c.cotizacion_id,p_datos);
    else
      perform public.resolver_apartado_admin_stack(c.inventario_id,c.id,null,p_datos->>'decision_apartado');
      update public.citas set motivo_cierre=razon_cierre,seguimiento_cerrado_en=now() where id=c.id;
    end if;
  elsif not bloque and estado in ('Cancelada','No asistió') then
    perform public.resolver_apartado_admin_stack(c.inventario_id,c.id,c.cotizacion_id,p_datos->>'decision_apartado');
  end if;
  if p_datos ? 'decision_apartado' then update public.citas set decision_apartado=p_datos->>'decision_apartado' where id=c.id; end if;
  select * into c from public.citas where id=c.id;
  return to_jsonb(c);
end $$;
revoke all on function public.guardar_cita_admin_stack(jsonb) from public,anon,authenticated;
grant execute on function public.guardar_cita_admin_stack(jsonb) to service_role;

-- New API entry point fails before any write if the migration has not been applied.
create or replace function public.atender_cita_admin_stack(p_datos jsonb)
returns jsonb language sql security definer set search_path='' as $$
  select public.guardar_cita_admin_stack(p_datos);
$$;
revoke all on function public.atender_cita_admin_stack(jsonb) from public,anon,authenticated;
grant execute on function public.atender_cita_admin_stack(jsonb) to service_role;

-- Solicitud completa del cliente (tanda 2)
-- Una solicitud completa guarda cotización y cita juntas, o no guarda ninguna.
alter table public.citas add column if not exists solicitud_publica_id uuid;
alter table public.citas add column if not exists solicitud_publica_hash text;
create unique index if not exists citas_solicitud_publica_id_key on public.citas(solicitud_publica_id) where solicitud_publica_id is not null;

create or replace function public.enviar_solicitud_cliente_stack(p_datos jsonb,p_cotizacion jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.citas; q public.cotizaciones_leads; resultado jsonb; solicitud uuid;
begin
  perform pg_advisory_xact_lock(820260106);
  solicitud:=(p_datos->>'solicitud_publica_id')::uuid;
  if solicitud is null or p_datos->>'solicitud_publica_hash' is null or p_datos->>'solicitud_publica_hash' !~ '^[a-f0-9]{64}$' then raise exception 'Solicitud incompleta'; end if;
  select * into c from public.citas where solicitud_publica_id=solicitud for update;
  if c.id is not null then
    if c.solicitud_publica_hash is distinct from p_datos->>'solicitud_publica_hash' then raise exception 'La solicitud ya fue enviada. Consulta su enlace privado.'; end if;
    return to_jsonb(c)-'cliente_nombre'-'cliente_whatsapp'-'solicitud_publica_hash';
  end if;
  if p_datos->>'tipo'<>'Compra' then
    if p_cotizacion is null or nullif(p_cotizacion->>'equipo_modelo','') is null then raise exception 'Solicitud incompleta'; end if;
    if (p_cotizacion->>'monto_oferta_preliminar')::numeric is distinct from (p_datos->>'monto_visto')::numeric then raise exception 'La oferta se actualizó. Revisa el estimado antes de enviar.'; end if;
    insert into public.cotizaciones_leads(cliente_nombre,cliente_whatsapp,equipo_marca,equipo_familia,equipo_modelo,
      clasificacion_declarada,especificaciones_declaradas,accesorios_declarados,monto_oferta_preliminar,
      tipo_operacion,estado_cotizacion,fecha_creacion,vigencia_hasta,consentimiento_fecha,consentimiento_version)
    values(p_cotizacion->>'cliente_nombre',p_cotizacion->>'cliente_whatsapp',p_cotizacion->>'equipo_marca',p_cotizacion->>'equipo_familia',p_cotizacion->>'equipo_modelo',
      p_cotizacion->>'clasificacion_declarada',p_cotizacion->'especificaciones_declaradas',p_cotizacion->>'accesorios_declarados',(p_cotizacion->>'monto_oferta_preliminar')::numeric,
      p_cotizacion->>'tipo_operacion','Pendiente',now(),now()+interval '24 hours',now(),p_cotizacion->>'consentimiento_version') returning * into q;
  end if;
  resultado:=public.reservar_cita_stack((p_datos-'solicitud_publica_id'-'solicitud_publica_hash')||jsonb_build_object('cotizacion_id',q.id));
  update public.citas set solicitud_publica_id=solicitud,solicitud_publica_hash=p_datos->>'solicitud_publica_hash'
    where id=(resultado->>'id')::uuid returning * into c;
  return to_jsonb(c)-'cliente_nombre'-'cliente_whatsapp'-'solicitud_publica_hash';
end $$;
revoke all on function public.enviar_solicitud_cliente_stack(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.enviar_solicitud_cliente_stack(jsonb,jsonb) to service_role;

-- STACK: catálogo y operaciones 2026-10-29
begin;
create table if not exists public.catalogo_precios (
  box_id text primary key, marca text not null, modelo text not null, modelo_base text not null default '', categoria text not null, familia text not null,
  capacidad text not null default '', clasificacion text not null default '',
  precio_referencia numeric not null check(precio_referencia>0), precio_vale numeric not null check(precio_vale>=0),
  precio_venta_estimado numeric not null check(precio_venta_estimado>=0), fecha_extraccion text not null,
  requiere_revision boolean not null default true, ultima_actualizacion timestamptz not null default now()
);
create index if not exists catalogo_precios_modelo on public.catalogo_precios(modelo_base);
create index if not exists catalogo_precios_familia on public.catalogo_precios(familia,box_id);
alter table public.catalogo_precios enable row level security;
revoke all on public.catalogo_precios from public,anon,authenticated;
grant all on public.catalogo_precios to service_role;
alter table public.cotizaciones_leads add column if not exists inventario_recibido_id uuid references public.inventario(id);
alter table public.cotizaciones_leads add column if not exists cierre_operacion jsonb;
create table if not exists public.historial_operaciones (
  id uuid primary key default gen_random_uuid(), entidad_id uuid not null, tipo text not null,
  antes jsonb, despues jsonb, motivo text not null, fecha timestamptz not null default now()
);
alter table public.historial_operaciones enable row level security;
revoke all on public.historial_operaciones from public,anon,authenticated;
grant select,insert on public.historial_operaciones to service_role;

create or replace function public.importar_catalogo_stack(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare n integer; nuevos integer;
begin
  perform pg_advisory_xact_lock(820260129);
  if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows) not between 1 and 1000 then raise exception 'Lote inválido'; end if;
  if exists(select 1 from jsonb_array_elements(p_rows) r where nullif(r->>'box_id','') is null or nullif(r->>'modelo','') is null or (r->>'precio_referencia')::numeric<=0) then raise exception 'Referencia inválida'; end if;
  select count(*) into nuevos from jsonb_array_elements(p_rows) r where not exists(select 1 from public.catalogo_precios p where p.box_id=r->>'box_id');
  insert into public.historial_operaciones(entidad_id,tipo,antes,despues,motivo)
    select gen_random_uuid(),'actualizacion_precio',to_jsonb(p),r,'Importación STACK_MASTER' from jsonb_array_elements(p_rows) r join public.catalogo_precios p on p.box_id=r->>'box_id'
    where to_jsonb(p)-'ultima_actualizacion' is distinct from r;
  insert into public.catalogo_precios(box_id,marca,modelo,modelo_base,categoria,familia,capacidad,clasificacion,precio_referencia,precio_vale,precio_venta_estimado,fecha_extraccion,requiere_revision)
    select r->>'box_id',r->>'marca',r->>'modelo',r->>'modelo_base',r->>'categoria',r->>'familia',r->>'capacidad',r->>'clasificacion',(r->>'precio_referencia')::numeric,(r->>'precio_vale')::numeric,(r->>'precio_venta_estimado')::numeric,r->>'fecha_extraccion',(r->>'requiere_revision')::boolean from jsonb_array_elements(p_rows) r
    on conflict(box_id) do update set marca=excluded.marca,modelo=excluded.modelo,modelo_base=excluded.modelo_base,categoria=excluded.categoria,familia=excluded.familia,capacidad=excluded.capacidad,clasificacion=excluded.clasificacion,precio_referencia=excluded.precio_referencia,precio_vale=excluded.precio_vale,precio_venta_estimado=excluded.precio_venta_estimado,fecha_extraccion=excluded.fecha_extraccion,requiere_revision=excluded.requiere_revision,ultima_actualizacion=now();
  get diagnostics n=row_count;
  return jsonb_build_object('count',n,'nuevos',nuevos,'actualizados',n-nuevos);
end $$;
revoke all on function public.importar_catalogo_stack(jsonb) from public,anon,authenticated;
grant execute on function public.importar_catalogo_stack(jsonb) to service_role;

create or replace function public.concretar_operacion_stack(p_id uuid,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; c public.citas; i public.inventario; recibido public.inventario; settings jsonb;
  ajuste numeric; credito numeric; bono numeric; precio numeric:=0; diferencia numeric:=0;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null then raise exception 'Cotización no encontrada'; end if;
  if q.resultado_operacion='Compra concretada' and q.inventario_recibido_id is not null then return to_jsonb(q); end if;
  if q.resultado_operacion in ('Compra concretada','Compra no concretada') then raise exception 'Esta operación ya está cerrada'; end if;
  if q.especificaciones_declaradas is distinct from p_datos->'revision_esperada' or q.monto_oferta_final is distinct from (p_datos->>'monto_esperado')::numeric then raise exception 'La revisión cambió. Actualiza la pantalla'; end if;
  if q.monto_oferta_final is null or q.monto_oferta_final<=0 or q.clasificacion_validada not in ('A','B','C') then raise exception 'Valida la revisión y oferta final'; end if;
  select * into c from public.citas where cotizacion_id=q.id and estado_cita='Asistió' order by fecha_hora desc limit 1 for update;
  if c.id is null then raise exception 'Registra la asistencia antes de concretar'; end if;
  select valor into settings from public.configuracion_stack where clave='principal' for update;
  ajuste:=coalesce(c.ajuste_plaza,0);credito:=q.monto_oferta_final-ajuste;bono:=0;
  if q.tipo_operacion='Trade-In' then
    if q.trade_in_aprobado_en is null then raise exception 'Autoriza el Trade-In'; end if;
    select * into i from public.inventario where id=q.inventario_id for update;
    if i.id is null or i.eliminado_en is not null or i.estado<>'Apartado' then raise exception 'Equipo no disponible'; end if;
    if exists(select 1 from public.cotizaciones_leads otro where otro.id<>q.id and otro.inventario_id=i.id and otro.trade_in_aprobado_en is not null and coalesce(otro.resultado_operacion,'Pendiente') not in ('Compra concretada','Compra no concretada')) then raise exception 'El equipo tiene otro compromiso'; end if;
    bono:=round(credito*coalesce((settings->>'bonificacion_trade_in')::numeric,0)/100,2);precio:=i.precio_publicacion;
    credito:=credito+bono;diferencia:=precio-credito;
    if i.costo is null or i.fecha_compra is null then raise exception 'Completa el costo y fecha del equipo entregado'; end if;
  end if;
  if credito<=0 or credito is distinct from (p_datos->>'credit')::numeric or precio is distinct from (p_datos->>'price')::numeric or diferencia is distinct from (p_datos->>'difference')::numeric or (p_datos->>'precio_publicacion')::numeric<=0 or p_datos->>'forma_pago' not in ('Efectivo','Transferencia','Trade-In') then raise exception 'Los importes cambiaron. Revisa el cierre'; end if;
  insert into public.inventario(marca,familia,modelo,clasificacion,especificaciones,estado,visible_catalogo,costo,fecha_compra,precio_publicacion,proveedor_origen,forma_pago_compra,origen,imagenes,accesorios_incluidos,bateria_porcentaje,bateria_ciclos)
    values(q.equipo_marca,q.equipo_familia,q.equipo_modelo,q.clasificacion_validada,q.especificaciones_declaradas,'Stock',false,credito,current_date,(p_datos->>'precio_publicacion')::numeric,q.cliente_nombre,case when q.tipo_operacion='Trade-In' then 'Trade-In' else p_datos->>'forma_pago' end,'Cotización '||q.id,array[]::text[],jsonb_build_array(q.especificaciones_declaradas->'_revision_presencial'->>'accesorios'),(q.especificaciones_declaradas->'_revision_presencial'->>'bateria')::numeric,(q.especificaciones_declaradas->'_revision_presencial'->>'ciclos')::integer) returning * into recibido;
  if q.tipo_operacion='Trade-In' then
    update public.inventario set estado='Vendido',precio_final_venta=precio,fecha_venta=now(),comprador=q.cliente_nombre,forma_pago_venta='Trade-In' where id=i.id;
    insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(i.id,'venta_trade_in',to_jsonb(i),'Cierre de cotización '||q.id);
  end if;
  insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(q.id,'compra_concretada',to_jsonb(q),'Recepción de inventario '||recibido.id);
  update public.cotizaciones_leads set resultado_operacion='Compra concretada',inventario_recibido_id=recibido.id,seguimiento_cerrado_en=now(),cierre_operacion=jsonb_build_object('base',q.monto_oferta_final,'adjustment',ajuste,'bonus',bono,'credit',credito,'price',precio,'difference',diferencia,'payment',p_datos->>'forma_pago','fecha',now()) where id=q.id returning * into q;
  update public.citas set estado_cita='Completada',seguimiento_cerrado_en=now() where cotizacion_id=q.id and estado_cita not in ('Cancelada','No asistió');
  return to_jsonb(q);
end $$;
revoke all on function public.concretar_operacion_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.concretar_operacion_stack(uuid,jsonb) to service_role;

create or replace function public.anular_venta_stack(p_id uuid,p_motivo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i public.inventario;
begin
  perform pg_advisory_xact_lock(820260106);
  if nullif(btrim(p_motivo),'') is null or length(p_motivo)>500 then raise exception 'Escribe un motivo'; end if;
  select * into i from public.inventario where id=p_id for update;
  if i.id is null or i.estado<>'Vendido' or i.eliminado_en is not null then raise exception 'Selecciona una venta vigente'; end if;
  if exists(select 1 from public.cotizaciones_leads q where q.inventario_id=i.id and q.resultado_operacion='Compra concretada') then raise exception 'Esta venta pertenece a un Trade-In. Revisa la operación completa antes de anular'; end if;
  insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(i.id,'anulacion_venta',to_jsonb(i),btrim(p_motivo));
  update public.inventario set estado='Stock',precio_final_venta=null,fecha_venta=null,comprador=null,forma_pago_venta=null,utilidad_calculada=null,margen_calculado=null,dias_en_inventario=null where id=i.id returning * into i;
  return to_jsonb(i);
end $$;
revoke all on function public.anular_venta_stack(uuid,text) from public,anon,authenticated;
grant execute on function public.anular_venta_stack(uuid,text) to service_role;
create or replace function public.registrar_venta_stack(p_id uuid,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i public.inventario; c public.citas;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into i from public.inventario where id=p_id for update;
  if i.id is null or i.eliminado_en is not null or i.estado not in ('Stock','Apartado') then raise exception 'Equipo no disponible'; end if;
  if i.costo is null or i.fecha_compra is null or (p_datos->>'precio_final_venta')::numeric<=0 or nullif(btrim(p_datos->>'comprador'),'') is null or p_datos->>'forma_pago_venta' not in ('Efectivo','Transferencia','Trade-In') or (p_datos->>'fecha_venta')::timestamptz is null then raise exception 'Completa los datos de compra y venta'; end if;
  if exists(select 1 from public.cotizaciones_leads q where q.inventario_id=i.id and q.trade_in_aprobado_en is not null and coalesce(q.resultado_operacion,'Pendiente') not in ('Compra concretada','Compra no concretada')) then raise exception 'El producto está comprometido en un Trade-In'; end if;
  if nullif(p_datos->>'cita_id','') is not null then
    select * into c from public.citas where id=(p_datos->>'cita_id')::uuid for update;
    if c.id is null or c.tipo is distinct from 'Compra' or c.inventario_id is distinct from i.id or c.estado_cita is distinct from 'Asistió' or c.cotizacion_id is not null then raise exception 'Selecciona una visita de compra con asistencia registrada'; end if;
  end if;
  insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(i.id,'venta_registrada',to_jsonb(i),'Venta registrada desde el panel');
  update public.inventario set estado='Vendido',precio_final_venta=(p_datos->>'precio_final_venta')::numeric,comprador=p_datos->>'comprador',forma_pago_venta=p_datos->>'forma_pago_venta',fecha_venta=(p_datos->>'fecha_venta')::timestamptz where id=i.id returning * into i;
  if c.id is not null then update public.citas set estado_cita='Completada',seguimiento_cerrado_en=now() where id=c.id; end if;
  return to_jsonb(i);
end $$;
revoke all on function public.registrar_venta_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.registrar_venta_stack(uuid,jsonb) to service_role;

create or replace function public.resumen_catalogo_stack(p_ids jsonb)
returns jsonb language sql security definer set search_path='' as $$
  select jsonb_build_object('nuevos',count(*) filter(where p.box_id is null),'actualizados',count(*) filter(where p.box_id is not null))
  from jsonb_array_elements_text(p_ids) ids(value) left join public.catalogo_precios p on p.box_id=ids.value;
$$;
revoke all on function public.resumen_catalogo_stack(jsonb) from public,anon,authenticated;
grant execute on function public.resumen_catalogo_stack(jsonb) to service_role;
alter table public.citas add column if not exists motivo_estado text;
create or replace function public.atender_cita_admin_stack(p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare anterior public.citas; resultado jsonb;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into anterior from public.citas where id=(p_datos->>'id')::uuid for update;
  resultado:=public.guardar_cita_admin_stack(p_datos);
  if p_datos ? 'motivo_estado' then update public.citas set motivo_estado=p_datos->>'motivo_estado' where id=anterior.id; end if;
  if anterior.id is not null and anterior.estado_cita is distinct from resultado->>'estado_cita' then
    insert into public.historial_operaciones(entidad_id,tipo,antes,despues,motivo) values(anterior.id,'estado_cita',to_jsonb(anterior),resultado,coalesce(nullif(btrim(p_datos->>'motivo_estado'),''),nullif(btrim(p_datos->>'motivo_cierre'),''),'Actualización de estado desde el panel'));
  end if;
  return resultado;
end $$;
revoke all on function public.atender_cita_admin_stack(jsonb) from public,anon,authenticated;
grant execute on function public.atender_cita_admin_stack(jsonb) to service_role;
notify pgrst,'reload schema';
commit;

-- STACK: aceptación y visita en una sola gestión
begin;
create or replace function public.gestionar_solicitud_admin_stack(p_id uuid,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; c public.citas; saved jsonb; datos jsonb;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null or q.resultado_operacion in ('Compra concretada','Compra no concretada') then
    raise exception 'Esta solicitud ya no se puede modificar.';
  end if;
  if nullif(p_datos->>'id','') is not null then
    select * into c from public.citas where id=(p_datos->>'id')::uuid and cotizacion_id=q.id for update;
    if c.id is null then raise exception 'La visita no pertenece a esta solicitud.'; end if;
  else
    select * into c from public.citas where cotizacion_id=q.id order by fecha_hora desc limit 1 for update;
  end if;
  if p_datos->>'estado_cita' in ('Agendada','Asistió') then
    perform public.guardar_revision_cotizacion_stack(q.id,'{"resultado_operacion":"Aceptado"}'::jsonb);
  end if;
  datos:=p_datos||jsonb_build_object('id',c.id,'cotizacion_id',q.id);
  saved:=public.atender_cita_admin_stack(datos);
  select * into q from public.cotizaciones_leads where id=p_id;
  return jsonb_build_object('cotizacion',to_jsonb(q),'cita',saved);
end $$;
revoke all on function public.gestionar_solicitud_admin_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.gestionar_solicitud_admin_stack(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;

-- Venta desde la solicitud (20261029020000)
create or replace function public.concretar_operacion_stack(p_id uuid,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; c public.citas; i public.inventario; recibido public.inventario; settings jsonb;
  ajuste numeric; credito numeric; bono numeric; precio numeric:=0; diferencia numeric:=0;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null then raise exception 'Cotización no encontrada'; end if;
  if q.resultado_operacion='Compra concretada' and q.inventario_recibido_id is not null then return to_jsonb(q); end if;
  if q.resultado_operacion in ('Compra concretada','Compra no concretada') then raise exception 'Esta operación ya está cerrada'; end if;
  if q.especificaciones_declaradas is distinct from p_datos->'revision_esperada' or q.monto_oferta_final is distinct from (p_datos->>'monto_esperado')::numeric then raise exception 'La revisión cambió. Actualiza la pantalla'; end if;
  if q.monto_oferta_final is null or q.monto_oferta_final<=0 or q.clasificacion_validada not in ('A','B','C') then raise exception 'Valida la revisión y oferta final'; end if;
  select * into c from public.citas where cotizacion_id=q.id and estado_cita='Asistió' order by fecha_hora desc limit 1 for update;
  if c.id is null then raise exception 'Registra la asistencia antes de concretar'; end if;
  select valor into settings from public.configuracion_stack where clave='principal' for update;
  ajuste:=coalesce(c.ajuste_plaza,0);credito:=q.monto_oferta_final-ajuste;bono:=0;
  if q.tipo_operacion='Trade-In' then
    if q.trade_in_aprobado_en is null then raise exception 'Autoriza el Trade-In'; end if;
    select * into i from public.inventario where id=q.inventario_id for update;
    if i.id is null or i.eliminado_en is not null or i.estado<>'Apartado' then raise exception 'Equipo no disponible'; end if;
    if exists(select 1 from public.cotizaciones_leads otro where otro.id<>q.id and otro.inventario_id=i.id and otro.trade_in_aprobado_en is not null and coalesce(otro.resultado_operacion,'Pendiente') not in ('Compra concretada','Compra no concretada')) then raise exception 'El equipo tiene otro compromiso'; end if;
    bono:=round(credito*coalesce((settings->>'bonificacion_trade_in')::numeric,0)/100,2);precio:=coalesce((p_datos->>'precio_final_venta')::numeric,i.precio_publicacion);
    if precio is null or precio<=0 then raise exception 'Revisa el precio final de venta'; end if;
    credito:=credito+bono;diferencia:=precio-credito;
    if i.costo is null or i.fecha_compra is null then raise exception 'Completa el costo y fecha del equipo entregado'; end if;
  end if;
  if credito<=0 or credito is distinct from (p_datos->>'credit')::numeric or precio is distinct from (p_datos->>'price')::numeric or diferencia is distinct from (p_datos->>'difference')::numeric or (p_datos->>'precio_publicacion')::numeric<=0 or p_datos->>'forma_pago' not in ('Efectivo','Transferencia','Trade-In') then raise exception 'Los importes cambiaron. Revisa el cierre'; end if;
  if p_datos->>'fecha_venta' is not null and ((p_datos->>'fecha_venta')::timestamptz at time zone 'America/Mexico_City')::date>(now() at time zone 'America/Mexico_City')::date then raise exception 'Revisa la fecha de venta'; end if;
  insert into public.inventario(marca,familia,modelo,clasificacion,especificaciones,estado,visible_catalogo,costo,fecha_compra,precio_publicacion,proveedor_origen,forma_pago_compra,origen,imagenes,accesorios_incluidos,bateria_porcentaje,bateria_ciclos)
    values(q.equipo_marca,q.equipo_familia,q.equipo_modelo,q.clasificacion_validada,q.especificaciones_declaradas,'Stock',false,credito,current_date,(p_datos->>'precio_publicacion')::numeric,q.cliente_nombre,case when q.tipo_operacion='Trade-In' then 'Trade-In' else p_datos->>'forma_pago' end,'Cotización '||q.id,array[]::text[],jsonb_build_array(q.especificaciones_declaradas->'_revision_presencial'->>'accesorios'),(q.especificaciones_declaradas->'_revision_presencial'->>'bateria')::numeric,(q.especificaciones_declaradas->'_revision_presencial'->>'ciclos')::integer) returning * into recibido;
  if q.tipo_operacion='Trade-In' then
    update public.inventario set estado='Vendido',precio_final_venta=precio,fecha_venta=coalesce((p_datos->>'fecha_venta')::timestamptz,now()),comprador=coalesce(nullif(btrim(p_datos->>'comprador'),''),q.cliente_nombre),forma_pago_venta='Trade-In' where id=i.id;
    insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(i.id,'venta_trade_in',to_jsonb(i),'Cierre de cotización '||q.id);
  end if;
  insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(q.id,'compra_concretada',to_jsonb(q),'Recepción de inventario '||recibido.id);
  update public.cotizaciones_leads set resultado_operacion='Compra concretada',inventario_recibido_id=recibido.id,seguimiento_cerrado_en=now(),cierre_operacion=jsonb_build_object('base',q.monto_oferta_final,'adjustment',ajuste,'bonus',bono,'credit',credito,'price',precio,'difference',diferencia,'payment',p_datos->>'forma_pago','fecha',now()) where id=q.id returning * into q;
  update public.citas set estado_cita='Completada',seguimiento_cerrado_en=now() where cotizacion_id=q.id and estado_cita not in ('Cancelada','No asistió');
  return to_jsonb(q);
end $$;
revoke all on function public.concretar_operacion_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.concretar_operacion_stack(uuid,jsonb) to service_role;

-- Operaciones sin asistencia obligatoria (20261029030000)
-- La asistencia es independiente del registro financiero: compra, venta y Trade-In.
begin;
create or replace function public.concretar_operacion_stack(p_id uuid,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; c public.citas; i public.inventario; recibido public.inventario; settings jsonb;
  ajuste numeric; credito numeric; bono numeric; precio numeric:=0; diferencia numeric:=0;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null then raise exception 'Cotización no encontrada'; end if;
  if q.resultado_operacion='Compra concretada' and q.inventario_recibido_id is not null then return to_jsonb(q); end if;
  if q.resultado_operacion in ('Compra concretada','Compra no concretada') then raise exception 'Esta operación ya está cerrada'; end if;
  if q.especificaciones_declaradas is distinct from p_datos->'revision_esperada' or q.monto_oferta_final is distinct from (p_datos->>'monto_esperado')::numeric then raise exception 'La revisión cambió. Actualiza la pantalla'; end if;
  if q.monto_oferta_final is null or q.monto_oferta_final<=0 or q.clasificacion_validada not in ('A','B','C') then raise exception 'Valida la revisión y oferta final'; end if;
  select * into c from public.citas where cotizacion_id=q.id and not coalesce(es_bloqueo,false) and seguimiento_cerrado_en is null
    and coalesce(estado_cita,'Pendiente de confirmación') not in ('Cancelada','cancelada','No asistió','No_Show','Completada')
    order by fecha_hora desc,id desc limit 1 for update;
  select valor into settings from public.configuracion_stack where clave='principal' for update;
  ajuste:=coalesce(c.ajuste_plaza,case when c.id is not null and c.lugar<>'Tienda STACK' then coalesce((settings->>'ajuste_plaza')::numeric,0) else 0 end);credito:=q.monto_oferta_final-ajuste;bono:=0;
  if q.tipo_operacion='Trade-In' then
    if q.trade_in_aprobado_en is null then raise exception 'Autoriza el Trade-In'; end if;
    select * into i from public.inventario where id=q.inventario_id for update;
    if i.id is null or i.eliminado_en is not null or i.estado<>'Apartado' then raise exception 'Equipo no disponible'; end if;
    if exists(select 1 from public.cotizaciones_leads otro where otro.id<>q.id and otro.inventario_id=i.id and otro.trade_in_aprobado_en is not null and coalesce(otro.resultado_operacion,'Pendiente') not in ('Compra concretada','Compra no concretada')) then raise exception 'El equipo tiene otro compromiso'; end if;
    bono:=round(credito*coalesce((settings->>'bonificacion_trade_in')::numeric,0)/100,2);precio:=coalesce((p_datos->>'precio_final_venta')::numeric,i.precio_publicacion);
    if precio is null or precio<=0 then raise exception 'Revisa el precio final de venta'; end if;
    credito:=credito+bono;diferencia:=precio-credito;
    if i.costo is null or i.fecha_compra is null then raise exception 'Completa el costo y fecha del equipo entregado'; end if;
  end if;
  if credito<=0 or credito is distinct from (p_datos->>'credit')::numeric or precio is distinct from (p_datos->>'price')::numeric or diferencia is distinct from (p_datos->>'difference')::numeric or (p_datos->>'precio_publicacion')::numeric<=0 or p_datos->>'forma_pago' not in ('Efectivo','Transferencia','Trade-In') then raise exception 'Los importes cambiaron. Revisa el cierre'; end if;
  if p_datos->>'fecha_venta' is not null and ((p_datos->>'fecha_venta')::timestamptz at time zone 'America/Mexico_City')::date>(now() at time zone 'America/Mexico_City')::date then raise exception 'Revisa la fecha de venta'; end if;
  insert into public.inventario(marca,familia,modelo,clasificacion,especificaciones,estado,visible_catalogo,costo,fecha_compra,precio_publicacion,proveedor_origen,forma_pago_compra,origen,imagenes,accesorios_incluidos,bateria_porcentaje,bateria_ciclos)
    values(q.equipo_marca,q.equipo_familia,q.equipo_modelo,q.clasificacion_validada,q.especificaciones_declaradas,'Stock',false,credito,current_date,(p_datos->>'precio_publicacion')::numeric,q.cliente_nombre,case when q.tipo_operacion='Trade-In' then 'Trade-In' else p_datos->>'forma_pago' end,'Cotización '||q.id,array[]::text[],jsonb_build_array(q.especificaciones_declaradas->'_revision_presencial'->>'accesorios'),(q.especificaciones_declaradas->'_revision_presencial'->>'bateria')::numeric,(q.especificaciones_declaradas->'_revision_presencial'->>'ciclos')::integer) returning * into recibido;
  if q.tipo_operacion='Trade-In' then
    update public.inventario set estado='Vendido',precio_final_venta=precio,fecha_venta=coalesce((p_datos->>'fecha_venta')::timestamptz,now()),comprador=coalesce(nullif(btrim(p_datos->>'comprador'),''),q.cliente_nombre),forma_pago_venta='Trade-In' where id=i.id;
    insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(i.id,'venta_trade_in',to_jsonb(i),'Cierre de cotización '||q.id);
  end if;
  insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(q.id,'compra_concretada',to_jsonb(q),'Recepción de inventario '||recibido.id);
  update public.cotizaciones_leads set resultado_operacion='Compra concretada',inventario_recibido_id=recibido.id,seguimiento_cerrado_en=now(),cierre_operacion=jsonb_build_object('base',q.monto_oferta_final,'adjustment',ajuste,'bonus',bono,'credit',credito,'price',precio,'difference',diferencia,'payment',p_datos->>'forma_pago','fecha',now()) where id=q.id returning * into q;
  update public.citas set estado_cita='Completada',seguimiento_cerrado_en=now() where cotizacion_id=q.id and estado_cita not in ('Cancelada','No asistió');
  return to_jsonb(q);
end $$;
revoke all on function public.concretar_operacion_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.concretar_operacion_stack(uuid,jsonb) to service_role;

create or replace function public.registrar_venta_stack(p_id uuid,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i public.inventario; c public.citas;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into i from public.inventario where id=p_id for update;
  if i.id is null or i.eliminado_en is not null or i.estado not in ('Stock','Apartado') then raise exception 'Equipo no disponible'; end if;
  if i.costo is null or i.fecha_compra is null or (p_datos->>'precio_final_venta')::numeric<=0 or nullif(btrim(p_datos->>'comprador'),'') is null or p_datos->>'forma_pago_venta' not in ('Efectivo','Transferencia','Trade-In') or (p_datos->>'fecha_venta')::timestamptz is null then raise exception 'Completa los datos de compra y venta'; end if;
  if exists(select 1 from public.cotizaciones_leads q where q.inventario_id=i.id and q.trade_in_aprobado_en is not null and coalesce(q.resultado_operacion,'Pendiente') not in ('Compra concretada','Compra no concretada')) then raise exception 'El producto está comprometido en un Trade-In'; end if;
  if nullif(p_datos->>'cita_id','') is not null then
    select * into c from public.citas where id=(p_datos->>'cita_id')::uuid for update;
    if c.id is null or c.tipo is distinct from 'Compra' or c.inventario_id is distinct from i.id or coalesce(c.es_bloqueo,false) or c.seguimiento_cerrado_en is not null or coalesce(c.estado_cita,'Pendiente de confirmación') in ('Cancelada','cancelada','No asistió','No_Show','Completada') or c.cotizacion_id is not null then raise exception 'Selecciona una visita de compra abierta para este equipo'; end if;
  end if;
  insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(i.id,'venta_registrada',to_jsonb(i),'Venta registrada desde el panel');
  update public.inventario set estado='Vendido',precio_final_venta=(p_datos->>'precio_final_venta')::numeric,comprador=p_datos->>'comprador',forma_pago_venta=p_datos->>'forma_pago_venta',fecha_venta=(p_datos->>'fecha_venta')::timestamptz where id=i.id returning * into i;
  if c.id is not null then update public.citas set estado_cita='Completada',seguimiento_cerrado_en=now() where id=c.id; end if;
  return to_jsonb(i);
end $$;
revoke all on function public.registrar_venta_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.registrar_venta_stack(uuid,jsonb) to service_role;

notify pgrst,'reload schema';
commit;

-- Importe directo sin revisión obligatoria (20261029040000)
-- Captura del importe acordado al registrar; revisión opcional, sin validaciones físicas inventadas.
begin;
create or replace function public.concretar_operacion_stack(p_id uuid,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; c public.citas; i public.inventario; recibido public.inventario; settings jsonb;
  base_acordada numeric; ajuste numeric; credito numeric; bono numeric; precio numeric:=0; diferencia numeric:=0;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null then raise exception 'Cotización no encontrada'; end if;
  if q.resultado_operacion='Compra concretada' and q.inventario_recibido_id is not null then return to_jsonb(q); end if;
  if q.resultado_operacion in ('Compra concretada','Compra no concretada') then raise exception 'Esta operación ya está cerrada'; end if;
  if q.especificaciones_declaradas is distinct from p_datos->'revision_esperada' or q.monto_oferta_final is distinct from (p_datos->>'monto_esperado')::numeric then raise exception 'La revisión cambió. Actualiza la pantalla'; end if;
  base_acordada:=coalesce((p_datos->>'monto_compra')::numeric,q.monto_oferta_final);
  if base_acordada is null or base_acordada<=0 then raise exception 'Indica el importe acordado de compra'; end if;
  select * into c from public.citas where cotizacion_id=q.id and not coalesce(es_bloqueo,false) and seguimiento_cerrado_en is null
    and coalesce(estado_cita,'Pendiente de confirmación') not in ('Cancelada','cancelada','No asistió','No_Show','Completada')
    order by fecha_hora desc,id desc limit 1 for update;
  select valor into settings from public.configuracion_stack where clave='principal' for update;
  ajuste:=coalesce(c.ajuste_plaza,case when c.id is not null and c.lugar<>'Tienda STACK' then coalesce((settings->>'ajuste_plaza')::numeric,0) else 0 end);credito:=base_acordada-ajuste;bono:=0;
  if q.tipo_operacion='Trade-In' then
    if q.trade_in_aprobado_en is null then raise exception 'Autoriza el Trade-In'; end if;
    select * into i from public.inventario where id=q.inventario_id for update;
    if i.id is null or i.eliminado_en is not null or i.estado<>'Apartado' then raise exception 'Equipo no disponible'; end if;
    if exists(select 1 from public.cotizaciones_leads otro where otro.id<>q.id and otro.inventario_id=i.id and otro.trade_in_aprobado_en is not null and coalesce(otro.resultado_operacion,'Pendiente') not in ('Compra concretada','Compra no concretada')) then raise exception 'El equipo tiene otro compromiso'; end if;
    bono:=round(credito*coalesce((settings->>'bonificacion_trade_in')::numeric,0)/100,2);precio:=coalesce((p_datos->>'precio_final_venta')::numeric,i.precio_publicacion);
    if precio is null or precio<=0 then raise exception 'Revisa el precio final de venta'; end if;
    credito:=credito+bono;diferencia:=precio-credito;
    if i.costo is null or i.fecha_compra is null then raise exception 'Completa el costo y fecha del equipo entregado'; end if;
  end if;
  if credito<=0 or credito is distinct from (p_datos->>'credit')::numeric or precio is distinct from (p_datos->>'price')::numeric or diferencia is distinct from (p_datos->>'difference')::numeric or (p_datos->>'precio_publicacion')::numeric<=0 or p_datos->>'forma_pago' not in ('Efectivo','Transferencia','Trade-In') then raise exception 'Los importes cambiaron. Revisa el cierre'; end if;
  if p_datos->>'fecha_venta' is not null and ((p_datos->>'fecha_venta')::timestamptz at time zone 'America/Mexico_City')::date>(now() at time zone 'America/Mexico_City')::date then raise exception 'Revisa la fecha de venta'; end if;
  insert into public.inventario(marca,familia,modelo,clasificacion,especificaciones,estado,visible_catalogo,costo,fecha_compra,precio_publicacion,proveedor_origen,forma_pago_compra,origen,imagenes,accesorios_incluidos,bateria_porcentaje,bateria_ciclos)
    values(q.equipo_marca,q.equipo_familia,q.equipo_modelo,coalesce(q.clasificacion_validada,q.clasificacion_declarada),q.especificaciones_declaradas,'Stock',false,credito,current_date,(p_datos->>'precio_publicacion')::numeric,q.cliente_nombre,case when q.tipo_operacion='Trade-In' then 'Trade-In' else p_datos->>'forma_pago' end,'Cotización '||q.id,array[]::text[],case when q.especificaciones_declaradas->'_revision_presencial'->>'accesorios' is not null then jsonb_build_array(q.especificaciones_declaradas->'_revision_presencial'->>'accesorios') else '[]'::jsonb end,(q.especificaciones_declaradas->'_revision_presencial'->>'bateria')::numeric,(q.especificaciones_declaradas->'_revision_presencial'->>'ciclos')::integer) returning * into recibido;
  if q.tipo_operacion='Trade-In' then
    update public.inventario set estado='Vendido',precio_final_venta=precio,fecha_venta=coalesce((p_datos->>'fecha_venta')::timestamptz,now()),comprador=coalesce(nullif(btrim(p_datos->>'comprador'),''),q.cliente_nombre),forma_pago_venta='Trade-In' where id=i.id;
    insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(i.id,'venta_trade_in',to_jsonb(i),'Cierre de cotización '||q.id);
  end if;
  insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(q.id,'compra_concretada',to_jsonb(q),'Recepción de inventario '||recibido.id);
  update public.cotizaciones_leads set monto_oferta_final=base_acordada,resultado_operacion='Compra concretada',inventario_recibido_id=recibido.id,seguimiento_cerrado_en=now(),cierre_operacion=jsonb_build_object('base',base_acordada,'adjustment',ajuste,'bonus',bono,'credit',credito,'price',precio,'difference',diferencia,'payment',p_datos->>'forma_pago','fecha',now()) where id=q.id returning * into q;
  update public.citas set estado_cita='Completada',seguimiento_cerrado_en=now() where cotizacion_id=q.id and estado_cita not in ('Cancelada','No asistió');
  return to_jsonb(q);
end $$;
revoke all on function public.concretar_operacion_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.concretar_operacion_stack(uuid,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
