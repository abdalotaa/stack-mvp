import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.argv[2]?pathToFileURL(resolve(process.argv[2])).href:'@electric-sql/pglite');
const db=new PGlite();
try{
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema public,auth to anon,authenticated,service_role;`);
  await db.exec(fs.readFileSync(new URL('../../supabase/STACK_ACTIVAR_SUPABASE.sql',import.meta.url),'utf8'));
  const migration=fs.readFileSync(new URL('../../supabase/migrations/20261026010000_solicitud_completa_cliente.sql',import.meta.url),'utf8');await db.exec(migration);await db.exec(migration);
  const simplified=fs.readFileSync(new URL('../../supabase/migrations/20261026020000_formulario_equipo_simplificado.sql',import.meta.url),'utf8');await db.exec(simplified);await db.exec(simplified);
  await db.exec(`update public.configuracion_stack set valor=valor||'{"legal_aprobado":true,"version_privacidad":"prueba","privacidad":"Aviso aprobado de prueba"}'::jsonb where clave='principal'`);
  const item=(await db.query("insert into public.inventario(marca,familia,modelo,precio_publicacion,estado) values('Apple','iPhone','QA solicitud',9000,'Stock') returning id")).rows[0];
  const quote={cliente_nombre:'QA solicitud completa',cliente_whatsapp:'5500000000',equipo_marca:'Apple',equipo_familia:'iPhone',equipo_modelo:'iPhone 15',clasificacion_declarada:'B',
    especificaciones_declaradas:{familia:'iPhone',marca:'Apple',modelo:'iPhone 15',capacidad:'128 GB',clasificacion:'B',bateria:90,funcional:'Sí',bloqueo:'No',pantalla_rota:'No',piezas_cambiadas:'No',accesorios:'Solo equipo'},
    accesorios_declarados:'Solo equipo',monto_oferta_preliminar:null,tipo_operacion:'Venta a STACK',consentimiento_version:'prueba'};
  const payload={solicitud_publica_id:crypto.randomUUID(),solicitud_publica_hash:'a'.repeat(64),tipo:'Venta a STACK',fecha_hora:'2030-10-15T10:00:00-06:00',lugar:'Tienda STACK',preferencia_recepcion_valor:'Transferencia',consentimiento_version:'prueba',monto_visto:null};
  const submit=async(p,q=quote)=>(await db.query('select public.enviar_solicitud_cliente_stack($1::jsonb,$2::jsonb) as result',[JSON.stringify(p),q?JSON.stringify(q):null])).rows[0].result;
  const before=async()=>(await db.query('select (select count(*)::integer from public.citas) as citas,(select count(*)::integer from public.cotizaciones_leads) as cotizaciones')).rows[0];
  const initial=await before();
  await assert.rejects(submit({...payload,fecha_hora:null}),/Fecha|fecha/);assert.deepEqual(await before(),initial);
  const saved=await submit(payload);assert.equal(saved.estado_cita,'Pendiente de confirmación');assert.ok(saved.cotizacion_id);
  const counts=await before();assert.equal((await submit(payload)).id,saved.id);assert.deepEqual(await before(),counts);
  // A retry after a lost response returns the original request, even if the price changed later.
  assert.equal((await submit(payload,{...quote,monto_oferta_preliminar:999})).id,saved.id);
  await assert.rejects(submit({...payload,solicitud_publica_hash:'b'.repeat(64)}),/ya fue enviada/);
  await assert.rejects(submit({...payload,solicitud_publica_id:crypto.randomUUID()}),/Horario ocupado/);assert.deepEqual(await before(),counts);
  await assert.rejects(submit({...payload,solicitud_publica_id:crypto.randomUUID(),fecha_hora:'2030-10-15T10:30:00-06:00',monto_visto:999}),/oferta se actualizó/);assert.deepEqual(await before(),counts);
  const trade=await submit({...payload,solicitud_publica_id:crypto.randomUUID(),fecha_hora:'2030-10-15T11:00:00-06:00',preferencia_recepcion_valor:'Trade-In',inventario_id:item.id},{...quote,tipo_operacion:'Trade-In'});
  assert.equal(trade.preferencia_recepcion_valor,'Trade-In');assert.equal((await db.query('select estado from public.inventario where id=$1',[item.id])).rows[0].estado,'Stock');
  const purchase=await submit({...payload,solicitud_publica_id:crypto.randomUUID(),fecha_hora:'2030-10-15T12:00:00-06:00',tipo:'Compra',inventario_id:item.id,cliente_nombre:'QA compra',cliente_whatsapp:'5500000000',preferencia_recepcion_valor:null},null);
  assert.equal(purchase.cotizacion_id,null);assert.equal((await db.query('select estado from public.inventario where id=$1',[item.id])).rows[0].estado,'Apartado');
  const minimal={...quote,especificaciones_declaradas:{familia:'iPhone',marca:'Apple',modelo:'iPhone 15',capacidad:'128 GB',clasificacion:'B'},accesorios_declarados:null};
  const simple=await submit({...payload,solicitud_publica_id:crypto.randomUUID(),fecha_hora:'2030-10-15T12:30:00-06:00'},minimal);assert.equal(simple.estado_cita,'Pendiente de confirmación');
  const confirmed=(await db.query('select public.guardar_cita_admin_stack($1::jsonb) as result',[JSON.stringify({id:simple.id,estado_cita:'Agendada'})])).rows[0].result;assert.equal(confirmed.estado_cita,'Agendada');
  const savedQuote=(await db.query('select especificaciones_declaradas from public.cotizaciones_leads where id=$1',[simple.cotizacion_id])).rows[0];assert.equal(savedQuote.especificaciones_declaradas.bateria,undefined);
  await db.query('select public.guardar_revision_cotizacion_stack($1,$2::jsonb)',[simple.cotizacion_id,JSON.stringify({resultado_operacion:'Pendiente',revision_equipo:{bateria:90,funcional:'Sí'}})]);
  const reviewed=(await db.query('select especificaciones_declaradas from public.cotizaciones_leads where id=$1',[simple.cotizacion_id])).rows[0];assert.equal(reviewed.especificaciones_declaradas._revision_presencial.bateria,90);assert.equal(reviewed.especificaciones_declaradas.bateria,undefined);
  for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(submit(payload),/permission denied/);await db.exec('reset role');}
  console.log('SQL cliente verificado: envío completo, reversión sin registros huérfanos, reintentos sin duplicar, oferta actualizada, compra, Trade-In y permisos.');
}catch(error){console.error('SQL cliente falló:',error.message,error.where||'');process.exitCode=1;}finally{await db.close();}
