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
const quote=(await db.query("insert into public.cotizaciones_leads(cliente_nombre,cliente_whatsapp,equipo_familia,equipo_marca,equipo_modelo,especificaciones_declaradas,monto_oferta_preliminar) values('Prueba','5500000000','iPhone','Apple','iPhone 15','{\"funcional\":\"Sí\",\"bloqueo\":\"No\",\"pantalla_rota\":\"No\",\"piezas_cambiadas\":\"No\",\"bateria\":90}',5001) returning id")).rows[0];
const tradeItem=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion) values('Apple','iPhone','Trade-In',9000) returning id")).rows[0];
await db.exec('set role service_role');
const trade=(await db.query('select public.reservar_cita_stack($1::jsonb) as result',[JSON.stringify({tipo:'Venta a STACK',cotizacion_id:quote.id,inventario_id:tradeItem.id,fecha_hora:nextSlot,lugar:'Angelópolis',preferencia_recepcion_valor:'Trade-In',consentimiento_version:'prueba',ajuste_plaza:9999,duracion_minutos:120})])).rows[0].result;
assert.equal(Number(trade.ajuste_plaza),100); assert.equal(trade.duracion_minutos,30);
await db.exec('reset role');
assert.equal((await db.query('select estado_cotizacion from public.cotizaciones_leads where id=$1',[quote.id])).rows[0].estado_cotizacion,'Pendiente');
assert.equal((await db.query('select estado from public.inventario where id=$1',[tradeItem.id])).rows[0].estado,'Stock', 'Trade-In debe esperar aprobación sin apartar inventario');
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


// Upgrade an existing database, then verify approval and failure rollback on real SQL.
const tradeMigration=fs.readFileSync(new URL('../../supabase/migrations/20261012000000_cotizaciones_trade_in.sql',import.meta.url),'utf8');
await db.exec(tradeMigration);await db.exec(tradeMigration);
const acceptanceMigration=fs.readFileSync(new URL('../../supabase/migrations/20261012010000_cotizacion_aceptada.sql',import.meta.url),'utf8');
await db.exec("alter table public.cotizaciones_leads add constraint test_result_check check (resultado_operacion in ('Pendiente','Compra concretada','Compra no concretada'))");
await db.exec(acceptanceMigration);await db.exec(acceptanceMigration);
const newQuote=async()=> (await db.query("insert into public.cotizaciones_leads(cliente_nombre,cliente_whatsapp,equipo_marca,equipo_modelo,monto_oferta_preliminar,tipo_operacion) values('Prueba','5500000000','Apple','iPhone 15',5001,'Trade-In') returning id")).rows[0];
const pendingItem=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion) values('Apple','iPhone','Pendiente',9000) returning id")).rows[0];
const pending=await newQuote();const competing=await newQuote();
const tradePayload={...repairPayload,tipo:'Venta a STACK',preferencia_recepcion_valor:'Trade-In',inventario_id:pendingItem.id};
const bookTrade=async(q,time)=> (await db.query('select public.reservar_cita_stack($1::jsonb) as result',[JSON.stringify({...tradePayload,cotizacion_id:q.id,fecha_hora:slot.replace('T10:00:00',time)})])).rows[0].result;
const pendingBooking=await bookTrade(pending,'T16:00:00');
await bookTrade(competing,'T16:30:00');
assert.equal((await db.query('select estado from public.inventario where id=$1',[pendingItem.id])).rows[0].estado,'Stock');
const stored=(await db.query('select * from public.cotizaciones_leads where id=$1',[pending.id])).rows[0];
assert.equal(stored.tipo_operacion,'Trade-In');assert.equal(stored.inventario_id,pendingItem.id);assert.equal(stored.trade_in_aprobado_en,null);
for(const role of ['anon','authenticated']) {
  await db.exec('set role '+role);
  await assert.rejects(db.query('select public.aprobar_trade_in_stack($1)',[pending.id]),/permission denied/);
  await db.exec('reset role');
}
for(const status of ['Cancelada','No asistió']) {
  await db.query('update public.citas set estado_cita=$1 where id=$2',[status,pendingBooking.id]);
  await assert.rejects(db.query('select public.aprobar_trade_in_stack($1)',[pending.id]),/Cita de Trade-In no disponible/);
  assert.equal((await db.query('select estado from public.inventario where id=$1',[pendingItem.id])).rows[0].estado,'Stock');
}
await db.query("update public.citas set estado_cita='Agendada' where id=$1",[pendingBooking.id]);
await db.query("update public.inventario set estado='Vendido' where id=$1",[pendingItem.id]);
await assert.rejects(db.query('select public.aprobar_trade_in_stack($1)',[pending.id]),/Equipo no disponible/);
assert.equal((await db.query('select trade_in_aprobado_en from public.cotizaciones_leads where id=$1',[pending.id])).rows[0].trade_in_aprobado_en,null);
await db.query("update public.inventario set estado='Stock' where id=$1",[pendingItem.id]);
// A late failure must roll back the earlier inventory update too.
await db.exec('alter table public.cotizaciones_leads add constraint test_reject_approval check (trade_in_aprobado_en is null)');
await assert.rejects(db.query('select public.aprobar_trade_in_stack($1)',[pending.id]),error=>error.code==='23514');
assert.equal((await db.query('select estado from public.inventario where id=$1',[pendingItem.id])).rows[0].estado,'Stock');
await db.exec('alter table public.cotizaciones_leads drop constraint test_reject_approval');
await db.exec('set role service_role');
const approved=(await db.query('select public.aprobar_trade_in_stack($1) as result',[pending.id])).rows[0].result;
assert.ok(approved.trade_in_aprobado_en);
await assert.rejects(db.query('select public.aprobar_trade_in_stack($1)',[competing.id]),/Equipo no disponible/);
const repeated=(await db.query('select public.aprobar_trade_in_stack($1) as result',[pending.id])).rows[0].result;
assert.equal(repeated.trade_in_aprobado_en,approved.trade_in_aprobado_en);
await db.exec('reset role');
assert.equal((await db.query('select estado from public.inventario where id=$1',[pendingItem.id])).rows[0].estado,'Apartado');
assert.equal((await db.query('select estado_cita from public.citas where id=$1',[pendingBooking.id])).rows[0].estado_cita,'Agendada');
console.log('Trade-In verificado: migración repetible; solicitudes sin apartado; aprobación restringida, atómica e idempotente; bloqueo por cancelación, inasistencia, venta y solicitudes competidoras.');



