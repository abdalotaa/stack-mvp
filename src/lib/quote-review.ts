import C from './core.ts';
import type { Config, Reference } from './core.ts';
import type { DataRecord } from '../types/runtime.ts';

export function physicalReview(input:DataRecord):DataRecord {
  const result:DataRecord={};
  for(const key of ['bateria','ciclos','accesorios','funcional','bloqueo','pantalla_rota','piezas_cambiadas']){
    const value=input[`revision_${key}`];if(value==null||value==='')continue;
    if(['bateria','ciclos'].includes(key)){
      const number=Number(value),max=key==='bateria'?100:10000;
      if(!Number.isInteger(number)||number<0||number>max)throw new Error('Revisa la batería y ciclos capturados en la revisión presencial.');
      result[key]=number;
    }else{
      if(typeof value!=='string'||value.length>100||(['funcional','bloqueo','pantalla_rota','piezas_cambiadas'].includes(key)&&!['Sí','No'].includes(value)))throw new Error('Revisa los datos de la revisión presencial.');
      result[key]=value;
    }
  }
  return result;
}

export function reviewQuoteAmount(quote: DataRecord, revision: DataRecord, references: Reference[], config: Config) {
  // Accepting reception is independent from agreeing on a final purchase price.
  if (revision.resultado_operacion==='Compra no concretada'||revision.resultado_operacion==='Aceptado'&&!revision.recalcular) return quote.monto_oferta_final ?? null;
  let amount = quote.monto_oferta_final ?? null;
  if (revision.clasificacion_validada) {
    const equipment={...quote.especificaciones_declaradas,...quote.especificaciones_declaradas?._revision_presencial,...revision.revision_equipo};
    const result=C.oferta({...equipment,familia:quote.equipo_familia,marca:quote.equipo_marca,modelo:quote.equipo_modelo,clasificacion:revision.clasificacion_validada},references,config);
    if (result.error) {
      if(!result.sin_precio||!(Number(revision.monto_manual)>0)||!Number.isFinite(Number(revision.monto_manual)))throw new Error(result.error);
      if(typeof revision.motivo_manual!=='string'||!revision.motivo_manual.trim()||revision.motivo_manual.length>500)throw new Error('Describe el motivo y referencias de la valoración manual.');
      amount=Number(revision.monto_manual);
    }
    if(revision.resultado_operacion==='Compra concretada'&&!(config.accesorios[quote.equipo_familia]||['Solo equipo']).includes(equipment.accesorios))throw new Error('Registra los accesorios revisados antes de concretar la compra.');
    if(revision.resultado_operacion==='Compra concretada'){const family=config.familias[quote.equipo_familia];for(const key of ['bateria','ciclos'] as const)if(family?.[key]&&(equipment[key]==null||String(equipment[key]).trim()===''))throw new Error('Completa la revisión de batería antes de concretar la compra.');}
    if(!result.error)amount=result.monto;
  }
  if (revision.resultado_operacion==='Compra concretada' && (!revision.clasificacion_validada || !(Number(amount)>0))) throw new Error('Valida la condición y recalcula antes de cerrar la compra.');
  return amount;
}
