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