const early=await newQuote();const earlyItem=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion) values('Apple','iPhone','iPhone 17',15000) returning id")).rows[0];
await db.query('select public.actualizar_intencion_cotizacion_stack($1,$2,$3)',[early.id,'Trade-In',earlyItem.id]);
assert.equal((await db.query('select inventario_id from public.cotizaciones_leads where id=$1',[early.id])).rows[0].inventario_id,earlyItem.id);
assert.equal((await db.query('select estado from public.inventario where id=$1',[earlyItem.id])).rows[0].estado,'Stock');
const acceptedEarly=(await db.query('select public.guardar_revision_cotizacion_stack($1,$2::jsonb) as result',[early.id,'{"resultado_operacion":"Aceptado"}'])).rows[0].result;
assert.equal(acceptedEarly.resultado_operacion,'Aceptado');assert.equal(acceptedEarly.monto_oferta_final,null);
assert.equal((await db.query('select estado from public.inventario where id=$1',[earlyItem.id])).rows[0].estado,'Apartado');
await assert.rejects(db.query('select public.actualizar_intencion_cotizacion_stack($1,$2,$3)',[early.id,'Trade-In',pendingItem.id]),/Cotización ya aceptada/);
const earlyBooking=(await db.query('select public.reservar_cita_stack($1::jsonb) as result',[JSON.stringify({...tradePayload,cotizacion_id:early.id,inventario_id:earlyItem.id,fecha_hora:slot.replace('T10:00:00','T17:00:00')})])).rows[0].result;
assert.equal(earlyBooking.estado_cita,'Agendada');
const sale=await newQuote();await db.query("update public.cotizaciones_leads set tipo_operacion='Venta a STACK' where id=$1",[sale.id]);
const acceptedSale=(await db.query('select public.guardar_revision_cotizacion_stack($1,$2::jsonb) as result',[sale.id,'{"resultado_operacion":"Aceptado"}'])).rows[0].result;
assert.equal(acceptedSale.resultado_operacion,'Aceptado');assert.equal(acceptedSale.trade_in_aprobado_en,null);assert.equal(acceptedSale.inventario_id,null);
for(const role of ['anon','authenticated']){
 await db.exec('set role '+role);
 await assert.rejects(db.query('select public.guardar_revision_cotizacion_stack($1,$2::jsonb)',[sale.id,'{}']),/permission denied/);
 await assert.rejects(db.query('select public.actualizar_intencion_cotizacion_stack($1,$2,$3)',[sale.id,'Trade-In',earlyItem.id]),/permission denied/);
 await db.exec('reset role');
}
console.log('Aceptado verificado: venta sin apartado; Trade-In sin cierre de operación; selección persistida antes de cita; apartado propio compatible con agenda; selección bloqueada después de aceptación.');


