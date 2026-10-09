// Optional SQL verification: supply the PGlite module path as the first argument.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const { PGlite } = await import(process.argv[2] ? pathToFileURL(resolve(process.argv[2])).href : '@electric-sql/pglite');
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema public,auth to anon,authenticated,service_role;
grant execute on function auth.uid() to anon,authenticated,service_role;`);
// Existing dictionary constraints must be present before activation (not a blank DB only).
await db.exec(`create table public.citas (
  id uuid primary key,
  cotizacion_id uuid,
  inventario_id uuid,
  fecha_hora timestamptz not null,
  lugar text not null,
  preferencia_recepcion_valor text constraint citas_preferencia_recepcion_valor_check
    check (preferencia_recepcion_valor in ('Efectivo','Transferencia','Trade-In')),
  estado_cita text constraint citas_estado_cita_check
    check (estado_cita in ('Programada','Completada','Cancelada','No_Show')),
  created_at timestamptz
)`);
const sql = fs.readFileSync(new URL('../../supabase/STACK_ACTIVAR_SUPABASE.sql', import.meta.url),'utf8');
await db.exec(sql);
const item = (await db.query(`insert into public.inventario(marca,familia,modelo,precio_publicacion,costo,fecha_compra,imagenes)
values('Apple','iPhone','iPhone 15',9000,6000,current_date-2,array['https://example.com/item.jpg']) returning *`)).rows[0];
assert.equal(item.sku,'STK000001'); assert.ok(item.id);
await db.exec(sql); // Repeat preserves rows and does not reset SKU to a conflicting value.
const other = (await db.query(`insert into public.inventario(marca,familia,modelo,precio_publicacion) values('Apple','iPhone','iPhone 16',12000) returning sku`)).rows[0];
assert.equal(other.sku,'STK000002');
await db.exec('set role anon');
assert.equal((await db.query('select sku,modelo,precio_publicacion from public.inventario')).rows.length,2);
await assert.rejects(db.query('select costo from public.inventario'), /permission denied/);
await assert.rejects(db.query('select * from public.inventario'), /permission denied/);
await assert.rejects(db.query('select * from public.cotizaciones_leads'), /permission denied/);
await assert.rejects(db.query("insert into public.eventos_analitica(tipo_evento,datos_evento,origen_dispositivo,fecha_evento) values('venta_registrada','{}','Otro',now())"), /row-level security/);
await db.exec("insert into public.eventos_analitica(tipo_evento,datos_evento,origen_dispositivo,fecha_evento) values('producto_visto','{\"sku\":\"STK000001\"}','Otro',now())");
await assert.rejects(db.query("insert into public.eventos_analitica(tipo_evento,datos_evento,origen_dispositivo,fecha_evento) values('producto_visto','{\"cliente_nombre\":\"privado\"}','Otro',now())"), /row-level security/);
await db.exec('reset role');
await db.exec("update public.configuracion_stack set valor=valor || '{\"legal_aprobado\":true,\"version_privacidad\":\"prueba\",\"privacidad\":\"Solo prueba automatizada\"}'::jsonb where clave='principal'");
await db.exec('set role anon');
await db.exec(`insert into public.cotizaciones_leads(cliente_nombre,cliente_whatsapp,equipo_marca,equipo_modelo,clasificacion_declarada,
especificaciones_declaradas,monto_oferta_preliminar,estado_cotizacion,fecha_creacion,vigencia_hasta,consentimiento_fecha,consentimiento_version)
values('Prueba','5500000000','Apple','Modelo sin referencia','A','{}',null,'Sin oferta',now(),now()+interval '24 hours',now(),'prueba')`);
await db.exec('reset role');
await db.exec("set role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false)");
assert.equal((await db.query('select * from public.inventario')).rows.length,0);
await assert.rejects(db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion) values('Apple','iPhone','No autorizado',10)"), /row-level security/);
await db.exec("select set_config('request.jwt.claim.sub','f854fac4-45f5-4109-aeb2-7c689716936a',false)");
assert.equal((await db.query('select costo from public.inventario')).rows.length,2);
await db.exec(`update public.inventario set estado='Vendido',precio_final_venta=10000,fecha_venta=now() where id='${item.id}'`);
const sold=(await db.query(`select utilidad_calculada,margen_calculado from public.inventario where id='${item.id}'`)).rows[0];
assert.equal(Number(sold.utilidad_calculada),4000); assert.equal(Number(sold.margen_calculado),40);
await assert.rejects(db.query("select public.reservar_cita_stack('{}')"), /permission denied/);
await db.exec('reset role');
// Exercise the actual booking function, including atomic rollback on duplicate slot.
const stock=(await db.query("select id from public.inventario where sku='STK000002'")).rows[0];
const slot=(await db.query(`select to_char(d::date+time '10:00','YYYY-MM-DD\"T\"HH24:MI:SS')||'-06:00' as t
from generate_series(current_date+1,current_date+8,interval '1 day') d
where extract(dow from d) between 1 and 6 limit 1`)).rows[0].t;
const payload={tipo:'Compra',inventario_id:stock.id,fecha_hora:slot,lugar:'Tienda STACK',preferencia_recepcion_valor:null,cliente_nombre:'Prueba',cliente_whatsapp:'5500000000',consentimiento_version:'prueba'};
await db.exec('set role service_role');
const booking=(await db.query('select public.reservar_cita_stack($1::jsonb) as result',[JSON.stringify(payload)])).rows[0].result;
assert.equal(booking.preferencia_recepcion_valor,null); assert.ok(booking.id); assert.equal(booking.cliente_whatsapp,undefined); assert.equal(booking.duracion_minutos,30);
await assert.rejects(db.query('select public.reservar_cita_stack($1::jsonb)',[JSON.stringify(payload)]),/Horario ocupado/);
await db.exec('reset role');
assert.equal((await db.query('select estado from public.inventario where id=$1',[stock.id])).rows[0].estado,'Apartado');
// Selling/Trade-In branch, unavailable quotes, adjustment and generated columns.
const noOffer=(await db.query("select id from public.cotizaciones_leads where estado_cotizacion='Sin oferta'")).rows[0];
const nextSlot=slot.replace('T10:00:00','T10:30:00');
await db.exec('set role service_role');
await assert.rejects(db.query('select public.reservar_cita_stack($1::jsonb)',[JSON.stringify({tipo:'Venta a STACK',cotizacion_id:noOffer.id,fecha_hora:nextSlot,lugar:'Angelópolis',preferencia_recepcion_valor:'Efectivo',consentimiento_version:'prueba'})]), /Cotización no disponible/);
await db.exec('reset role');
const quote=(await db.query("insert into public.cotizaciones_leads(cliente_nombre,cliente_whatsapp,equipo_marca,equipo_modelo,monto_oferta_preliminar) values('Prueba','5500000000','Apple','iPhone 15',5001) returning id")).rows[0];
const tradeItem=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion) values('Apple','iPhone','Trade-In',9000) returning id")).rows[0];
await db.exec('set role service_role');
const trade=(await db.query('select public.reservar_cita_stack($1::jsonb) as result',[JSON.stringify({tipo:'Venta a STACK',cotizacion_id:quote.id,inventario_id:tradeItem.id,fecha_hora:nextSlot,lugar:'Angelópolis',preferencia_recepcion_valor:'Trade-In',consentimiento_version:'prueba',ajuste_plaza:9999,duracion_minutos:120})])).rows[0].result;
assert.equal(Number(trade.ajuste_plaza),100); assert.equal(trade.duracion_minutos,30);
await db.exec('reset role');
assert.equal((await db.query('select estado_cotizacion from public.cotizaciones_leads where id=$1',[quote.id])).rows[0].estado_cotizacion,'Aceptada');
// Simulate a pre-existing GENERATED metric; activation must support it.
await db.exec('alter table public.inventario drop column utilidad_calculada; alter table public.inventario add column utilidad_calculada numeric generated always as (precio_final_venta-costo) stored');
await db.exec(sql);
await db.exec(`update public.inventario set precio_final_venta=11000 where id='${item.id}'`);
assert.equal(Number((await db.query(`select utilidad_calculada from public.inventario where id='${item.id}'`)).rows[0].utilidad_calculada),5000);
console.log('SQL verificado: ejecución y repetición; registros conservados; SKU únicos; whitelist y RLS; leads sin oferta; métricas; reservas y bloqueo de duplicados.');
// Mock preserves the pending legal approval and still requires explicit server authorization.
await db.exec("update public.configuracion_stack set valor=valor || '{\"version_privacidad\":\"pendiente\",\"legal_aprobado\":false}'::jsonb where clave='principal'");
const mockSQL=fs.readFileSync(new URL('../../supabase/STACK_PRIVACIDAD_MOCK_LOCAL.sql',import.meta.url),'utf8');
await db.exec(mockSQL);
await db.exec(mockSQL);
const mockConfig=(await db.query("select valor from public.configuracion_stack where clave='principal'")).rows[0].valor;
assert.equal(mockConfig.legal_aprobado,false);
assert.equal(mockConfig.version_privacidad,'mock-local-v1');
const mockItem=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion) values('Apple','iPhone','Mock',9000) returning id")).rows[0];
const mockPayload={...payload,inventario_id:mockItem.id,fecha_hora:slot.replace('T10:00:00','T11:00:00'),consentimiento_version:'mock-local-v1'};
await db.exec('set role service_role');
await assert.rejects(db.query('select public.reservar_cita_stack($1::jsonb)',[JSON.stringify(mockPayload)]),/Aviso de privacidad/);
const mockBooking=(await db.query('select public.reservar_cita_stack($1::jsonb) as result',[JSON.stringify({...mockPayload,mock_local:true})])).rows[0].result;
assert.ok(mockBooking.id);
await db.exec('reset role');
assert.equal((await db.query('select cliente_nombre,consentimiento_version from public.citas where id=$1',[mockBooking.id])).rows[0].cliente_nombre,'Prueba');
console.log('MOCK verificado: aprobación definitiva pendiente; rechazo sin autorización local; reserva y contacto persistidos.');
// The support diagnostic never leaves its test appointment or stock reservation.
const beforeDiagnostic=(await db.query('select count(*)::integer as count from public.citas')).rows[0].count;
await db.exec("update public.inventario set estado='Stock' where sku='STK000001'");
const diagnostic=fs.readFileSync(new URL('../../supabase/STACK_DIAGNOSTICO_CITA.sql',import.meta.url),'utf8');
await assert.rejects(db.exec(diagnostic), /DIAGNOSTICO DE RESERVA/);
assert.equal((await db.query('select count(*)::integer as count from public.citas')).rows[0].count,beforeDiagnostic);
assert.equal((await db.query("select estado from public.inventario where sku='STK000001'")).rows[0].estado,'Stock');
console.log('Diagnóstico verificado: no conserva citas ni cambios de estado.');
// Reproduce the actual existing CHECK that rejects the application's Agendada state.
await db.exec("alter table public.citas drop constraint citas_estado_cita_check; update public.citas set estado_cita='pendiente'; alter table public.citas add constraint citas_estado_cita_check check (estado_cita in ('pendiente','confirmada','cancelada'))");
const retained=(await db.query('select count(*)::integer as count from public.citas')).rows[0].count;
const repairPayload={...mockPayload,inventario_id:item.id,fecha_hora:slot.replace('T10:00:00','T12:00:00'),mock_local:true};
await assert.rejects(db.query('select public.reservar_cita_stack($1::jsonb)',[JSON.stringify(repairPayload)]), error=>error.code==='23514');
assert.equal((await db.query('select estado from public.inventario where id=$1',[item.id])).rows[0].estado,'Stock');
const fixSQL=fs.readFileSync(new URL('../../supabase/STACK_CORREGIR_ESTADOS_CITAS.sql',import.meta.url),'utf8');
await db.exec(fixSQL); await db.exec(fixSQL);
assert.equal((await db.query("select count(*)::integer as count from public.citas where estado_cita='pendiente'")).rows[0].count,retained);
const repaired=(await db.query('select public.reservar_cita_stack($1::jsonb) as result',[JSON.stringify(repairPayload)])).rows[0].result;
assert.equal(repaired.estado_cita,'Agendada');
for(const state of ['Asistió','No asistió','Cancelada','Completada']) {
  await db.query('update public.citas set estado_cita=$1 where id=$2',[state,repaired.id]);
}
await assert.rejects(db.query("update public.citas set estado_cita='estado inventado' where id=$1",[repaired.id]),error=>error.code==='23514');
// Updated RPC protects old browsers and preserves sales preferences under the real CHECK.
const preferenceFix=fs.readFileSync(new URL('../../supabase/STACK_CORREGIR_PREFERENCIA_CITAS.sql',import.meta.url),'utf8');
await db.exec(preferenceFix); await db.exec(preferenceFix);
const buyItem=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion) values('Apple','iPhone','Compra corregida',9000) returning id")).rows[0];
const buySlot=slot.replace('T10:00:00','T13:00:00');
const bought=(await db.query('select public.reservar_cita_stack($1::jsonb) as result',[JSON.stringify({...repairPayload,inventario_id:buyItem.id,fecha_hora:buySlot,preferencia_recepcion_valor:'Compra de inventario'})])).rows[0].result;
assert.equal(bought.preferencia_recepcion_valor,null);
assert.equal(bought.tipo,'Compra');
assert.equal((await db.query('select cliente_nombre from public.citas where id=$1',[bought.id])).rows[0].cliente_nombre,'Prueba');
const preferences=(await db.query("select pg_get_constraintdef(oid) as definition from pg_constraint where conrelid='public.citas'::regclass and conname='citas_preferencia_recepcion_valor_check'")).rows[0].definition;
assert.equal(preferences.includes('Compra de inventario'),false);
assert.equal(trade.preferencia_recepcion_valor,'Trade-In');
// Force a late INSERT failure to prove the stock UPDATE and quote acceptance roll back.
const rollbackItem=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion) values('Apple','iPhone','Rollback',9000) returning id")).rows[0];
const beforeFailure=(await db.query('select count(*)::integer as count from public.citas')).rows[0].count;
await db.exec("alter table public.citas add constraint test_reject_contact check (cliente_nombre is distinct from 'Rechazar prueba')");
await assert.rejects(db.query('select public.reservar_cita_stack($1::jsonb)',[JSON.stringify({...repairPayload,inventario_id:rollbackItem.id,fecha_hora:slot.replace('T10:00:00','T13:30:00'),cliente_nombre:'Rechazar prueba'})]),error=>error.code==='23514');
assert.equal((await db.query('select estado from public.inventario where id=$1',[rollbackItem.id])).rows[0].estado,'Stock');
assert.equal((await db.query('select count(*)::integer as count from public.citas')).rows[0].count,beforeFailure);
await db.exec('alter table public.citas drop constraint test_reject_contact');
console.log('Preferencia verificada con CHECK original: Compra guarda NULL, contacto persiste y Trade-In se conserva; error de inserción revierte el apartado.');
console.log('Restricción verificada: error 23514 reproducido; estados históricos conservados; reserva y estados del panel válidos; estados arbitrarios rechazados.');
await db.close();
