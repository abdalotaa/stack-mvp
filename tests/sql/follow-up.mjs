// Run with: node tests/sql/follow-up.mjs /absolute/path/to/pglite/dist/index.js
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.argv[2]?pathToFileURL(resolve(process.argv[2])).href:'@electric-sql/pglite');
const db=new PGlite();
try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema public,auth to anon,authenticated,service_role;
    grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(fs.readFileSync(new URL('../../supabase/STACK_ACTIVAR_SUPABASE.sql',import.meta.url),'utf8'));
  const migration=fs.readFileSync(new URL('../../supabase/migrations/20261026000000_seguimiento_admin.sql',import.meta.url),'utf8');
  await db.exec(migration);await db.exec(migration);
  const item=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion,estado) values('Apple','iPhone','Seguimiento SQL',9000,'Apartado') returning id")).rows[0];
  const quote=(await db.query("insert into public.cotizaciones_leads(cliente_nombre,cliente_whatsapp,equipo_marca,equipo_modelo,tipo_operacion,inventario_id,trade_in_aprobado_en) values('Prueba SQL','5500000000','Apple','iPhone','Trade-In',$1,now()) returning id",[item.id])).rows[0];
  const c=(await db.query("insert into public.citas(cotizacion_id,inventario_id,cliente_nombre,cliente_whatsapp,fecha_hora,lugar,duracion_minutos,estado_cita) values($1,$2,'Prueba SQL','5500000000','2060-05-03 10:00:00-06','Tienda STACK',30,'Agendada') returning id",[quote.id,item.id])).rows[0];
  const save=async input=>(await db.query('select public.atender_cita_admin_stack($1::jsonb) as result',[JSON.stringify({id:c.id,...input})])).rows[0].result;
  await assert.rejects(save({estado_cita:'Cancelada'}),/conservar o liberar/);
  assert.equal((await db.query('select estado_cita from public.citas where id=$1',[c.id])).rows[0].estado_cita,'Agendada');
  const competing=(await db.query("insert into public.citas(inventario_id,cliente_nombre,cliente_whatsapp,fecha_hora,lugar,duracion_minutos,estado_cita) values($1,'Otro','5511111111','2060-05-03 11:00:00-06','Tienda STACK',30,'Agendada') returning id",[item.id])).rows[0];
  await assert.rejects(save({estado_cita:'Cancelada',decision_apartado:'liberar'}),/otro compromiso/);
  assert.equal((await db.query('select estado_cita from public.citas where id=$1',[c.id])).rows[0].estado_cita,'Agendada');
  await save({estado_cita:'Cancelada',decision_apartado:'conservar'});
  assert.equal((await db.query('select estado from public.inventario where id=$1',[item.id])).rows[0].estado,'Apartado');
  await assert.rejects(save({cerrar_operacion:true,motivo_cierre:'',decision_apartado:'conservar'}),/motivo/);
  await db.query("update public.citas set estado_cita='Cancelada' where id=$1",[competing.id]);
  const closed=await save({cerrar_operacion:true,motivo_cierre:'No hubo acuerdo',decision_apartado:'liberar'});
  assert.equal(closed.motivo_cierre,'No hubo acuerdo');assert.ok(closed.seguimiento_cerrado_en);
  assert.equal((await db.query('select estado from public.inventario where id=$1',[item.id])).rows[0].estado,'Stock');
  assert.equal((await db.query('select resultado_operacion,motivo_cierre from public.cotizaciones_leads where id=$1',[quote.id])).rows[0].resultado_operacion,'Compra no concretada');
  await assert.rejects(save({estado_cita:'Agendada'}),/ya está cerrada/);
  // A visit without a quote must also preserve the closure reason.
  const direct=(await db.query("insert into public.citas(cliente_nombre,cliente_whatsapp,fecha_hora,lugar,duracion_minutos,estado_cita) values('Directa','5500000000','2060-05-03 12:00:00-06','Tienda STACK',30,'Asistió') returning id")).rows[0];
  const result=(await db.query('select public.atender_cita_admin_stack($1::jsonb) as result',[JSON.stringify({id:direct.id,cerrar_operacion:true,motivo_cierre:'Visita informativa'})])).rows[0].result;
  assert.equal(result.estado_cita,'Completada');assert.equal(result.motivo_cierre,'Visita informativa');
  for(const role of ['anon','authenticated']) {
    await db.exec('set role '+role);
    await assert.rejects(db.query('select public.cerrar_cotizacion_admin_stack($1,$2::jsonb)',[quote.id,'{}']),/permission denied/);
    await assert.rejects(db.query('select public.atender_cita_admin_stack($1::jsonb)',['{}']),/permission denied/);
    await assert.rejects(db.query('select public.resolver_apartado_admin_stack($1,null,null,$2)',[item.id,'liberar']),/permission denied/);
    await db.exec('reset role');
  }
  console.log('SQL verificado: migración repetible, motivos, apartados con conflictos, reversión de cambios y permisos administrativos.');
} catch(error) { console.error('SQL falló:',error.message,error.where || ''); process.exitCode=1; } finally { await db.close(); }