const agendaMigration=fs.readFileSync(new URL('../../supabase/migrations/20261012020000_agenda_admin.sql',import.meta.url),'utf8');
await db.exec(agendaMigration);await db.exec(agendaMigration);
const adminDay=(await db.query("select to_char(($1::timestamptz+interval '7 days') at time zone 'America/Mexico_City','YYYY-MM-DD') as day",[slot])).rows[0].day;
const adminQuote=await newQuote();
await db.query("update public.cotizaciones_leads set tipo_operacion='Venta a STACK',resultado_operacion='Aceptado',vigencia_hasta=now()-interval '1 day' where id=$1",[adminQuote.id]);
const adminSave=async(payload)=>(await db.query('select public.guardar_cita_admin_stack($1::jsonb) as result',[JSON.stringify(payload)])).rows[0].result;
for(const role of ['anon','authenticated']){
 await db.exec('set role '+role);await assert.rejects(adminSave({}),/permission denied/);await db.exec('reset role');
}
const appointmentAdmin=await adminSave({cotizacion_id:adminQuote.id,fecha_hora:adminDay+'T10:00:00-06:00',lugar:'Tienda STACK'});
assert.equal(appointmentAdmin.cliente_nombre,'Prueba');assert.equal(appointmentAdmin.es_bloqueo,false);
await assert.rejects(adminSave({cotizacion_id:adminQuote.id,fecha_hora:adminDay+'T10:30:00-06:00',lugar:'Tienda STACK'}),/Cotización con cita existente/);
const rescheduled=await adminSave({id:appointmentAdmin.id,fecha_hora:adminDay+'T11:00:00-06:00',lugar:'Angelópolis',cliente_nombre:'Cliente corregido',cliente_whatsapp:'5511111111'});
assert.equal(rescheduled.id,appointmentAdmin.id);assert.equal(rescheduled.lugar,'Angelópolis');
assert.equal((await db.query('select cliente_nombre,cliente_whatsapp from public.cotizaciones_leads where id=$1',[adminQuote.id])).rows[0].cliente_nombre,'Cliente corregido');
// The public booking RPC still enforces expiry; the admin exception does not change the quote.
await assert.rejects(db.query('select public.reservar_cita_stack($1::jsonb)',[JSON.stringify({...tradePayload,cotizacion_id:adminQuote.id,inventario_id:null,preferencia_recepcion_valor:'Transferencia',fecha_hora:adminDay+'T10:00:00-06:00'})]),/Cotización no disponible o vencida/);
await db.query("update public.cotizaciones_leads set vigencia_hasta=now()+interval '1 month' where id=$1",[adminQuote.id]);
await assert.rejects(db.query('select public.reservar_cita_stack($1::jsonb)',[JSON.stringify({...tradePayload,cotizacion_id:adminQuote.id,inventario_id:null,preferencia_recepcion_valor:'Transferencia',fecha_hora:adminDay+'T10:00:00-06:00'})]),/Cotización con cita existente/);
const block=await adminSave({es_bloqueo:true,fecha_hora:adminDay+'T12:00:00-06:00',fin_bloqueo:adminDay+'T14:00:00-06:00',motivo_bloqueo:'Sin atención'});
assert.equal(block.duracion_minutos,120);assert.equal(block.cliente_nombre,null);
await assert.rejects(adminSave({id:appointmentAdmin.id,fecha_hora:adminDay+'T13:00:00-06:00',cliente_nombre:'No guardar este cambio'}),/Horario ocupado/);
assert.equal((await db.query('select cliente_nombre from public.cotizaciones_leads where id=$1',[adminQuote.id])).rows[0].cliente_nombre,'Cliente corregido');
const publicQuote=await newQuote();
await assert.rejects(db.query('select public.reservar_cita_stack($1::jsonb)',[JSON.stringify({...tradePayload,cotizacion_id:publicQuote.id,inventario_id:null,preferencia_recepcion_valor:'Transferencia',fecha_hora:adminDay+'T12:30:00-06:00'})]),/Horario ocupado/);
assert.equal((await db.query('select estado_cotizacion from public.cotizaciones_leads where id=$1',[publicQuote.id])).rows[0].estado_cotizacion,'Pendiente');
const general=await adminSave({fecha_hora:adminDay+'T14:00:00-06:00',lugar:'Tienda STACK',cliente_nombre:'Visita',cliente_whatsapp:'5500000000'}).catch(error=>error);
// 14:00 is not configured by default: preserve the same appointment rules as the public site.
assert.match(general.message,/Fecha, lugar o duración inválidos/);
const adjacent=await adminSave({fecha_hora:adminDay+'T11:30:00-06:00',lugar:'Tienda STACK',cliente_nombre:'Visita',cliente_whatsapp:'5500000000'});
assert.equal(adjacent.cotizacion_id,null);
await assert.rejects(adminSave({es_bloqueo:true,fecha_hora:adminDay+'T10:30:00-06:00',fin_bloqueo:adminDay+'T11:30:00-06:00',motivo_bloqueo:'Cruce'}),/Horario ocupado/);
const cancelled=await adminSave({id:block.id,estado_cita:'Cancelada'});assert.equal(cancelled.estado_cita,'Cancelada');
await adminSave({id:appointmentAdmin.id,fecha_hora:adminDay+'T12:30:00-06:00'});
// Cancelled blocks cannot reactivate on top of an existing appointment.
await assert.rejects(adminSave({id:block.id,estado_cita:'Agendada'}),/Horario ocupado/);
await assert.rejects(adminSave({es_bloqueo:true,fecha_hora:adminDay+'T14:00:00-06:00',fin_bloqueo:adminDay+'T12:00:00-06:00',motivo_bloqueo:'Invertido'}),/Intervalo de agenda inválido/);
console.log('Agenda administrativa verificada: excepción de vigencia privada; edición sin duplicar; contacto sincronizado; bloques completos y cruces rechazados con rollback; cancelación libera tiempo; RPC restringida.');


