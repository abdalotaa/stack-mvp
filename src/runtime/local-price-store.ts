import { filterPriceCatalog } from '../lib/price-catalog.ts';
import type { DataRecord } from '../types/runtime.ts';
const open=()=>new Promise<IDBDatabase>((resolve,reject)=>{
  const request=indexedDB.open('stack_price_catalog_v1',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('references',{keyPath:'box_id'});
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(new Error('No pudimos abrir el catálogo local.'));
});
export async function localCatalogRows() {const db=await open();try{return await new Promise<DataRecord[]>((resolve,reject)=>{const r=db.transaction('references').objectStore('references').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{db.close();}}
export async function localReference(box:string) {const db=await open();try{return await new Promise<DataRecord|undefined>((resolve,reject)=>{const r=db.transaction('references').objectStore('references').get(box);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{db.close();}}
export async function saveLocalCatalog(rows:DataRecord[]) {
  const db=await open();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('references','readwrite');for(const row of rows)tx.objectStore('references').put({...row,ultima_actualizacion:new Date().toISOString()});tx.oncomplete=()=>resolve();tx.onerror=()=>reject(new Error('No hay espacio para guardar el catálogo local.'));tx.onabort=()=>reject(new Error('No se guardó el lote del catálogo local.'));});return {count:rows.length};}finally{db.close();}
}
export async function searchLocalCatalog(q:string,page:number,family:string) {return filterPriceCatalog(await localCatalogRows(),q,family,page);}
