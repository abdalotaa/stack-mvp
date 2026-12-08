// Shared, typed business rules used by the browser and the server API.
import type { RecommendationSettings } from './inventory-recommendations.ts';
import { comparableModel, compatibleVariant } from './reference-matching.ts';

type Numeric = number | string | null | undefined;
export interface Equipment {
  familia: string; marca: string; modelo: string; capacidad: string; clasificacion: string;
  box_id?: string;
  bateria?: Numeric; funcional?: string; bloqueo?: string; pantalla_rota?: string; piezas_cambiadas?: string;
}
export interface Reference {
  id?: string; marca: string; modelo: string; capacidad: string; clasificacion: string;
  precio_referencia: Numeric; precio_venta_estimado?: Numeric;
  box_id?: string; familia?: string; requiere_revision?: boolean; fecha_extraccion?: string; modelo_base?: string;
}
export interface Family {
  marcas: string[]; modelos: string[]; bateria?: boolean; ciclos?: boolean;
  ram?: boolean; procesador?: boolean; consola?: boolean;
}
export interface Offer { error?: string; sin_precio?: boolean; monto?: number; referencia_id?: string; referencias_usadas?: number; por_similares?: boolean; efectivo_promedio?: number }
export interface CSVData { headers: string[]; rows: Record<string, string>[] }
export interface Sale { precio_final_venta: Numeric; costo: Numeric; fecha_venta: string; fecha_compra: string }
  const eventos = {
    busqueda_realizada: 'Búsquedas realizadas', producto_visto: 'Productos vistos', clic_ficha: 'Clics en fichas', clic_whatsapp: 'Clics en WhatsApp',
    cotizacion_iniciada: 'Cotizaciones iniciadas', cotizacion_terminada: 'Cotizaciones terminadas', oferta_mostrada: 'Oferta mostrada',
    oferta_aceptada: 'Oferta aceptada', oferta_rechazada: 'Oferta rechazada', respuesta_rechazo_guardada: 'Información de rechazo',
    cita_iniciada: 'Cita iniciada', cita_agendada: 'Cita agendada', asistencia_registrada: 'Asistencia', inasistencia_registrada: 'Inasistencia',
    compra_concretada: 'Compra concretada por STACK', compra_no_concretada: 'Compra no concretada', venta_registrada: 'Venta de inventario',
    forma_pago_preferida: 'Forma de pago preferida', trade_in_seleccionado: 'Selección de Trade-In', producto_interes_trade_in: 'Producto de interés en Trade-In'
  };
  const familias: Record<string, Family> = {
    iPhone: { marcas: ['Apple'], modelos: ['iPhone 14', 'iPhone 14 Plus', 'iPhone 15', 'iPhone 16 Pro Max'], bateria: true, ciclos: false },
    MacBook: { marcas: ['Apple'], modelos: ['MacBook Air M1', 'MacBook Pro M1', 'MacBook Air M2'], bateria: true, ciclos: true, ram: true },
    iPad: { marcas: ['Apple'], modelos: ['iPad 10ª generación', 'iPad Air M2', 'iPad Pro M2'], bateria: true },
    Android: { marcas: ['Samsung', 'Google', 'Motorola', 'Xiaomi', 'Otra'], modelos: ['Galaxy S24', 'Pixel 9'], bateria: false },
    Computadoras: { marcas: ['Dell', 'HP', 'Lenovo', 'Asus', 'Acer', 'Otra'], modelos: ['ThinkPad', 'Inspiron'], ram: true, procesador: true },
    Tablets: { marcas: ['Samsung', 'Lenovo', 'Xiaomi', 'Otra'], modelos: ['Galaxy Tab S9'], bateria: false },
    Consolas: { marcas: ['Sony', 'Microsoft', 'Nintendo'], modelos: ['PlayStation 5', 'Xbox Series X', 'Nintendo Switch'], consola: true },
    Juegos: { marcas: ['Otra'], modelos: [] },
    Accesorios: { marcas: ['Apple','Samsung','Sony','Microsoft','Nintendo','Otra'], modelos: [] }
  };
  const accesorios = ['Solo equipo', 'Equipo + cargador', 'Equipo + caja', 'Equipo + caja + cargador', 'Full set'];
  const defaults = {
    recomendaciones: {} as Record<string, RecommendationSettings>,
    promociones_visibles: true,
    whatsapp: '525646746029', direccion: '', garantia: '', privacidad: '', version_privacidad: 'pendiente', legal_aprobado: false, ga4_id: '',
    bonificacion_trade_in: 0, ajuste_plaza: 100, diferencia_cex: 1, margen_minimo: 0, capital_maximo: 0,
    duracion_cita: 30, horarios: ['10:00','10:30','11:00','11:30','12:00','12:30','13:00','13:30','16:00','16:30','17:00','17:30'],
    dias_abiertos: [1,2,3,4,5,6], lugares: ['Tienda STACK','Angelópolis','Solesta','Galerías Serdán'], familias,
    accesorios: Object.fromEntries(Object.keys(familias).map(f => [f, accesorios])),
    reglas: Object.fromEntries(Object.keys(familias).map(f => [f, { funcional: true, sin_bloqueo: !['Juegos','Accesorios'].includes(f), sin_pantalla_rota: !['Juegos','Accesorios'].includes(f), sin_piezas_cambiadas: f === 'iPhone', bateria_minima: f === 'iPhone' ? 80 : 0 }]))
  };
  const money = (value: Numeric) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(Number(value));
  const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] ?? c));
  const slug = (value: unknown) => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const normal = (value: unknown) => String(value ?? '').trim().toLowerCase();
  function eligibilidad(equipo: Equipment, config: Config, pendientes = false) {
    const r: Partial<Config["reglas"][string]> = config.reglas[equipo.familia] || {};
    if (r.funcional && (!pendientes || equipo.funcional != null) && equipo.funcional !== 'Sí') return 'El equipo debe ser funcional.';
    if (r.sin_bloqueo && (!pendientes || equipo.bloqueo != null) && equipo.bloqueo !== 'No') return 'No aceptamos equipos con bloqueos.';
    if (r.sin_pantalla_rota && (!pendientes || equipo.pantalla_rota != null) && equipo.pantalla_rota !== 'No') return 'No aceptamos equipos con pantalla rota.';
    if (r.sin_piezas_cambiadas && (!pendientes || equipo.piezas_cambiadas != null) && equipo.piezas_cambiadas !== 'No') return 'No aceptamos equipos con piezas cambiadas.';
    if (r.bateria_minima && (!pendientes || equipo.bateria != null) && (!Number.isFinite(Number(equipo.bateria)) || Number(equipo.bateria) < r.bateria_minima)) return `La batería debe ser de al menos ${r.bateria_minima}%.`;
    return '';
  }
  function oferta(equipo: Equipment, referencias: Reference[], config: Config, preliminar = false): Offer {
    const error = eligibilidad(equipo, config, preliminar);
    if (error) return { error };
    const capacity=(v:unknown)=>normal(v).replace(/\s/g,'');
    let referencia = equipo.box_id ? referencias.find(r=>r.box_id===equipo.box_id && normal(r.modelo)===normal(equipo.modelo) && r.marca===equipo.marca && r.familia===equipo.familia && r.clasificacion===equipo.clasificacion)
      : referencias.find(r => !r.box_id && normal(r.marca) === normal(equipo.marca) && normal(r.modelo) === normal(equipo.modelo) && capacity(r.capacidad) === capacity(equipo.capacidad) && r.clasificacion === equipo.clasificacion);
    if(referencia?.requiere_revision)return {error:'Un asesor de STACK te ayudará a valorar este producto.',sin_precio:true};
    const model=comparableModel(equipo.modelo,equipo.familia);
    const comparable=model?referencias.filter(r=>r.box_id&&!r.requiere_revision&&r.modelo_base===model&&normal(r.marca)===normal(equipo.marca)&&r.familia===equipo.familia&&r.clasificacion===equipo.clasificacion&&Number(r.precio_referencia)>0&&compatibleVariant(equipo.modelo,r.modelo,equipo.familia)):[];
    const sameCapacity=comparable.filter(r=>capacity(r.capacidad)===capacity(equipo.capacidad));
    const chosen=sameCapacity.length?sameCapacity:comparable;
    const unique=[...new Map(chosen.map(r=>[r.box_id,r])).values()];
    const similar=unique.length>0&&!sameCapacity.length;
    if(unique.length)referencia={...unique[0],precio_referencia:unique.reduce((sum,r)=>sum+Number(r.precio_referencia),0)/unique.length,precio_venta_estimado:unique.every(r=>Number(r.precio_venta_estimado)>0)?unique.reduce((sum,r)=>sum+Number(r.precio_venta_estimado),0)/unique.length:undefined};
    if (!referencia || !(Number(referencia.precio_referencia) > 0)) return { error: 'Este modelo todavía no tiene una referencia válida. Podemos revisarlo por WhatsApp.', sin_precio: true };
    let monto = Number(referencia.precio_referencia) + Number(config.diferencia_cex);
    // Optional resale estimate supports the initial profitability cap; absent estimates do not invent margins.
    if (Number(referencia.precio_venta_estimado) > 0 && Number(config.margen_minimo) > 0) monto = Math.min(monto, Number(referencia.precio_venta_estimado) * (1 - Number(config.margen_minimo) / 100));
    if (Number(config.capital_maximo) > 0 && monto > Number(config.capital_maximo)) return { error: 'Este equipo necesita revisión de disponibilidad de capital. Contáctanos para continuar.', sin_precio: true };
    return { monto: Math.round(monto * 100) / 100, referencia_id: referencia.id, ...(unique.length?{referencias_usadas:unique.length,por_similares:similar,efectivo_promedio:Number(referencia.precio_referencia)}:{}) };
  }
  function diferencia(monto: Numeric, precio: Numeric, bono: Numeric) { return Math.round((Number(precio) - Number(monto) * (1 + Number(bono) / 100)) * 100) / 100; }
  function metricas(item: Sale) {
    const utilidad = Number(item.precio_final_venta) - Number(item.costo);
    return { utilidad_calculada: utilidad, margen_calculado: Number(item.precio_final_venta) > 0 ? utilidad / Number(item.precio_final_venta) * 100 : 0, dias_en_inventario: Math.max(0, Math.floor((Date.parse(item.fecha_venta) - Date.parse(item.fecha_compra)) / 86400000)) };
  }
  // RFC 4180-style parser: quoted delimiters, escaped quotes, BOM and CRLF are accepted.
  function csv(text: string, delimiter?: string): CSVData {
    text = text.replace(/^\uFEFF/, '');
    delimiter ||= text.split(/\r?\n/)[0].includes(';') ? ';' : ',';
    const rows: string[][] = []; let row: string[] = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') { if (quoted && text[i+1] === '"') { field += '"'; i++; } else quoted = !quoted; }
      else if (!quoted && c === delimiter) { row.push(field); field = ''; }
      else if (!quoted && (c === '\n' || c === '\r')) { if (c === '\r' && text[i+1] === '\n') i++; row.push(field); if (row.some(v=>v.trim())) rows.push(row); row=[]; field=''; }
      else field += c;
    }
    if (quoted) throw new Error('El CSV tiene comillas sin cerrar.');
    row.push(field); if (row.some(v=>v.trim())) rows.push(row);
    const headers = (rows.shift() || []).map(v=>v.trim());
    if (!headers.length || new Set(headers).size !== headers.length) throw new Error('El CSV necesita encabezados únicos.');
    return { headers, rows: rows.map((r, i) => { if (r.length !== headers.length) throw new Error(`La fila ${i+2} tiene un número incorrecto de columnas.`); return Object.fromEntries(headers.map((h,j)=>[h,r[j].trim()])); }) };
  }
  function referenciasCSV(parsed: Pick<CSVData, 'rows'>, map: Record<string, string>) {
    return parsed.rows.map((row, i) => {
      const r = Object.fromEntries(['marca','modelo','capacidad','clasificacion','precio_referencia'].map(k=>[k,row[map[k]]]));
      r.clasificacion = String(r.clasificacion || '').toUpperCase();
      const precio = Number(String(r.precio_referencia || '').replace(/[$\s,]/g,''));
      if (!r.marca || !r.modelo || !r.capacidad || !['A','B','C'].includes(r.clasificacion) || !Number.isFinite(precio) || precio <= 0) throw new Error(`Revisa marca, modelo, capacidad, grado y precio positivo en la fila ${i+2}.`);
      return {marca:r.marca,modelo:r.modelo,capacidad:r.capacidad,clasificacion:r.clasificacion,precio_referencia:precio};
    });
  }
  function stockCSV(parsed: Pick<CSVData, 'rows'>,map: Record<string, string>){
    return parsed.rows.filter(row=>!map.estado || normal(row[map.estado])==='stock').map((row,i)=>{
      const item=Object.fromEntries(['marca','familia','modelo','clasificacion','precio_publicacion','costo','fecha_compra'].map(k=>[k,row[map[k]]]));
      item.clasificacion=String(item.clasificacion||'').toUpperCase();
      if(!String(item.costo??'').trim())throw new Error(`Falta costo de compra en la fila de stock ${i+1}.`);
      const price=Number(String(item.precio_publicacion||'').replace(/[$\s,]/g,''));const cost=Number(String(item.costo||'').replace(/[$\s,]/g,''));
      const purchaseDate=new Date(String(item.fecha_compra)+'T00:00:00Z');
      if(!item.marca||!item.familia||!item.modelo||!['A','B','C'].includes(item.clasificacion)||!(price>0)||!(cost>=0)||!/^\d{4}-\d{2}-\d{2}$/.test(item.fecha_compra||'')||!Number.isFinite(+purchaseDate)||purchaseDate.toISOString().slice(0,10)!==item.fecha_compra)throw new Error(`Revisa los datos del equipo en la fila de stock ${i+1}. Fecha esperada: AAAA-MM-DD.`);
      return {marca:item.marca,familia:item.familia,modelo:item.modelo,clasificacion:item.clasificacion,fecha_compra:item.fecha_compra,precio_publicacion:price,costo:cost,estado:'Stock',especificaciones:{capacidad:map.capacidad?row[map.capacidad]:''},imagenes:map.imagen?String(row[map.imagen]||'').split('|').filter(Boolean):[],accesorios_incluidos:[],estetica_score:100};
    });
  }
  export type Config = typeof defaults;
  const api = { eventos, defaults, money, escape, slug, eligibilidad, oferta, diferencia, metricas, csv, referenciasCSV, stockCSV };

export { eventos, defaults, money, escape, slug, eligibilidad, oferta, diferencia, metricas, csv, referenciasCSV, stockCSV };
export default api;