const deleteMigration=fs.readFileSync(new URL('../../supabase/migrations/20261013000000_eliminar_citas.sql',import.meta.url),'utf8');
await db.exec(deleteMigration);await db.exec(deleteMigration);
const deletionBlock=await adminSave({es_bloqueo:true,fecha_hora:adminDay+'T16:00:00-06:00',fin_bloqueo:adminDay+'T17:00:00-06:00',motivo_bloqueo:'Eliminar prueba'});
for(const role of ['anon','authenticated']){
 await db.exec('set role '+role);
 await assert.rejects(db.query('select public.eliminar_cita_admin_stack($1)',[deletionBlock.id]),/permission denied/);
 await db.exec('reset role');
}
const deleteResult=(await db.query('select public.eliminar_cita_admin_stack($1) as result',[deletionBlock.id])).rows[0].result;
assert.equal(deleteResult.es_bloqueo,true);assert.equal((await db.query('select id from public.citas where id=$1',[deletionBlock.id])).rows.length,0);
const unblocked=await adminSave({fecha_hora:adminDay+'T16:30:00-06:00',lugar:'Tienda STACK',cliente_nombre:'Disponible',cliente_whatsapp:'5500000000'});
assert.ok(unblocked.id);
const savedQuote=(await db.query('select * from public.cotizaciones_leads where id=$1',[adminQuote.id])).rows[0];
await db.query('select public.eliminar_cita_admin_stack($1)',[appointmentAdmin.id]);
assert.deepEqual((await db.query('select * from public.cotizaciones_leads where id=$1',[adminQuote.id])).rows[0],savedQuote);
const released=await adminSave({fecha_hora:adminDay+'T12:30:00-06:00',lugar:'Tienda STACK',cliente_nombre:'Nuevo horario',cliente_whatsapp:'5500000000'});
assert.ok(released.id);
const inventoryBefore=(await db.query('select estado from public.inventario where id=$1',[earlyItem.id])).rows[0].estado;
await db.query('select public.eliminar_cita_admin_stack($1)',[earlyBooking.id]);
assert.equal((await db.query('select estado from public.inventario where id=$1',[earlyItem.id])).rows[0].estado,inventoryBefore);
await assert.rejects(db.query('select public.eliminar_cita_admin_stack($1)',[earlyBooking.id]),/Cita no encontrada/);
console.log('Eliminación verificada: RPC restringida; cita y bloqueo borrados; horarios liberados; cotización y estado de inventario conservados.');


