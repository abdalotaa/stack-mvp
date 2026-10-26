import C from './core.ts';
import type { Config, Reference } from './core.ts';
import type { DataRecord } from '../types/runtime.ts';

export function reviewQuoteAmount(quote: DataRecord, revision: DataRecord, references: Reference[], config: Config) {
  // Accepting reception is independent from agreeing on a final purchase price.
  if (['Aceptado','Compra no concretada'].includes(revision.resultado_operacion)) return quote.monto_oferta_final ?? null;
  let amount = quote.monto_oferta_final ?? null;
  if (revision.clasificacion_validada) {
    const result=C.oferta({...quote.especificaciones_declaradas,familia:quote.equipo_familia,marca:quote.equipo_marca,modelo:quote.equipo_modelo,clasificacion:revision.clasificacion_validada},references,config);
    if (result.error) throw new Error(result.error);
    amount=result.monto;
  }
  if (revision.resultado_operacion==='Compra concretada' && (!revision.clasificacion_validada || !(Number(amount)>0))) throw new Error('Valida la condición y recalcula antes de cerrar la compra.');
  return amount;
}
