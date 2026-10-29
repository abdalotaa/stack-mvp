import C, { type CSVData } from './core.ts';
import type { DataRecord } from '../types/runtime.ts';
import { comparableModel } from './reference-matching.ts';

export const advisorMessage = 'Un asesor de STACK te ayudará a valorar este producto.';
export const normalizeCapacity = (value: unknown) => String(value ?? '').toUpperCase().replace(/\s/g, '');
export const catalogFamilies = ['iPhone','Android','iPad','Tablets','MacBook','Computadoras','Consolas','Juegos','Accesorios'];
export const customerEquipmentFamilies = catalogFamilies.filter(f=>!['Juegos','Accesorios'].includes(f));
const accessoryName = /\b(case|wallet|adapter|adaptador|cable|charger|charging|cargador|buds|airpods|headset|headphones|s-pen|pencil|nunchuk|controller|gamepad|cradle|stand|meter|dock|sensor|volante|amiibo|mando|remote|joy-con|teclado|keyboard|funda|cartera|protector|correa|cover|mouse|raton|microfono|microphone|irig|bateria externa|power bank|mag\s?safe|finewoven)\b/i;
export function customerEquipmentReference(row:DataRecord) {
  return customerEquipmentFamilies.includes(row.familia) && customerEquipmentFamilies.includes(sourceFamily(String(row.categoria||row.familia),String(row.modelo||''),String(row.box_id||'')));
}
/** Source categories are unreliable: a complete product needs supporting model/storage data. */
export function sourceEquipmentReference(row:DataRecord) {
  if(!customerEquipmentReference(row)||accessoryName.test(String(row.modelo)))return false;
  if(row.familia==='Consolas')return /^(?:(?:sony|microsoft|nintendo)\s+)?(?:playstation\s*[1-5]|xbox\s*(?:360|one|series)|switch|wii|[23]ds|dsi?|gamecube|game\s?boy|psp|ps\s?vita)\b/i.test(String(row.modelo).trim());
  if(!String(row.capacidad||'').trim())return false;
  if(row.familia==='iPhone')return /^(?:apple\s+)?iphone\s+(?:\d{1,2}|se)\b/i.test(row.modelo);
  if(row.familia==='MacBook')return /^(?:apple\s+)?macbook\s+(?:air|pro)\b/i.test(row.modelo);
  if(row.familia==='iPad')return /^(?:apple\s+)?ipad\b/i.test(row.modelo);
  return true;
}
export function customerModelName(row:DataRecord):string {
  const model=String(row.modelo||'');
  if(row.familia==='iPhone')return model.match(/\biPhone\s+(?:\d{1,2}(?:\s+(?:Pro\s+Max|Pro|Plus|Mini|Air))?|SE(?:\s*\([^)]*\))?)/i)?.[0]||model;
  return model.replace(/^Apple\s+/i,'').replace(/[,/\s]+[ABC]$/,'').trim();
}
export function sourceFamily(category: string, name: string, box: string) {
  if (/^[AS]ACC/i.test(box) || accessoryName.test(name) && !/\b(consola|console)\b/i.test(name)) return 'Accesorios';
  if (['PlayStation','Xbox','Nintendo'].includes(category)) return /\b(consola|console|playstation [1-5]|xbox (one|series|360)|switch (lite|oled)|wii (u|consola))\b/i.test(name) ? 'Consolas' : 'Juegos';
  return ({Laptops:'Computadoras','Consolas Portátiles':'Consolas'} as Record<string,string>)[category] || category;
}
export function prepareMasterCSV(parsed: CSVData) {
  const required=['Categoria','Marca','Modelo','BoxID','Efectivo','Vale','Venta','FechaExtraccion'];
  if (required.some(k=>!parsed.headers.includes(k))) throw new Error('El archivo STACK_MASTER necesita Categoria, Marca, Modelo, BoxID, Efectivo, Vale, Venta y FechaExtraccion.');
  const rows: DataRecord[]=[], excluded: {line:number;reason:string}[]=[], seen=new Set<string>();
  for (const [index,r] of parsed.rows.entries()) {
    const reject=(reason:string)=>excluded.push({line:index+2,reason});
    if (!r.Efectivo.trim() || !Number.isFinite(Number(r.Efectivo)) || Number(r.Efectivo)<0) { reject('Efectivo inválido'); continue; }
    if (Number(r.Efectivo)===0) { reject('Efectivo en cero'); continue; }
    if (!r.BoxID || r.BoxID.length>100 || !r.Modelo || r.Modelo.length>200 || !r.Marca || seen.has(r.BoxID)) { reject('Identidad incompleta o BoxID repetido'); continue; }
    if (![r.Vale,r.Venta].every(v=>v.trim()!=='' && Number.isFinite(Number(v)) && Number(v)>=0) || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(r.FechaExtraccion)) { reject('Precios o fecha de extracción inválidos'); continue; }
    seen.add(r.BoxID);
    const family=sourceFamily(r.Categoria,r.Modelo,r.BoxID), grade=r.Modelo.match(/(?:[\s,\/])([ABC])$/)?.[1]||'';
    // Keep the complete source description. Never use the first GB value as storage: it may be RAM.
    const capacity=family==='Juegos'||family==='Accesorios'?'':r.Modelo.match(/(\d+(?:[.,]\d+)?\s*(?:GB|TB))\s*(?:SSD|HDD)/i)?.[1]||(['iPhone','Android','iPad','Tablets','Consolas'].includes(family)?[...r.Modelo.matchAll(/\b(\d+\s*(?:GB|TB))\b/gi)].at(-1)?.[1]||'':'');
    rows.push({box_id:r.BoxID,marca:r.Marca,modelo:r.Modelo,modelo_base:comparableModel(r.Modelo,family),categoria:r.Categoria,familia:family,capacidad:normalizeCapacity(capacity),clasificacion:grade,
      precio_referencia:Number(r.Efectivo),precio_vale:Number(r.Vale),precio_venta_estimado:Number(r.Venta),fecha_extraccion:r.FechaExtraccion,
      requiere_revision:!catalogFamilies.includes(family)||family==='Juegos'||!grade||r.Marca==='Otra'||(['iPhone','iPad','MacBook'].includes(family)&&r.Marca!=='Apple')});
  }
  return {rows,excluded,total:parsed.rows.length};
}
export function validateCatalogRows(value: unknown): DataRecord[] {
  if (!Array.isArray(value)||!value.length||value.length>1000) throw new Error('Importa entre 1 y 1000 referencias por lote.');
  return value.map(r=>{
    if (!r || typeof r.box_id!=='string'||!r.box_id||r.box_id.length>100||typeof r.modelo!=='string'||!r.modelo||r.modelo.length>200||typeof r.marca!=='string'||!r.marca||typeof r.familia!=='string'||typeof r.categoria!=='string'||typeof r.capacidad!=='string'||!['','A','B','C'].includes(r.clasificacion)||typeof r.requiere_revision!=='boolean') throw new Error('Revisa la identidad de las referencias.');
    for(const k of ['precio_referencia','precio_vale','precio_venta_estimado']) if(typeof r[k]!=='number'||!Number.isFinite(r[k])||r[k]<0||(k==='precio_referencia'&&r[k]===0))throw new Error('La referencia debe tener Efectivo positivo y precios válidos.');
    if(typeof r.fecha_extraccion!=='string'||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(r.fecha_extraccion))throw new Error('Fecha de extracción inválida.');
    return {...Object.fromEntries(['box_id','marca','modelo','categoria','familia','capacidad','clasificacion','precio_referencia','precio_vale','precio_venta_estimado','fecha_extraccion','requiere_revision'].map(k=>[k,r[k]])),modelo_base:comparableModel(r.modelo,r.familia)};
  });
}
export function publicReference(row:DataRecord) {
  return Object.fromEntries(['box_id','marca','modelo','familia','capacidad','clasificacion','categoria','requiere_revision'].map(k=>[k,row[k]]));
}
export function filterPriceCatalog(rows:DataRecord[],query='',category='',page=0) {
  const q=C.slug(query), filtered=rows.filter(r=>(!category||r.familia===category)&&(!q||C.slug(`${r.modelo} ${r.marca} ${r.box_id}`).includes(q))).sort((a,b)=>String(a.box_id).localeCompare(String(b.box_id)));
  return {items:filtered.slice(page*30,page*30+30),hasMore:filtered.length>(page+1)*30,total:filtered.length};
}