const visibilityMigration=fs.readFileSync(new URL('../../supabase/migrations/20261013010000_visibilidad_inventario.sql',import.meta.url),'utf8');
await db.exec(visibilityMigration);await db.exec(visibilityMigration);
const hiddenItem=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion) values('Apple','iPhone','Oculto de prueba',9000) returning id,sku")).rows[0];
assert.equal((await db.query('select visible_catalogo from public.inventario where id=$1',[hiddenItem.id])).rows[0].visible_catalogo,true);
await db.query('update public.inventario set visible_catalogo=false where id=$1',[hiddenItem.id]);
await db.exec('set role anon');assert.equal((await db.query('select sku,visible_catalogo from public.inventario where id=$1',[hiddenItem.id])).rows.length,0);await db.exec('reset role');
await db.exec("set role authenticated; select set_config('request.jwt.claim.sub','f854fac4-45f5-4109-aeb2-7c689716936a',false)");
assert.equal((await db.query('select sku,visible_catalogo from public.inventario where id=$1',[hiddenItem.id])).rows.length,1);await db.exec('reset role');
const visibilityQuote=await newQuote();
await assert.rejects(db.query('select public.actualizar_intencion_cotizacion_stack($1,$2,$3)',[visibilityQuote.id,'Trade-In',hiddenItem.id]),/Equipo no disponible/);
const hiddenBuy={...repairPayload,inventario_id:hiddenItem.id,fecha_hora:adminDay+'T17:00:00-06:00'};
await assert.rejects(db.query('select public.reservar_cita_stack($1::jsonb)',[JSON.stringify(hiddenBuy)]),/Equipo no disponible/);
// A previously approved exchange keeps its quote, reservation and ability to schedule.
const approvedItem=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion,estado,visible_catalogo) values('Apple','iPhone','Trade-In oculto',9000,'Apartado',false) returning id")).rows[0];
const approvedQuote=await newQuote();await db.query("update public.cotizaciones_leads set inventario_id=$1,resultado_operacion='Aceptado',trade_in_aprobado_en=now() where id=$2",[approvedItem.id,approvedQuote.id]);
const preservedQuote=(await db.query('select * from public.cotizaciones_leads where id=$1',[approvedQuote.id])).rows[0];
await db.exec(visibilityMigration);
assert.deepEqual((await db.query('select * from public.cotizaciones_leads where id=$1',[approvedQuote.id])).rows[0],preservedQuote);
assert.equal((await db.query('select estado,visible_catalogo from public.inventario where id=$1',[approvedItem.id])).rows[0].estado,'Apartado');
const hiddenTrade=(await db.query('select public.reservar_cita_stack($1::jsonb) as result',[JSON.stringify({...tradePayload,cotizacion_id:approvedQuote.id,inventario_id:approvedItem.id,fecha_hora:adminDay+'T17:30:00-06:00'})])).rows[0].result;
assert.ok(hiddenTrade.id);
await db.query('update public.inventario set visible_catalogo=true where id=$1',[hiddenItem.id]);
await db.exec('set role anon');assert.equal((await db.query('select sku from public.inventario where id=$1',[hiddenItem.id])).rows.length,1);await db.exec('reset role');
console.log('Visibilidad verificada: RLS oculta el equipo al público; administración lo conserva; nuevas compras y selecciones bloqueadas; Trade-In aprobado preservado; republicación y migración repetibles.');
const deletionMigration=fs.readFileSync(new URL('../../supabase/migrations/20261013020000_eliminar_inventario.sql',import.meta.url),'utf8');
await db.exec(deletionMigration);await db.exec(deletionMigration);
const deleteItem=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion,estado,precio_final_venta) values('Apple','iPhone','Eliminar prueba',9000,'Vendido',9000) returning id,sku")).rows[0];
const deleteQuote=await newQuote();await db.query('update public.cotizaciones_leads set inventario_id=$1 where id=$2',[deleteItem.id,deleteQuote.id]);
const deleteCita=(await db.query("insert into public.citas(id,cotizacion_id,fecha_hora,lugar,estado_cita,duracion_minutos) values(gen_random_uuid(),$1,$2,'Tienda STACK','Agendada',30) returning id",[deleteQuote.id,adminDay+'T16:00:00-06:00'])).rows[0];
await db.exec('set role anon');await assert.rejects(db.query('select public.eliminar_inventario_admin_stack($1,true,1,1)',[deleteItem.id]),/permission denied/);await db.exec('reset role');
await db.exec('set role authenticated');await assert.rejects(db.query('select public.eliminar_inventario_admin_stack($1,true,1,1)',[deleteItem.id]),/permission denied/);await db.exec('reset role');
await assert.rejects(db.query('select public.eliminar_inventario_admin_stack($1,true,0,1)',[deleteItem.id]),/cambiaron/);
assert.equal((await db.query('select * from public.citas where id=$1',[deleteCita.id])).rows.length,1);
await db.query('select public.eliminar_inventario_admin_stack($1,true,1,1)',[deleteItem.id]);
const retainedDeletedItem=(await db.query('select * from public.inventario where id=$1',[deleteItem.id])).rows[0];
assert.ok(retainedDeletedItem.eliminado_en);assert.equal(retainedDeletedItem.visible_catalogo,false);assert.equal(Number(retainedDeletedItem.precio_final_venta),9000);assert.equal(retainedDeletedItem.sku,deleteItem.sku);
assert.equal((await db.query('select * from public.citas where id=$1',[deleteCita.id])).rows.length,0);
assert.equal((await db.query('select * from public.cotizaciones_leads where id=$1',[deleteQuote.id])).rows.length,0);
assert.ok((await adminSave({fecha_hora:adminDay+'T16:00:00-06:00',lugar:'Tienda STACK',cliente_nombre:'Horario liberado',cliente_whatsapp:'5500000000'})).id);
await assert.rejects(db.query('update public.inventario set visible_catalogo=true where id=$1',[deleteItem.id]),/eliminado/);
await assert.rejects(db.query("insert into public.citas(id,inventario_id,fecha_hora,lugar,estado_cita,duracion_minutos) values(gen_random_uuid(),$1,$2,'Tienda STACK','Agendada',30)",[deleteItem.id,adminDay+'T18:30:00-06:00']),/eliminado/);
await db.exec('set role anon');assert.equal((await db.query('select sku from public.inventario where id=$1',[deleteItem.id])).rows.length,0);await db.exec('reset role');
const retainedQuote=(await db.query('select * from public.cotizaciones_leads where id=$1',[approvedQuote.id])).rows[0];
await db.query('select public.eliminar_inventario_admin_stack($1,false,1,1)',[approvedItem.id]);
assert.deepEqual((await db.query('select * from public.cotizaciones_leads where id=$1',[approvedQuote.id])).rows[0],retainedQuote);
assert.equal((await db.query('select * from public.citas where id=$1',[hiddenTrade.id])).rows.length,1);
await db.exec(deletionMigration);
console.log('Eliminar inventario verificado: permiso restringido; conteos y rollback; eliminación vinculada libera horario; solo producto conserva vínculos; venta y SKU preservados; no republicación ni nuevas reservas.');

