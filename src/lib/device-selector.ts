import type { DataRecord } from '../types/runtime.ts';
import { customerEquipmentView } from './customer-equipment.ts';
import { customerModelName } from './price-catalog.ts';

/**
 * Vista amigable del catálogo de precios para el selector de "Vender mi equipo".
 * Solo cambia lo que ve el cliente: la variante elegida conserva su nombre de
 * origen (customerModelName) para que el cálculo de la oferta no cambie.
 */
export interface ModelGroup { key:string; familia:string; marca:string; name:string; tag:string; variants:DataRecord[] }

const colors = /\b(negro|negra|blanco|blanca|plata|plateado|gris(?:\s+espacial)?|space\s+gr[ae]y|silver|black|white|gold|dorado|oro|rosa|rose|pink|azul(?:\s+(?:cielo|medianoche|alpino|sierra|pac[ií]fico))?|blue|rojo|red|verde|green|morado|purple|amarillo|yellow|medianoche|midnight|starlight|blanco\s+estelar|estelar|grafito|graphite|titanio(?:\s+(?:natural|negro|blanco|azul|desierto))?|titanium|natural|desierto|lavanda|coral|crema|cream|violeta|ultramarino|teal|sage|salvia)\b/gi;
const noise = /\b(libre|desbloqueado|unlocked|reacondicionado|seminuevo|nuevo|usado|open\s*box|sin\s+caja|con\s+caja|telcel|movistar|at&t|iusacell|lusacell|unefon|verizon|sprint|dual\s+sim|esim)\b/gi;
// Códigos de modelo y de pieza: A2588, SM-S921B, MLY33LL/A, MK2K3E/A…
const codes = /\b(?:[A-Z]{1,3}-[A-Z0-9]{3,}|A\d{4}|[A-Z0-9]{4,}(?:LL|E|LZ|CL|BE|LE)\/A|(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{7,})\b/g;
const brands = /^(?:Apple|Samsung|Google|Motorola|Xiaomi|Nokia|Huawei|Honor|Oppo|Vivo|OnePlus|Realme|Nothing|ZTE|TCL|Dell|HP|Lenovo|Asus|Acer|Sony|Microsoft|Nintendo)\s+/i;

export const familyIcon = (family:string) => ({iPhone:'smartphone',Android:'smartphone',iPad:'tablet',Tablets:'tablet',MacBook:'laptop',Computadoras:'laptop',Consolas:'gamepad-2'} as Record<string,string>)[family]||'package';
export const familyLabel = (family:string) => ({MacBook:'Mac',Computadoras:'Laptop',Consolas:'Consola',Tablets:'Tablet'} as Record<string,string>)[family]||family;

export function connectivity(row:DataRecord) {
  if(!['iPad','Tablets'].includes(row.familia))return '';
  const raw=String(row.modelo||'');
  if(/\b(cellular|lte|4g|5g)\b/i.test(raw))return 'Wi‑Fi + Cellular';
  return /\bwi[ -]?fi\b/i.test(raw)?'Wi‑Fi':'';
}
const screen = (row:DataRecord) => row.familia==='MacBook'?String(row.modelo||'').match(/\/(\d{2}(?:[.,]\d+)?)\s*["″']/)?.[1]?.replace(',','.')||'':'';

/** Nombre corto y legible, sin códigos, colores, operador ni grado. */
export function displayModelName(row:DataRecord):string {
  let name=customerEquipmentView(row).model;
  name=name.replace(/\([^)]*\b(?:CPU|GPU|núcleos|cores)\b[^)]*\)/gi,' ')
    .replace(codes,' ').replace(colors,' ').replace(noise,' ')
    .replace(/\b(?:wi[ -]?fi|cellular|lte|4g|5g)\b/gi,' ').replace(/\b\d+(?:[.,]\d+)?\s*(?:GB|TB)\b(?:\s*(?:RAM|SSD|HDD))?/gi,' ')
    .replace(/[,/|+]+/g,' ').replace(/\(\s*\)/g,' ').replace(/\s+[ABC]$/,'').replace(brands,'').replace(/\s{2,}/g,' ').replace(/^[\s\-–·]+|[\s\-–·]+$/g,'').trim();
  const inches=screen(row);if(inches)name+=` ${inches}″`;
  return name||customerModelName(row);
}

/** Agrupa variantes por modelo: cada modelo aparece una sola vez en los resultados. */
export function groupModels(rows:DataRecord[]):ModelGroup[] {
  const groups=new Map<string,ModelGroup>();
  for(const row of rows) {
    const name=displayModelName(row),tag=connectivity(row),key=[row.familia,name.toLowerCase(),tag].join('|');
    const group=groups.get(key);
    if(group){if(!group.variants.some(v=>v.box_id===row.box_id&&v.modelo===row.modelo))group.variants.push(row);}
    else groups.set(key,{key,familia:row.familia,marca:row.marca,name,tag,variants:[row]});
  }
  return [...groups.values()];
}

const bytes = (value:string) => { const m=value.match(/^([\d.,]+)\s*(GB|TB)$/i); return m?Number(m[1].replace(',','.'))*(m[2].toUpperCase()==='TB'?1024:1):Number.MAX_SAFE_INTEGER; };
export const sortMemory = (values:string[]) => [...new Set(values.filter(Boolean))].sort((a,b)=>bytes(a)-bytes(b));
export const capacityOptions = (group:ModelGroup) => sortMemory(group.variants.map(v=>customerEquipmentView(v).capacity));
export const ramOptions = (group:ModelGroup,capacity='') => sortMemory(group.variants.filter(v=>!capacity||customerEquipmentView(v).capacity===capacity).map(v=>customerEquipmentView(v).ram));

/** Configuración de CPU/GPU cuando la misma capacidad y RAM tienen varias versiones (Mac). */
export const configurationOf = (row:DataRecord) => String(row.modelo||'').match(/\(([^)]*CPU[^)]*GPU[^)]*)\)/i)?.[1]?.trim()||'';
export function configurationOptions(group:ModelGroup,capacity:string,ram:string) {
  return [...new Set(matching(group,capacity,ram).map(configurationOf).filter(Boolean))];
}
function matching(group:ModelGroup,capacity:string,ram:string) {
  return group.variants.filter(v=>{const view=customerEquipmentView(v);return (!capacity||view.capacity===capacity)&&(!ram||!view.ram||view.ram===ram);});
}
/** Variante de referencia para la combinación elegida; prefiere equipos libres. */
export function pickVariant(group:ModelGroup,capacity:string,ram='',configuration=''):DataRecord|undefined {
  const rows=matching(group,capacity,ram).filter(v=>!configuration||configurationOf(v)===configuration);
  return rows.find(v=>!/\b(telcel|movistar|at&t|iusacell|lusacell|unefon|verizon|sprint)\b/i.test(String(v.modelo)))||rows[0];
}

