import test from 'node:test';
import assert from 'node:assert/strict';
import { describeSupabaseError } from '../src/server/supabase-errors.ts';

test('Diagnóstico local identifica la restricción sin filtrar filas ni consultas', () => {
  const error = {
    code: '23514',
    message: 'new row for relation "citas" violates check constraint "citas_preferencia_recepcion_valor_check"',
    details: 'Failing row contains (Nombre privado, 5500000000)',
    hint: 'Clave privada',
  };
  const result = describeSupabaseError(error, true);
  assert.ok(result.message.includes('23514 / citas_preferencia_recepcion_valor_check'));
  assert.equal(JSON.stringify(result).includes('Nombre privado'), false);
  assert.equal(JSON.stringify(result).includes('5500000000'), false);
  assert.equal(JSON.stringify(result).includes('Clave privada'), false);
  assert.equal(describeSupabaseError(error, false).message.includes('citas_preferencia'), false);
  assert.equal(describeSupabaseError({ code: 'P0001', message: 'Horario ocupado' }, false).message, 'Este horario acaba de ocuparse. Elige otro.');
  assert.equal(describeSupabaseError({ message: 'Datos desconocidos privados' }, true).message.includes('privados'), false);
});


test('El rechazo de condiciones da una explicación conocida sin mostrar detalles privados',()=>{
 const result=describeSupabaseError({code:'P0001',message:'El equipo no cumple las condiciones para solicitar una revisión',details:'Nombre y teléfono privados'},false);
 assert.match(result.message,/condiciones declaradas/);assert.doesNotMatch(result.message,/privados/);
});

test('Actualización de seguimiento pendiente se explica sin exponer detalles de la base',()=>{
 const result=describeSupabaseError({code:'PGRST202',message:'Could not find the function public.atender_cita_admin_stack(p_datos) in the schema cache',details:'datos privados'},false);
 assert.match(result.message,/Falta aplicar la actualización de seguimiento/);
 assert.doesNotMatch(result.message,/p_datos|privados|schema/);
});