const requestMigration=fs.readFileSync(new URL('../../supabase/migrations/20261021000000_solicitudes_cita.sql',import.meta.url),'utf8');
await db.exec(requestMigration);await db.exec(requestMigration);
const requestFix=fs.readFileSync(new URL('../../supabase/migrations/20261021010000_solicitudes_pendientes.sql',import.meta.url),'utf8');
await db.exec(requestFix);await db.exec(requestFix);
const batteryFix=fs.readFileSync(new URL('../../supabase/migrations/20261021020000_revision_sin_bateria.sql',import.meta.url),'utf8');
await db.exec(batteryFix);await db.exec(batteryFix);
const reviewFix=fs.readFileSync(new URL('../../supabase/migrations/20261021030000_revision_trade_in_pendiente.sql',import.meta.url),'utf8');
await db.exec(reviewFix);await db.exec(reviewFix);
const requestItem=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion) values('Apple','iPhone','Interés pendiente',9000) returning id")).rows[0];
const requestQuote=(await db.query(`insert into public.cotizaciones_leads(cliente_nombre,cliente_whatsapp,equipo_familia,equipo_marca,equipo_modelo,tipo_operacion,clasificacion_declarada,especificaciones_declaradas,monto_oferta_preliminar)
values('Cliente solicitud','5511111111','iPhone','Apple','Sin referencia','Trade-In','A','{"funcional":"Sí","bloqueo":"No","pantalla_rota":"No","piezas_cambiadas":"No","bateria":90}',null) returning id`)).rows[0];
const requestDay=new Date(Date.parse(adminDay+'T12:00:00Z')+7*86400000).toISOString().slice(0,10);
const requestTime=requestDay+'T10:00:00-06:00';
await db.exec("alter table public.cotizaciones_leads add constraint solicitud_no_aceptada_test check (estado_cotizacion is distinct from 'Aceptada') not valid");
const requestPayload={tipo:'Venta a STACK',cotizacion_id:requestQuote.id,inventario_id:requestItem.id,fecha_hora:requestTime,lugar:'Tienda STACK',preferencia_recepcion_valor:'Trade-In',consentimiento_version:'mock-local-v1',mock_local:true};
const pendingRequest=(await db.query('select public.reservar_cita_stack($1::jsonb) as result',[JSON.stringify(requestPayload)])).rows[0].result;
assert.equal((await db.query('select estado_cotizacion from public.cotizaciones_leads where id=$1',[requestQuote.id])).rows[0].estado_cotizacion,'Pendiente');
await assert.rejects(db.query('select public.actualizar_intencion_cotizacion_stack($1,$2,$3)',[requestQuote.id,'Venta a STACK',null]),/aceptada para revisión/);
assert.equal(pendingRequest.estado_cita,'Pendiente de confirmación');assert.equal(pendingRequest.inventario_id,requestItem.id);
const storedRequest=(await db.query('select * from public.citas where id=$1',[pendingRequest.id])).rows[0];
assert.equal(storedRequest.cliente_whatsapp,'5511111111');assert.equal(new Date(storedRequest.fecha_hora).getTime(),Date.parse(requestTime));
assert.equal((await db.query('select estado from public.inventario where id=$1',[requestItem.id])).rows[0].estado,'Stock');
await assert.rejects(db.query('select public.reservar_cita_stack($1::jsonb)',[JSON.stringify(requestPayload)]),/Horario ocupado/);
await db.query('select public.guardar_revision_cotizacion_stack($1,$2::jsonb)',[requestQuote.id,JSON.stringify({resultado_operacion:'Aceptado',clasificacion_validada:'A'})]);
const afterReview=(await db.query('select * from public.cotizaciones_leads where id=$1',[requestQuote.id])).rows[0];
assert.equal(afterReview.resultado_operacion,'Pendiente');assert.ok(afterReview.trade_in_aprobado_en);
assert.equal((await db.query('select estado from public.inventario where id=$1',[requestItem.id])).rows[0].estado,'Apartado');
const confirmedRequest=await adminSave({id:pendingRequest.id,estado_cita:'Agendada'});
assert.equal(confirmedRequest.estado_cita,'Agendada');assert.equal(new Date(confirmedRequest.fecha_hora).getTime(),Date.parse(requestTime));
assert.equal((await db.query('select count(*)::integer as count from public.citas where cotizacion_id=$1',[requestQuote.id])).rows[0].count,1);
console.log('Solicitudes pendientes verificadas: sin referencia, equipo y contacto vinculados, horario conservado y bloqueado, aceptación y confirmación sin duplicados.');

