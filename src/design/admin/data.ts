// Datos ilustrativos para la propuesta de panel. No leen ni escriben Supabase
// ni el almacenamiento del navegador: todo vive en memoria mientras la página
// está abierta.

export type Condition = 'A' | 'B' | 'C';
export type StockStatus = 'Stock' | 'Apartado' | 'Vendido';

export interface Item {
  id: string; sku: string; brand: string; model: string; family: 'Mac' | 'iPhone' | 'iPad' | 'Laptop';
  spec: string; condition: Condition; status: StockStatus; price: number; cost: number; days: number;
  photos: number; visible: boolean; image: string; battery?: number;
}

const img = (name: string) => `/assets/optimized/${name}-320.webp`;

export const inventory: Item[] = [
  { id: 'i1', sku: 'STK000001', brand: 'Apple', model: 'MacBook Pro 13″', family: 'Mac', spec: 'M1 · 8 GB · 256 GB', condition: 'B', status: 'Stock', price: 12490, cost: 9800, days: 24, photos: 5, visible: true, image: img('macbook-pro'), battery: 88 },
  { id: 'i2', sku: 'STK000002', brand: 'Dell', model: 'Laptop ultraligera', family: 'Laptop', spec: 'i5 · 16 GB · 512 GB', condition: 'B', status: 'Stock', price: 8990, cost: 6900, days: 19, photos: 3, visible: true, image: img('dell-laptop') },
  { id: 'i3', sku: 'STK000003', brand: 'Apple', model: 'MacBook Air', family: 'Mac', spec: 'M1 · 8 GB · 256 GB', condition: 'B', status: 'Apartado', price: 10490, cost: 8200, days: 12, photos: 5, visible: true, image: img('macbook-air'), battery: 91 },
  { id: 'i4', sku: 'STK000004', brand: 'Lenovo', model: 'ThinkPad profesional', family: 'Laptop', spec: 'i7 · 16 GB · 512 GB', condition: 'B', status: 'Stock', price: 11990, cost: 9100, days: 8, photos: 4, visible: true, image: img('lenovo-thinkpad') },
  { id: 'i5', sku: 'STK000005', brand: 'Apple', model: 'iPhone 13 Pro', family: 'iPhone', spec: '256 GB · Grafito', condition: 'B', status: 'Stock', price: 16490, cost: 13200, days: 15, photos: 5, visible: true, image: img('iphone-pro'), battery: 86 },
  { id: 'i6', sku: 'STK000006', brand: 'Apple', model: 'iPhone 15', family: 'iPhone', spec: '128 GB · Azul', condition: 'A', status: 'Stock', price: 11990, cost: 9400, days: 3, photos: 5, visible: true, image: img('iphone-15'), battery: 98 },
  { id: 'i7', sku: 'STK000007', brand: 'Apple', model: 'iPhone 14', family: 'iPhone', spec: '128 GB · Medianoche', condition: 'B', status: 'Stock', price: 8990, cost: 7100, days: 31, photos: 2, visible: true, image: img('iphone-14'), battery: 84 },
  { id: 'i8', sku: 'STK000008', brand: 'Apple', model: 'iPhone 14 Plus', family: 'iPhone', spec: '256 GB · Azul', condition: 'C', status: 'Stock', price: 10990, cost: 8300, days: 11, photos: 5, visible: true, image: img('iphone-14-plus'), battery: 81 },
  { id: 'i9', sku: 'STK000009', brand: 'Apple', model: 'iPad Air', family: 'iPad', spec: '64 GB · Wi-Fi', condition: 'A', status: 'Stock', price: 9490, cost: 7300, days: 6, photos: 5, visible: true, image: img('ipad-air'), battery: 95 },
  { id: 'i10', sku: 'STK000010', brand: 'Apple', model: 'iPad Pro 11″', family: 'iPad', spec: '128 GB · Wi-Fi', condition: 'B', status: 'Stock', price: 13990, cost: 11000, days: 22, photos: 0, visible: false, image: img('ipad-pro'), battery: 89 },
  { id: 'i11', sku: 'STK000011', brand: 'Apple', model: 'iPad 10.ª gen', family: 'iPad', spec: '64 GB · Rosa', condition: 'A', status: 'Stock', price: 7490, cost: 5600, days: 2, photos: 4, visible: true, image: img('ipad-pink') },
  { id: 'i12', sku: 'STK000012', brand: 'Apple', model: 'iPad 10.ª gen', family: 'iPad', spec: '64 GB · Azul', condition: 'B', status: 'Vendido', price: 6990, cost: 5300, days: 9, photos: 5, visible: true, image: img('ipad-blue') },
];

