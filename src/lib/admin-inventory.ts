import { inventoryAge, inventoryAgeLevel } from './inventory-recommendations.ts';
import type { DataRecord } from '../types/runtime.ts';

export type InventoryOrder='priority'|'green'|'yellow'|'price-desc'|'price-asc';
export function selectAdminInventory(items:DataRecord[],status='',order:InventoryOrder='priority',query='',now=Date.now()) {
  const normalize=(v:unknown)=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const search=normalize(query).trim();
  const colorOrders={priority:['stale','late','fresh'],green:['fresh','late','stale'],yellow:['late','stale','fresh']};
  return items.filter(i=>!i.eliminado_en&&i.estado!=='Vendido'&&(!status||i.estado===status)&&(!search||normalize(`${i.sku} ${i.marca} ${i.modelo}`).includes(search)))
    .sort((a,b)=>{
      if(order==='price-asc'||order==='price-desc'){
        const price=(i:DataRecord)=>i.precio_publicacion!=null&&Number.isFinite(Number(i.precio_publicacion))?Number(i.precio_publicacion):null;
        const x=price(a),y=price(b);if(x===null||y===null)return x===y?String(a.sku).localeCompare(String(b.sku)):x===null?1:-1;
        return (order==='price-asc'?x-y:y-x)||String(a.sku).localeCompare(String(b.sku));
      }
      const daysA=inventoryAge(a,now),daysB=inventoryAge(b,now),levels=colorOrders[order]||colorOrders.priority;
      const rank=(days:number|null)=>days===null?3:levels.indexOf(inventoryAgeLevel(days));
      return rank(daysA)-rank(daysB)||(order==='green'?(daysA??Infinity)-(daysB??Infinity):(daysB??-1)-(daysA??-1))||String(a.sku).localeCompare(String(b.sku));
    });
}