const consoleQuote=(await db.query(`insert into public.cotizaciones_leads(cliente_nombre,cliente_whatsapp,equipo_familia,equipo_marca,equipo_modelo,tipo_operacion,clasificacion_declarada,especificaciones_declaradas,monto_oferta_preliminar)
values('Solicitud consola','5500000000','Consolas','Sony','PlayStation 5','Trade-In','A','{"funcional":"Sí","bloqueo":"No","pantalla_rota":"No","piezas_cambiadas":"No"}',null) returning id`)).rows[0];
const consoleItem=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion) values('Apple','MacBook','Equipo para consola',12500) returning id")).rows[0];
const consoleRequest=(await db.query('select public.reservar_cita_stack($1::jsonb) as result',[JSON.stringify({...requestPayload,cotizacion_id:consoleQuote.id,inventario_id:consoleItem.id,fecha_hora:requestDay+'T11:00:00-06:00'})])).rows[0].result;
assert.equal(consoleRequest.estado_cita,'Pendiente de confirmación');
assert.equal((await db.query('select estado_cotizacion from public.cotizaciones_leads where id=$1',[consoleQuote.id])).rows[0].estado_cotizacion,'Pendiente');
console.log('Consola sin campo de batería: solicitud recibida sin aprobar el Trade-In ni confirmar la cita.');
await db.close();
