import C, { type Config } from './core.ts';
import { productFacts } from './catalog-experience.ts';
import type { DataRecord } from '../types/runtime.ts';

export function productPhotos(item:DataRecord):string[] {
  const photos=(Array.isArray(item.imagenes)?item.imagenes:[]).filter((p:unknown)=>typeof p==='string'&&/^(https?:\/\/|\/(?!\/)|assets\/|data:image\/(?:jpeg|png|webp);base64,)/.test(p as string)).map((p:string)=>p.startsWith('assets/')?'/'+p:p);
  return photos.length?photos:['/assets/sin-fotografia.svg'];
}
const normalize=(v:unknown)=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function availableProductChoices(inventory:DataRecord[],query='',family='') {
  const terms=normalize(query).trim().split(/\s+/).filter(Boolean);
  return inventory.filter(i=>i.estado==='Stock'&&(!family||i.familia===family)&&terms.every(t=>normalize([i.modelo,i.marca,i.sku,...Object.values(i.especificaciones||{})].join(' ')).includes(t)));
}
export function productPreview(item:DataRecord,config:Config) {
  const facts=productFacts(item,config).filter(([key])=>['Condición','Capacidad','RAM','Procesador','Color','Batería','Características'].includes(key));
  return `<article class="customer-product-card"><img src="${C.escape(productPhotos(item)[0])}" alt="${C.escape(item.modelo)}"><div><small>Equipo que te interesa</small><strong>${C.escape(item.modelo)}</strong><span class="customer-product-price">${C.money(item.precio_publicacion)} MXN</span><ul>${facts.map(([key,value])=>`<li>${C.escape(key)}: ${C.escape(value)}</li>`).join('')}</ul><button type="button" class="secondary" data-review-product="${C.escape(item.id)}">Revisar mi equipo</button></div></article>`;
}
export function productReview(item:DataRecord,config:Config) {
  const photos=productPhotos(item),e=C.escape;
  return `<header><div><small>Tu selección de STACK</small><h2 id="customer-product-heading">${e(item.modelo)}</h2><p>${C.money(item.precio_publicacion)} MXN</p></div><button type="button" class="secondary" data-close-product aria-label="Cerrar detalles del equipo">Cerrar</button></header><div class="customer-product-gallery"><img class="customer-product-main-photo" src="${e(photos[0])}" alt="${e(item.modelo)} · Foto 1"><div class="customer-product-thumbs" aria-label="Fotos del equipo">${photos.map((url,index)=>`<button type="button" data-product-photo="${index}" aria-label="Ver foto ${index+1}" aria-pressed="${index===0}"><img src="${e(url)}" alt="" loading="lazy"></button>`).join('')}</div>${photos[0]==='/assets/sin-fotografia.svg'?'<p>Este equipo todavía no tiene fotografías. Puedes confirmarlas con STACK.</p>':''}</div><dl>${productFacts(item,config).map(([key,value])=>`<div><dt>${e(key)}</dt><dd>${e(value)}</dd></div>`).join('')}</dl>`;
}
