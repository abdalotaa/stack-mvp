import type { DataRecord, LocalDatabase } from '../types/runtime.ts';

// Old browser-only demo records predate this field and remain visible by default.
export function isInventoryPublished(item: DataRecord): boolean {
  return !item.eliminado_en && item.visible_catalogo !== false;
}
export function setLocalInventoryVisibility(db: LocalDatabase, id: string, visible: boolean) {
  if (typeof visible !== 'boolean') throw new Error('Visibilidad inválida.');
  const item = db.inventario.find(i => i.id === id);
  if (!item || item.eliminado_en) throw new Error('Equipo no encontrado.');
  item.visible_catalogo = visible;
  return {id: item.id, visible_catalogo: visible};
}
