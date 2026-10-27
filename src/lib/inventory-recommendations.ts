import { mexicoDate } from './appointment-calendar.ts';
import type { DataRecord } from '../types/runtime.ts';
import { similarAvailableProducts } from './catalog-experience.ts';

export interface RecommendationSettings { mode:'related'|'manual'|'promotion'|'hidden'; productIds:string[]; otherCategories:boolean }
export const defaultRecommendations:RecommendationSettings={mode:'related',productIds:[],otherCategories:false};
export function inventoryAge(item:DataRecord,now=Date.now()) {
  const day=String(item.fecha_compra||'').slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
  const date=Date.parse(`${day}T12:00:00-06:00`);
  if(!Number.isFinite(date)||mexicoDate(date)!==day)return null;
  const days=Math.floor((Date.parse(`${mexicoDate(now)}T12:00:00-06:00`)-date)/86400000);
  return days<0?null:days;
}
export function inventoryAgeLevel(days:number) { return days<=10?'fresh':days<=17?'late':'stale'; }
export function validateRecommendations(value:unknown):RecommendationSettings {
  const input=value as Partial<RecommendationSettings>|null;
  if(!input||!['related','manual','promotion','hidden'].includes(String(input.mode))||!Array.isArray(input.productIds)||input.productIds.length>3||input.productIds.some(id=>typeof id!=='string'||!id||id.length>100)||new Set(input.productIds).size!==input.productIds.length||typeof input.otherCategories!=='boolean')throw new Error('Revisa el modo y los tres espacios de recomendaciones. No repitas equipos.');
  return {mode:input.mode!,productIds:[...input.productIds],otherCategories:input.otherCategories};
}
export function recommendedProducts(items:DataRecord[],selected:DataRecord,settings:RecommendationSettings=defaultRecommendations,now=Date.now()) {
  const available=items.filter(i=>i.id!==selected.id&&i.estado==='Stock'&&i.visible_catalogo!==false&&!i.eliminado_en);
  if(settings.mode==='hidden')return [];
  if(settings.mode==='manual')return settings.productIds.map(id=>available.find(i=>i.id===id)).filter((i):i is DataRecord=>!!i);
  if(settings.mode==='promotion')return available.filter(i=>(settings.otherCategories||i.familia===selected.familia)&&(inventoryAge(i,now)??-1)>=11)
    .sort((a,b)=>inventoryAge(b,now)!-inventoryAge(a,now)!||String(a.id).localeCompare(String(b.id))).slice(0,3);
  return similarAvailableProducts(items,selected);
}
