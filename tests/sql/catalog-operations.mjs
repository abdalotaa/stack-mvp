import fs from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(process.argv[2]).href);
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;grant usage on schema public,auth to anon,authenticated,service_role;`);
await db.exec(fs.readFileSync(new URL('../../supabase/STACK_ACTIVAR_SUPABASE.sql',import.meta.url),'utf8'));
const migration=fs.readFileSync(new URL('../../supabase/migrations/20261029000000_catalogo_y_operaciones.sql',import.meta.url),'utf8');
await db.exec(migration);await db.exec(migration);
const saleMigration=fs.readFileSync(new URL('../../supabase/migrations/20261029020000_venta_desde_solicitud.sql',import.meta.url),'utf8');await db.exec(saleMigration);await db.exec(saleMigration);
const attendanceMigration=fs.readFileSync(new URL('../../supabase/migrations/20261029030000_operaciones_sin_asistencia.sql',import.meta.url),'utf8');await db.exec(attendanceMigration);await db.exec(attendanceMigration);
const directMigration=fs.readFileSync(new URL('../../supabase/migrations/20261029040000_importe_directo_sin_revision.sql',import.meta.url),'utf8');await db.exec(directMigration);await db.exec(directMigration);
const row={box_id:'iphone15-black',marca:'Apple',modelo:'Apple iPhone 15 128GB Negro, Libre A',modelo_base:'iphone 15',categoria:'iPhone',familia:'iPhone',capacidad:'128GB',clasificacion:'A',precio_referencia:5000,precio_vale:6000,precio_venta_estimado:9000,fecha_extraccion:'2026-10-19 00:06:35',requiere_revision:false};
await db.exec('set role anon');await assert.rejects(db.query('select * from public.catalogo_precios'),/permission denied/);await assert.rejects(db.query('select public.importar_catalogo_stack($1)',[JSON.stringify([row])]),/permission denied/);await db.exec('reset role');
await db.exec('set role service_role');
let result=(await db.query('select public.importar_catalogo_stack($1) as r',[JSON.stringify([row])])).rows[0].r;assert.equal(result.nuevos,1);
result=(await db.query('select public.importar_catalogo_stack($1) as r',[JSON.stringify([{...row,precio_referencia:5500}])])).rows[0].r;assert.equal(result.actualizados,1);assert.equal((await db.query('select * from public.catalogo_precios')).rows.length,1);assert.equal((await db.query('select * from public.historial_operaciones')).rows.length,1);
await db.exec('reset role');
const review={capacidad:'128 GB',_revision_presencial:{bateria:90,funcional:'Sí',bloqueo:'No',pantalla_rota:'No',piezas_cambiadas:'No',accesorios:'Solo equipo'}};
const q=(await db.query(`insert into public.cotizaciones_leads(cliente_nombre,cliente_whatsapp,equipo_marca,equipo_familia,equipo_modelo,clasificacion_validada,monto_oferta_final,tipo_operacion,especificaciones_declaradas) values('Prueba','5500000000','Apple','iPhone','iPhone 15','A',5000,'Venta a STACK',$1) returning *`,[JSON.stringify(review)])).rows[0];
const slot=(await db.query(`select to_char(d::date+time '10:00','YYYY-MM-DD"T"HH24:MI:SS')||'-06:00' as t from generate_series(current_date+1,current_date+8,interval '1 day') d where extract(dow from d) between 1 and 6 limit 1`)).rows[0].t;
await db.query(`insert into public.citas(cotizacion_id,fecha_hora,lugar,estado_cita,cliente_nombre,cliente_whatsapp,ajuste_plaza,duracion_minutos) values($1,$2,'Tienda STACK','Pendiente de confirmación','Prueba','5500000000',0,30)`,[q.id,slot]);
const input={base:5000,adjustment:0,bonus:0,credit:5000,price:0,difference:0,precio_publicacion:8000,forma_pago:'Transferencia',revision_esperada:review,monto_esperado:5000};
await db.exec('set role service_role');
await assert.rejects(db.query('select public.concretar_operacion_stack($1,$2)',[q.id,JSON.stringify({...input,credit:9999})]),/importes/);
assert.equal((await db.query('select * from public.inventario')).rows.length,0);
const closed=(await db.query('select public.concretar_operacion_stack($1,$2) as r',[q.id,JSON.stringify(input)])).rows[0].r;
assert.equal(closed.resultado_operacion,'Compra concretada');assert.ok(closed.inventario_recibido_id);
const received=(await db.query('select * from public.inventario where id=$1',[closed.inventario_recibido_id])).rows[0];assert.equal(received.visible_catalogo,false);assert.equal(Number(received.costo),5000);
await db.query('select public.concretar_operacion_stack($1,$2)',[q.id,JSON.stringify(input)]);assert.equal((await db.query('select * from public.inventario')).rows.length,1);
assert.equal((await db.query('select estado_cita from public.citas where cotizacion_id=$1',[q.id])).rows[0].estado_cita,'Completada');
await db.exec('reset role');
const sold=(await db.query(`insert into public.inventario(marca,familia,modelo,estado,precio_publicacion,precio_final_venta,costo,fecha_compra,fecha_venta,comprador) values('Apple','iPhone','iPhone 16','Vendido',9000,9000,6000,current_date-2,now(),'Prueba') returning id`)).rows[0];
await db.exec('set role service_role');await db.query('select public.anular_venta_stack($1,$2)',[sold.id,'Error de captura']);assert.equal((await db.query('select estado from public.inventario where id=$1',[sold.id])).rows[0].estado,'Stock');assert.equal((await db.query("select antes from public.historial_operaciones where entidad_id=$1 and tipo='anulacion_venta'",[sold.id])).rows[0].antes.comprador,'Prueba');
console.log('SQL: importación repetible y con historial, acceso público bloqueado, cierre atómico e idempotente, inventario oculto y anulación con motivo verificados.');
await db.exec('reset role;set role service_role');
const appointment=(await db.query('select public.atender_cita_admin_stack($1) as r',[JSON.stringify({fecha_hora:slot.replace('T10:00:00','T12:00:00'),lugar:'Tienda STACK',estado_cita:'Agendada',cliente_nombre:'Prueba agenda',cliente_whatsapp:'5500000000'})])).rows[0].r;
assert.ok(appointment.id);
await db.query('select public.atender_cita_admin_stack($1)',[JSON.stringify({id:appointment.id,estado_cita:'Cancelada',motivo_estado:'Prueba de conservación de historial'})]);
assert.equal((await db.query('select motivo from public.historial_operaciones where entidad_id=$1',[appointment.id])).rows[0].motivo,'Prueba de conservación de historial');
console.log('Agenda: nueva cita sin registro previo y cambio de estado con motivo verificados.');
await db.exec('reset role');
const unified=fs.readFileSync(new URL('../../supabase/migrations/20261029010000_gestion_unificada_solicitud.sql',import.meta.url),'utf8');await db.exec(unified);await db.exec(unified);
const target=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion,estado) values('Apple','MacBook','QA intercambio',10000,'Stock') returning id")).rows[0].id;
const pending=(await db.query("insert into public.cotizaciones_leads(cliente_nombre,cliente_whatsapp,equipo_marca,equipo_familia,equipo_modelo,tipo_operacion,inventario_id) values('QA unificada','5500000000','Apple','iPhone','iPhone 15','Trade-In',$1) returning id",[target])).rows[0].id;
const visit=(await db.query("insert into public.citas(cotizacion_id,inventario_id,cliente_nombre,cliente_whatsapp,fecha_hora,lugar,estado_cita,duracion_minutos) values($1,$2,'QA unificada','5500000000',$3,'Tienda STACK','Pendiente de confirmación',30) returning id",[pending,target,slot.replace('T10:00:00','T16:00:00')])).rows[0].id;
await db.exec('set role anon');await assert.rejects(db.query('select public.gestionar_solicitud_admin_stack($1,$2)',[pending,'{}']),/permission denied/);await db.exec('reset role;set role service_role');
await assert.rejects(db.query('select public.gestionar_solicitud_admin_stack($1,$2)',[pending,JSON.stringify({id:visit,estado_cita:'Agendada',fecha_hora:slot.replace('T10:00:00','T03:00:00')})]),/Fecha|fecha|horario/);
assert.equal((await db.query('select estado from public.inventario where id=$1',[target])).rows[0].estado,'Stock');
assert.equal((await db.query('select trade_in_aprobado_en from public.cotizaciones_leads where id=$1',[pending])).rows[0].trade_in_aprobado_en,null);
const accepted=(await db.query('select public.gestionar_solicitud_admin_stack($1,$2) as r',[pending,JSON.stringify({id:visit,estado_cita:'Agendada',fecha_hora:slot.replace('T10:00:00','T16:30:00'),cliente_nombre:'QA corregida'})])).rows[0].r;
assert.equal(accepted.cita.estado_cita,'Agendada');assert.equal(accepted.cotizacion.cliente_nombre,'QA corregida');assert.ok(accepted.cotizacion.trade_in_aprobado_en);assert.equal((await db.query('select estado from public.inventario where id=$1',[target])).rows[0].estado,'Apartado');
await db.query('select public.gestionar_solicitud_admin_stack($1,$2)',[pending,JSON.stringify({id:visit,estado_cita:'Cancelada',motivo_estado:'',decision_apartado:'liberar'})]);
assert.equal((await db.query('select estado from public.inventario where id=$1',[target])).rows[0].estado,'Stock');
console.log('Gestión unificada: permisos, aceptación + edición + confirmación atómicas, reversión de apartado al fallar y motivo de cancelación opcional verificados.');


{
await db.exec('reset role');
const target=(await db.query(`insert into public.inventario(marca,familia,modelo,clasificacion,estado,precio_publicacion,costo,fecha_compra) values('Apple','iPhone','iPhone 16','B','Apartado',10000,7000,current_date-2) returning id`)).rows[0];
const trade=(await db.query(`insert into public.cotizaciones_leads(cliente_nombre,cliente_whatsapp,tipo_operacion,equipo_familia,equipo_marca,equipo_modelo,clasificacion_declarada,clasificacion_validada,monto_oferta_final,especificaciones_declaradas,inventario_id,trade_in_aprobado_en) values('Prueba intercambio','5500000000','Trade-In','iPhone','Apple','iPhone 15','B','B',5000,$1,$2,now()) returning id`,[JSON.stringify(review),target.id])).rows[0];
await db.query(`insert into public.citas(cliente_nombre,cliente_whatsapp,tipo,cotizacion_id,inventario_id,fecha_hora,lugar,estado_cita,ajuste_plaza) values('Prueba intercambio','5500000000','Venta a STACK',$1,$2,now()-interval '1 day','Tienda STACK','Agendada',0)`,[trade.id,target.id]);
const bonus=Number((await db.query("select coalesce((valor->>'bonificacion_trade_in')::numeric,0) b from public.configuracion_stack where clave='principal'")).rows[0].b);
const credit=5000+Math.round(5000*bonus)/100;
const saleInput={...input,credit,price:9500,difference:9500-credit,precio_final_venta:9500,comprador:'Comprador corregido',fecha_venta:'2026-01-01T12:00:00-06:00'};
await db.exec('set role service_role');
await assert.rejects(db.query('select public.concretar_operacion_stack($1,$2)',[trade.id,JSON.stringify({...saleInput,difference:0})]),/importes/);
assert.equal((await db.query('select estado from public.inventario where id=$1',[target.id])).rows[0].estado,'Apartado');
const saleResult=(await db.query('select public.concretar_operacion_stack($1,$2) r',[trade.id,JSON.stringify(saleInput)])).rows[0].r;
const actualSale=(await db.query('select * from public.inventario where id=$1',[target.id])).rows[0];
assert.equal(Number(actualSale.precio_final_venta),9500);assert.equal(actualSale.comprador,'Comprador corregido');assert.equal(actualSale.estado,'Vendido');
assert.equal(Number(saleResult.cierre_operacion.difference),9500-credit);
assert.equal((await db.query('select estado_cita from public.citas where cotizacion_id=$1',[trade.id])).rows[0].estado_cita,'Completada');
assert.equal(Number((await db.query("select count(*) n from public.eventos_analitica where tipo_evento='asistencia_registrada'")).rows[0].n),0);
console.log('Venta desde solicitud: precio acordado, comprador, fecha y diferencia; rollback sin cambios parciales verificados.');

}


await db.exec('reset role');
{
const product=(await db.query(`insert into public.inventario(marca,familia,modelo,estado,precio_publicacion,costo,fecha_compra) values('Apple','iPhone','Venta sin asistencia','Stock',9500,6500,current_date-2) returning id`)).rows[0];
const visit=(await db.query(`insert into public.citas(cliente_nombre,cliente_whatsapp,tipo,inventario_id,fecha_hora,lugar,estado_cita) values('Venta pendiente','5500000000','Compra',$1,now()+interval '1 day','Tienda STACK','Pendiente de confirmación') returning id`,[product.id])).rows[0];
await db.exec('set role service_role');
await db.query('select public.registrar_venta_stack($1,$2)',[product.id,JSON.stringify({cita_id:visit.id,precio_final_venta:9500,comprador:'Prueba pendiente',forma_pago_venta:'Transferencia',fecha_venta:new Date().toISOString()})]);
assert.equal((await db.query('select estado_cita from public.citas where id=$1',[visit.id])).rows[0].estado_cita,'Completada');
assert.equal((await db.query('select estado from public.inventario where id=$1',[product.id])).rows[0].estado,'Vendido');
assert.equal(Number((await db.query("select count(*) n from public.eventos_analitica where tipo_evento='asistencia_registrada'")).rows[0].n),0);
console.log('Sin asistencia obligatoria: compra pendiente, Trade-In confirmado y venta pendiente cierran sin registrar asistencia ficticia.');
}

await db.exec('reset role');
{
const specs={capacidad:'128 GB'};
const direct=(await db.query(`insert into public.cotizaciones_leads(cliente_nombre,cliente_whatsapp,tipo_operacion,equipo_familia,equipo_marca,equipo_modelo,clasificacion_declarada,especificaciones_declaradas) values('Compra sin revisión','5500000000','Venta a STACK','iPhone','Apple','iPhone 14','B',$1) returning id`,[JSON.stringify(specs)])).rows[0];
await db.exec('set role service_role');
const result=(await db.query('select public.concretar_operacion_stack($1,$2) r',[direct.id,JSON.stringify({monto_compra:5000,credit:5000,price:0,difference:0,precio_publicacion:8000,forma_pago:'Efectivo',revision_esperada:specs,monto_esperado:null})])).rows[0].r;
assert.equal(Number(result.monto_oferta_final),5000);assert.equal(result.clasificacion_validada,null);
const incoming=(await db.query('select * from public.inventario where id=$1',[result.inventario_recibido_id])).rows[0];
assert.equal(Number(incoming.costo),5000);assert.equal(incoming.clasificacion,'B');assert.equal(incoming.bateria_porcentaje,null);assert.deepEqual(incoming.accesorios_incluidos,[]);assert.deepEqual(incoming.especificaciones,specs);assert.equal(incoming.visible_catalogo,false);
console.log('Importe directo: compra sin revisión previa ni cita, importe guardado, estado declarado preservado y equipo oculto sin revisión inventada.');
}
await db.close();
