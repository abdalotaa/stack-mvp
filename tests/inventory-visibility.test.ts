import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import { isInventoryPublished, setLocalInventoryVisibility } from '../src/lib/inventory-visibility.ts';
import { updateLocalQuoteIntent } from '../src/lib/trade-in.ts';
import type { LocalDatabase } from '../src/types/runtime.ts';
function fixture():LocalDatabase{return {config:structuredClone(C.defaults),inventario:[{id:'i',estado:'Apartado',modelo:'iPhone 17'}],cotizaciones_leads:[{id:'q',inventario_id:'i',resultado_operacion:'Aceptado'}],citas:[{id:'c',inventario_id:'i',cotizacion_id:'q'}],precios_referencia:[],eventos_analitica:[]};}
test('Ocultar y volver a mostrar conservan el estado, cotizaciones y citas del equipo',()=>{
 const db=fixture(),before=structuredClone({quotes:db.cotizaciones_leads,appointments:db.citas});
 assert.equal(isInventoryPublished(db.inventario[0]),true);
 setLocalInventoryVisibility(db,'i',false);assert.equal(isInventoryPublished(db.inventario[0]),false);assert.equal(db.inventario[0].estado,'Apartado');
 assert.deepEqual({quotes:db.cotizaciones_leads,appointments:db.citas},before);
 setLocalInventoryVisibility(db,'i',true);assert.equal(isInventoryPublished(db.inventario[0]),true);assert.equal(db.inventario.length,1);
});
test('No permite seleccionar un equipo oculto en un nuevo Trade-In',()=>{
 const db=fixture();db.citas=[];db.inventario[0].estado='Stock';db.inventario[0].visible_catalogo=false;db.cotizaciones_leads=[{id:'q',estado_cotizacion:'Pendiente',tipo_operacion:'Trade-In'}];
 assert.throws(()=>updateLocalQuoteIntent(db,'q','Trade-In','i'),/no está disponible/);
});
test('Rechaza visibilidad inválida y equipos inexistentes sin alterar inventario',()=>{
 const db=fixture();assert.throws(()=>setLocalInventoryVisibility(db,'missing',false),/no encontrado/);
 assert.throws(()=>setLocalInventoryVisibility(db,'i','false' as unknown as boolean),/Visibilidad inválida/);
 assert.equal(db.inventario[0].visible_catalogo,undefined);
});