export type OpKind = 'Vende' | 'Compra' | 'Trade-In';
// Un solo recorrido para todas las operaciones: lo que hoy está repartido
// entre Cotizaciones y Citas.
export const stages = ['Por confirmar', 'Confirmada', 'En revisión', 'Oferta final', 'Cerrada'] as const;
export type Stage = typeof stages[number];

export interface Operation {
  id: string; folio: string; client: string; phone: string; kind: OpKind;
  device: string; deviceCondition: Condition; storeItemId?: string;
  estimate: number | null; finalOffer?: number | null;
  stage: Stage; result?: 'Concretada' | 'No concretada';
  visit: { day: number; time: string; place: string } | null;
  overdue?: boolean; createdAgo: string; note?: string;
}

export const places = ['Tienda STACK', 'Angelópolis', 'Solesta', 'Galerías Serdán'];

export const operations: Operation[] = [
  { id: 'o1', folio: 'S-1048', client: 'Mariana López', phone: '2221234567', kind: 'Vende', device: 'iPhone 13 · 128 GB', deviceCondition: 'B', estimate: 6200, stage: 'Por confirmar', visit: { day: 0, time: '17:30', place: 'Angelópolis' }, createdAgo: 'hace 25 min' },
  { id: 'o2', folio: 'S-1047', client: 'Jorge Ramírez', phone: '2229876543', kind: 'Trade-In', device: 'iPhone 12 · 64 GB', deviceCondition: 'B', storeItemId: 'i6', estimate: 4300, stage: 'Por confirmar', visit: { day: 1, time: '12:00', place: 'Tienda STACK' }, createdAgo: 'hace 2 h' },
  { id: 'o3', folio: 'S-1045', client: 'Daniela Torres', phone: '2225550101', kind: 'Compra', device: 'MacBook Air M1', deviceCondition: 'B', storeItemId: 'i3', estimate: null, stage: 'Confirmada', visit: { day: 0, time: '11:00', place: 'Tienda STACK' }, createdAgo: 'ayer' },
  { id: 'o4', folio: 'S-1044', client: 'Luis Hernández', phone: '2225550144', kind: 'Vende', device: 'MacBook Pro 14″ M1 Pro', deviceCondition: 'A', estimate: 18900, stage: 'Confirmada', visit: { day: 0, time: '13:30', place: 'Solesta' }, createdAgo: 'ayer' },
  { id: 'o5', folio: 'S-1043', client: 'Paola Méndez', phone: '2225550190', kind: 'Vende', device: 'iPad Air 4 · 64 GB', deviceCondition: 'C', estimate: 3100, stage: 'Confirmada', visit: { day: -1, time: '16:00', place: 'Galerías Serdán' }, overdue: true, createdAgo: 'hace 3 días' },
  { id: 'o6', folio: 'S-1041', client: 'Ricardo Vega', phone: '2225550133', kind: 'Trade-In', device: 'iPhone 13 mini · 128 GB', deviceCondition: 'B', storeItemId: 'i5', estimate: 5200, stage: 'En revisión', visit: { day: 0, time: '10:00', place: 'Tienda STACK' }, createdAgo: 'hace 2 días', note: 'Batería al 79 %. Pantalla sin marcas.' },
  { id: 'o7', folio: 'S-1039', client: 'Fernanda Ruiz', phone: '2225550177', kind: 'Vende', device: 'iPhone 14 Pro · 256 GB', deviceCondition: 'A', estimate: 12800, finalOffer: 12400, stage: 'Oferta final', visit: { day: -1, time: '12:30', place: 'Angelópolis' }, createdAgo: 'hace 4 días' },
  { id: 'o8', folio: 'S-1036', client: 'Andrés Castillo', phone: '2225550122', kind: 'Compra', device: 'iPhone 14', deviceCondition: 'B', storeItemId: 'i7', estimate: null, stage: 'Confirmada', visit: { day: 2, time: '18:00', place: 'Solesta' }, createdAgo: 'hace 5 días' },
  { id: 'o9', folio: 'S-1033', client: 'Sofía Navarro', phone: '2225550111', kind: 'Vende', device: 'Apple Watch S7', deviceCondition: 'B', estimate: null, stage: 'Por confirmar', visit: { day: 3, time: '11:30', place: 'Tienda STACK' }, createdAgo: 'hace 6 días', note: 'Sin referencia confiable: valoración por asesor.' },
  { id: 'o10', folio: 'S-1030', client: 'Emilio Ortega', phone: '2225550155', kind: 'Vende', device: 'iPhone 12 · 128 GB', deviceCondition: 'B', estimate: 5100, finalOffer: 5000, stage: 'Cerrada', result: 'Concretada', visit: { day: -3, time: '13:00', place: 'Tienda STACK' }, createdAgo: 'hace 1 semana' },
  { id: 'o11', folio: 'S-1028', client: 'Valeria Soto', phone: '2225550166', kind: 'Compra', device: 'iPad 10.ª gen', deviceCondition: 'B', storeItemId: 'i12', estimate: null, stage: 'Cerrada', result: 'Concretada', visit: { day: -4, time: '17:00', place: 'Angelópolis' }, createdAgo: 'hace 1 semana' },
  { id: 'o12', folio: 'S-1025', client: 'Héctor Flores', phone: '2225550188', kind: 'Vende', device: 'Galaxy S22', deviceCondition: 'C', estimate: 2900, stage: 'Cerrada', result: 'No concretada', visit: { day: -5, time: '12:00', place: 'Solesta' }, createdAgo: 'hace 2 semanas', note: 'No asistió. Cerrado sin reprogramar.' },
];

