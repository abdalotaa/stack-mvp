import { isInventoryPublished } from '../lib/inventory-visibility.ts';
import type { Tables } from '../types/database.types.ts';
import { createSupabasePublicClient } from '../lib/supabase/server.ts';

export const PUBLIC_INVENTORY_COLUMNS = [
  'id', 'sku', 'marca', 'familia', 'subfamilia', 'modelo', 'clasificacion',
  'descripcion_estetica', 'especificaciones', 'bateria_porcentaje', 'bateria_ciclos',
  'accesorios_incluidos', 'imagenes', 'estado', 'precio_publicacion', 'garantia',
  'destacado', 'etiqueta_comercial', 'mostrar_vendido', 'visible_catalogo', 'dias_en_inventario',
] as const satisfies readonly (keyof Tables<'inventario'>)[];

export type PublicInventory = Pick<Tables<'inventario'>, typeof PUBLIC_INVENTORY_COLUMNS[number]>;
export const PUBLIC_INVENTORY_SELECT = PUBLIC_INVENTORY_COLUMNS.join(',');

// Filter again at the response boundary, even if the upstream returns extra fields.
export function publicInventoryRecord(row: Record<string, unknown>): PublicInventory {
  return Object.fromEntries(PUBLIC_INVENTORY_COLUMNS.filter(key => row[key] !== undefined)
    .map(key => [key, row[key]])) as PublicInventory;
}

export async function fetchPublicCatalog(sku?: string): Promise<PublicInventory[]> {
  let query = createSupabasePublicClient().from('inventario').select(PUBLIC_INVENTORY_SELECT).eq('visible_catalogo',true);
  if (sku) query = query.eq('sku', sku);
  const { data, error } = await query.order('created_at', { ascending: false });
  if (error) throw new Error('No pudimos consultar el catálogo. Verifica los permisos y la migración.');
  return (data || []).map(row => publicInventoryRecord(row as unknown as Record<string, unknown>))
    .filter(isInventoryPublished)
    .filter(row => !sku || row.sku === sku)
    .filter(row => row.estado !== 'Vendido' || row.mostrar_vendido);
}