const familyOrder=['iPhone','iPad','MacBook','Android','Tablets','Computadoras','Consolas'];
const searchText=(value:string)=>value.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
/**
 * Modelos para el buscador del cliente. Con un tipo de equipo elegido basta una
 * letra (o nada) para listar sus modelos; sin tipo se piden al menos 2 letras.
 * Las palabras pueden ir en cualquier orden ("pro 15" encuentra "iPhone 15 Pro").
 */
export function searchModels(rows:DataRecord[],query='',family='',limit=40):{groups:ModelGroup[];more:boolean} {
  const words=searchText(query).split(/[^a-z0-9]+/).filter(Boolean);
  if(!family&&words.join('').length<2)return {groups:[],more:false};
  const filtered=rows.filter(r=>(!family||r.familia===family)&&words.every(w=>searchText(`${r.modelo} ${r.marca} ${displayModelName(r)}`).includes(w)));
  const groups=groupModels(filtered).sort((a,b)=>(familyOrder.indexOf(a.familia)-familyOrder.indexOf(b.familia))||b.name.localeCompare(a.name,'es',{numeric:true}));
  return {groups:groups.slice(0,limit),more:groups.length>limit};
}
/** Variante de referencia que conserva la condición elegida cuando el catálogo la tiene. */
export function pickVariantForGrade(group:ModelGroup,capacity:string,ram:string,configuration:string,grade:string):DataRecord|undefined {
  const base=pickVariant(group,capacity,ram,configuration);if(!base||!grade)return base;
  const view=customerEquipmentView(base);
  return group.variants.find(v=>v.clasificacion===grade&&customerModelName(v)===customerModelName(base)&&customerEquipmentView(v).capacity===view.capacity)||base;
}
