import type { LocalDatabase } from '../types/runtime.ts';

export function inventoryDeletionSummary(db:LocalDatabase,id:string){
  const quotes=db.cotizaciones_leads.filter(q=>q.inventario_id===id);
  const ids=new Set(quotes.map(q=>q.id));
  const appointments=db.citas.filter(c=>c.inventario_id===id||ids.has(c.cotizacion_id));
  return {cotizaciones:quotes.length,citas:appointments.length};
}

export function deleteLocalInventory(db:LocalDatabase,id:string,linked:boolean,expected:{cotizaciones:number;citas:number}){
  if(typeof linked!=='boolean')throw new Error('Elige qué registros eliminar.');
  const item=db.inventario.find(i=>i.id===id&&!i.eliminado_en);
  if(!item)throw new Error('Equipo no encontrado o ya eliminado.');
  const counts=inventoryDeletionSummary(db,id);
  if(counts.cotizaciones!==expected.cotizaciones||counts.citas!==expected.citas)throw new Error('Los registros vinculados cambiaron. Cierra el aviso y vuelve a revisar.');
  if(linked){
    const ids=new Set(db.cotizaciones_leads.filter(q=>q.inventario_id===id).map(q=>q.id));
    db.citas=db.citas.filter(c=>c.inventario_id!==id&&!ids.has(c.cotizacion_id));
    db.cotizaciones_leads=db.cotizaciones_leads.filter(q=>!ids.has(q.id));
  }
  // Retain the internal row so historical links and recorded sales remain intact.
  item.eliminado_en=new Date().toISOString();item.visible_catalogo=false;
  return {id,cotizaciones:linked?counts.cotizaciones:0,citas:linked?counts.citas:0};
}