export const priceRefs = [
  { box: 'SAPPI13128B', model: 'iPhone 13', cap: '128 GB', cond: 'B', cash: 6100, voucher: 7300, sale: 9990, updated: '15 nov' },
  { box: 'SAPPI13128A', model: 'iPhone 13', cap: '128 GB', cond: 'A', cash: 6900, voucher: 8200, sale: 10990, updated: '15 nov' },
  { box: 'SAPPI14P256A', model: 'iPhone 14 Pro', cap: '256 GB', cond: 'A', cash: 12700, voucher: 14800, sale: 18990, updated: '15 nov' },
  { box: 'SAPPI12064B', model: 'iPhone 12', cap: '64 GB', cond: 'B', cash: 4200, voucher: 5100, sale: 7490, updated: '15 nov' },
  { box: 'SAPPIPAIR464C', model: 'iPad Air 4', cap: '64 GB', cond: 'C', cash: 3000, voucher: 3700, sale: 5990, updated: '15 nov' },
  { box: 'SAPPMBP14M1P', model: 'MacBook Pro 14″ M1 Pro', cap: '512 GB', cond: 'A', cash: 18800, voucher: 21500, sale: 27990, updated: '15 nov' },
  { box: 'SAPPI13M128B', model: 'iPhone 13 mini', cap: '128 GB', cond: 'B', cash: 5100, voucher: 6100, sale: 8490, updated: '15 nov' },
];

export const activity = [
  { t: '10:42', icon: 'eye', text: 'Consultaron la ficha de iPhone 15 · 128 GB', tag: 'Ficha' },
  { t: '10:31', icon: 'chat', text: 'Clic en WhatsApp desde MacBook Pro 13″', tag: 'WhatsApp' },
  { t: '10:05', icon: 'doc', text: 'Nueva solicitud S-1048 · Vende iPhone 13', tag: 'Solicitud' },
  { t: '09:48', icon: 'eye', text: 'Consultaron la ficha de iPad Air', tag: 'Ficha' },
  { t: '09:12', icon: 'cal', text: 'Solicitud de visita S-1047 · Trade-In', tag: 'Cita' },
  { t: 'Ayer', icon: 'x', text: 'Estimado rechazado: «Esperaba más por mi equipo»', tag: 'Opinión' },
];

export const money = (n: number | null | undefined) => n == null ? '—' : new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(n);
export const ageLevel = (days: number) => days >= 18 ? 'red' : days >= 11 ? 'amber' : 'green';
export const dayLabel = (d: number) => d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : d === -1 ? 'Ayer' : d < 0 ? `Hace ${-d} días` : ['Jue', 'Vie', 'Sáb', 'Dom'][d - 2] ?? `En ${d} días`;
