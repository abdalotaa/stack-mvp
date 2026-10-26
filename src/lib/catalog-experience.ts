import type { DisplayProduct, DataRecord } from '../types/runtime.ts';
import type { Config } from './core.ts';

export interface CatalogFilters { query?:string;family?:string;brand?:string;availability?:string;minimum?:number|null;maximum?:number|null;capacity?:string;condition?:string;sort?:string }
const normalize=(v:unknown)=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-MX').trim();
export function catalogCapacity(product:DisplayProduct) {
  const specs=product.record?.especificaciones||{};
  const matches=[...String(specs.capacidad||specs.resumen||product.spec||'').matchAll(/(\d+(?:[.,]\d+)?)\s*(TB|GB)/gi)];
  const match=matches.at(-1);return match?`${Number(match[1].replace(',','.'))} ${match[2].toUpperCase()}`:null;
}
export function catalogPrice(product:DisplayProduct) { return Number(product.record?.precio_publicacion??product.price.replace(/[^\d.]/g,'')); }
export function selectCatalogProducts(products:DisplayProduct[],filters:CatalogFilters) {
  const query=normalize(filters.query);
  const rows=products.filter(p=>(!filters.family||filters.family==='Todos'||p.category===filters.family)&&(!filters.brand||filters.brand==='Todas'||p.brand===filters.brand)
    &&(!filters.availability||filters.availability==='Todos'||p.record?.estado===filters.availability)
    &&(!filters.condition||p.record?.clasificacion===filters.condition)&&(!filters.capacity||catalogCapacity(p)===filters.capacity)
    &&(filters.minimum==null||catalogPrice(p)>=filters.minimum)&&(filters.maximum==null||catalogPrice(p)<=filters.maximum)
    &&(!query||normalize([p.name,p.brand,p.spec,p.category,p.record?.sku].join(' ')).includes(query)));
  if(filters.sort==='price-asc'||filters.sort==='price-desc')rows.sort((a,b)=>{
    const x=catalogPrice(a),y=catalogPrice(b);if(!Number.isFinite(x))return 1;if(!Number.isFinite(y))return -1;
    return filters.sort==='price-asc'?x-y:y-x;
  });
  if(filters.sort==='name')rows.sort((a,b)=>a.name.localeCompare(b.name,'es-MX',{numeric:true}));
  return rows;
}
export function similarAvailableProducts(items:DataRecord[],selected:DataRecord,limit=3) {
  return items.filter(i=>i.id!==selected.id&&i.estado==='Stock'&&i.visible_catalogo!==false&&!i.eliminado_en)
    .sort((a,b)=>Number(b.familia===selected.familia)-Number(a.familia===selected.familia)||Number(b.marca===selected.marca)-Number(a.marca===selected.marca)||Math.abs(Number(a.precio_publicacion)-Number(selected.precio_publicacion))-Math.abs(Number(b.precio_publicacion)-Number(selected.precio_publicacion)))
    .slice(0,limit);
}

export function restoreCatalogFilters(value:unknown):CatalogFilters {
  const raw=value&&typeof value==='object'?value as Record<string,unknown>:{};
  const text=(key:string)=>typeof raw[key]==='string'?String(raw[key]).slice(0,120):'';
  const amount=(key:string)=>typeof raw[key]==='number'&&Number.isFinite(raw[key])&&Number(raw[key])>=0?Number(raw[key]):null;
  return {query:text('query'),family:text('family')||'Todos',brand:text('brand')||'Todas',availability:['Stock','Apartado','Vendido'].includes(text('availability'))?text('availability'):'Todos',
    minimum:amount('minimum'),maximum:amount('maximum'),capacity:text('capacity'),condition:['A','B','C'].includes(text('condition'))?text('condition'):'',sort:['price-asc','price-desc','name'].includes(text('sort'))?text('sort'):'default'};
}

export function productFacts(item:DataRecord,config:Config) {
  const specs=item.especificaciones||{}, battery=item.bateria_porcentaje;
  const batteryRelevant=battery!=null||config.familias[item.familia]?.bateria||config.familias[item.familia]?.ciclos;
  const rows:[string,unknown][]=[['Condición',({A:'A · Excelente',B:'B · Buena',C:'C · Con desgaste'} as Record<string,string>)[item.clasificacion]||'Por confirmar'],
    ['Marca',item.marca],['Capacidad',specs.capacidad],['RAM',specs.ram],['Procesador',specs.procesador],['Color',specs.color],['Características',specs.resumen],
    ['Batería',batteryRelevant?(battery!=null&&Number.isFinite(Number(battery))?`${battery}% de salud`:'Dato no informado; consúltalo con STACK'):null],['Ciclos de batería',item.bateria_ciclos],
    ['Marcas de uso',item.descripcion_estetica||'Consulta las fotografías y confirma los detalles con STACK.'],
    ['Accesorios incluidos',Array.isArray(item.accesorios_incluidos)&&item.accesorios_incluidos.filter(Boolean).length?item.accesorios_incluidos.filter(Boolean).join(', '):'Confirma con STACK qué incluye este equipo.'],
    ['Garantía',item.garantia||config.garantia||'Solicita el alcance y las condiciones a STACK antes de comprar.']];
  return rows.filter(([,value])=>value!==null&&value!==undefined&&value!=='');
}

export function storefrontFaq(config:Config):[string,string][] {
  return [
    ['¿Cómo solicito una visita?','Elige un equipo o cotiza el tuyo, completa los datos y selecciona lugar, día y horario. Al enviar recibirás un folio y un enlace privado. STACK te contactará por WhatsApp para confirmar la visita.'],
    ['¿Necesito una cuenta para consultar mi solicitud?','No. Guarda el enlace privado que aparece al enviar. Permite consultar el estado durante 30 días. No lo compartas: quien tenga el enlace podrá ver los datos de esa visita.'],
    ['¿Cuándo se confirma el valor de mi equipo?','El estimado se calcula con la información que proporcionas. La oferta preliminar es válida por 24 horas desde el envío de la solicitud. El monto final se confirma después de revisar el equipo en persona.'],
    ['¿Cómo funciona Trade-In?','Indica qué equipo entregas y cuál te interesa de STACK. Completa tus datos y solicita un horario. Revisaremos si tu equipo puede continuar; el valor, la diferencia y el apartado se confirman según la revisión y disponibilidad.'],
    ['¿Qué accesorios incluye cada equipo?','La ficha indica los accesorios incluidos. Los accesorios que aparezcan en fotografías no se incluyen salvo que estén indicados expresamente. Si falta información, confírmala con STACK antes de comprar.'],
    ['¿Qué garantía ofrecen?',config.garantia?.trim()?`${config.garantia.trim()} Consulta la ficha del equipo y confirma con STACK su alcance, exclusiones y cómo solicitar atención.`:'Consulta la garantía indicada en la ficha y confirma con STACK su alcance y condiciones antes de comprar. Si no está especificada, solicita esa información por WhatsApp.'],
    ['¿Cómo se acuerdan entrega y pago?','La entrega y las formas de pago de una compra se acuerdan directamente con STACK. Si vendes tu equipo, puedes indicar tu preferencia de efectivo, transferencia o Trade-In al solicitar la visita.'],
    ['¿Puedo pedir un cambio de horario?', 'Sí. Abre tu enlace privado y usa “Contactar o pedir un cambio por WhatsApp”. STACK acordará contigo la nueva fecha; pedir el cambio no modifica la cita automáticamente.'],
  ];
}
