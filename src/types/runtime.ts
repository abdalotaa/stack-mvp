import type { Config, Equipment } from '../lib/core';

// Database columns and form payloads are extensible JSON records.
// Validate their allowed fields at the API boundary before persistence.
export type DataRecord = Record<string, any>;
export type DataTable = 'inventario' | 'precios_referencia' | 'cotizaciones_leads' | 'citas' | 'eventos_analitica';
export interface LocalDatabase {
  inventario: DataRecord[];
  precios_referencia: DataRecord[];
  catalogo_precios?: DataRecord[];
  cotizaciones_leads: DataRecord[];
  citas: DataRecord[];
  eventos_analitica: DataRecord[];
  promociones?: DataRecord[];
  config: Config;
}
export interface DisplayProduct {
  name: string; brand: string; tag: string; spec: string; price: string;
  category: string; image: string; condition?: string; battery?: string;
  included?: string; id?: string; record?: DataRecord;
}
export interface QuoteOptions { tradeIn?: boolean; product?: DataRecord; requestedProduct?: DataRecord }
export interface RenderOptions { entrance?: boolean }
export interface HttpError extends Error { status?: number; code?: string }
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'No pudimos completar la operación.';
}
export function equipmentData(record: DataRecord): Equipment {
  return {
    familia: record.familia, marca: record.marca, modelo: record.modelo,
    box_id: record.box_id,
    capacidad: record.capacidad, clasificacion: record.clasificacion,
    bateria: record.bateria, funcional: record.funcional, bloqueo: record.bloqueo,
    pantalla_rota: record.pantalla_rota, piezas_cambiadas: record.piezas_cambiadas,
  };
}
