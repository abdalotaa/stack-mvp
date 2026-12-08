// Promociones del inicio: reglas compartidas por el navegador, la API y las pruebas.
import type { DataRecord } from '../types/runtime.ts';

export interface Promotion {
  id: string;
  titulo: string;
  imagen_escritorio: string;
  imagen_movil: string | null;
  inventario_id: string | null;
  activa: boolean;
  orden: number;
  inicia_en: string | null;
  termina_en: string | null;
  created_at?: string;
  updated_at?: string;
}
export type PromotionStatus = 'activa' | 'programada' | 'vencida' | 'pausada';
export type PromotionSchedule = 'sin-limite' | 'fechas' | 'horas';

export const PROMOTION_PUBLIC_FIELDS = ['id', 'titulo', 'imagen_escritorio', 'imagen_movil', 'inventario_id', 'orden', 'inicia_en', 'termina_en'] as const;
export const PROMOTION_MAX_HOURS = 24 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const time = (value: string | null | undefined) => value ? Date.parse(value) : NaN;

/** Estado que ve el administrador; el cliente solo recibe las activas. */
export function promotionStatus(p: Pick<Promotion, 'activa' | 'inicia_en' | 'termina_en'>, now = Date.now()): PromotionStatus {
  if (!p.activa) return 'pausada';
  if (Number.isFinite(time(p.termina_en)) && time(p.termina_en) <= now) return 'vencida';
  if (Number.isFinite(time(p.inicia_en)) && time(p.inicia_en) > now) return 'programada';
  return 'activa';
}

export function sortPromotions<T extends Pick<Promotion, 'orden'> & { created_at?: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => (a.orden - b.orden) || String(a.created_at || '').localeCompare(String(b.created_at || '')));
}

/** Lo que se publica en el inicio: sección encendida, promoción activa y dentro de su vigencia. */
export function visiblePromotions<T extends Promotion>(list: T[], enabled: boolean, now = Date.now()): T[] {
  if (!enabled) return [];
  return sortPromotions(list.filter(p => promotionStatus(p, now) === 'activa'));
}

export function publicPromotion(p: Promotion): Pick<Promotion, typeof PROMOTION_PUBLIC_FIELDS[number]> {
  return Object.fromEntries(PROMOTION_PUBLIC_FIELDS.map(k => [k, p[k] ?? null])) as Pick<Promotion, typeof PROMOTION_PUBLIC_FIELDS[number]>;
}

export function scheduleFromHours(hours: number, now = Date.now()) {
  if (!Number.isInteger(hours) || hours < 1 || hours > PROMOTION_MAX_HOURS) throw new Error(`Indica entre 1 y ${PROMOTION_MAX_HOURS} horas.`);
  return { inicia_en: new Date(now).toISOString(), termina_en: new Date(now + hours * 3600000).toISOString() };
}

/** Valida y limpia lo que llega del panel. `allowData` solo existe para la prueba local en el navegador. */
export function validatePromotion(input: DataRecord, { allowData = false } = {}): Omit<Promotion, 'id'> & { id?: string } {
  const image = (value: unknown, required: boolean) => {
    if (value == null || value === '') { if (required) throw new Error('Sube la imagen del banner.'); return null; }
    if (typeof value !== 'string' || value.length > (allowData ? 8_000_000 : 2048)) throw new Error('Imagen inválida.');
    const ok = /^https:\/\/[^\s"'<>]+$/.test(value) || /^\/?assets\/[\w./-]+$/.test(value) || (allowData && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value));
    if (!ok) throw new Error('Usa una imagen subida desde el panel o un enlace HTTPS.');
    return value;
  };
  const stamp = (value: unknown, label: string) => {
    if (value == null || value === '') return null;
    if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error(`Revisa la fecha de ${label}.`);
    return new Date(value).toISOString();
  };
  if (input.id != null && (typeof input.id !== 'string' || !UUID.test(input.id))) throw new Error('Identificador inválido.');
  const titulo = typeof input.titulo === 'string' ? input.titulo.trim() : '';
  if (!titulo || titulo.length > 120) throw new Error('Escribe un nombre para la promoción (máximo 120 caracteres).');
  const inventario = input.inventario_id == null || input.inventario_id === '' ? null : input.inventario_id;
  if (inventario !== null && (typeof inventario !== 'string' || !UUID.test(inventario))) throw new Error('El equipo enlazado no es válido.');
  if (typeof input.activa !== 'boolean') throw new Error('Indica si la promoción está activa.');
  const orden = Number(input.orden ?? 0);
  if (!Number.isInteger(orden) || orden < 0 || orden > 999) throw new Error('Orden inválido.');
  const inicia_en = stamp(input.inicia_en, 'inicio'), termina_en = stamp(input.termina_en, 'fin');
  if (inicia_en && termina_en && Date.parse(termina_en) <= Date.parse(inicia_en)) throw new Error('La fecha de fin debe ser posterior al inicio.');
  return {
    ...(input.id ? { id: input.id } : {}),
    titulo,
    imagen_escritorio: image(input.imagen_escritorio, true)!,
    imagen_movil: image(input.imagen_movil, false),
    inventario_id: inventario,
    activa: input.activa,
    orden,
    inicia_en,
    termina_en,
  };
}

export function validatePromotionOrder(ids: unknown): string[] {
  if (!Array.isArray(ids) || ids.length > 200 || ids.some(v => typeof v !== 'string' || !UUID.test(v)) || new Set(ids).size !== ids.length) throw new Error('Orden de promociones inválido.');
  return ids;
}

const dateTime = (value: string) => new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value));

/** Texto corto para el panel: cuándo empieza o termina. */
export function describeSchedule(p: Pick<Promotion, 'activa' | 'inicia_en' | 'termina_en'>, now = Date.now()): string {
  const status = promotionStatus(p, now);
  if (status === 'vencida') return `Terminó el ${dateTime(p.termina_en!)}`;
  if (status === 'programada') return `Empieza el ${dateTime(p.inicia_en!)}${p.termina_en ? ` · termina el ${dateTime(p.termina_en)}` : ''}`;
  if (p.termina_en) {
    const left = time(p.termina_en) - now;
    if (left > 0 && left < 48 * 3600000) { const h = Math.ceil(left / 3600000); return `Termina en ${h} ${h === 1 ? 'hora' : 'horas'} · ${dateTime(p.termina_en)}`; }
    return `Hasta el ${dateTime(p.termina_en)}`;
  }
  return 'Sin fecha de fin';
}

/** Qué modo de vigencia mostrar al editar una promoción guardada. */
export function scheduleMode(p: Partial<Pick<Promotion, 'inicia_en' | 'termina_en'>>): PromotionSchedule {
  return p.inicia_en || p.termina_en ? 'fechas' : 'sin-limite';
}
