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
