import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import { mexicoDate } from '../src/lib/appointment-calendar.ts';
import { buildOperations, pendingTasks, taskAction, staleInventory, todayMetrics, renderBoard, renderToday, renderInventoryCards, renderFicha, whenLabel } from '../src/lib/admin-operations.ts';
import type { LocalDatabase } from '../src/types/runtime.ts';

const now = Date.parse('2026-11-25T18:00:00-06:00');
const hours = (n: number) => new Date(now + n * 3600000).toISOString();
const days = (n: number) => mexicoDate(now - n * 86400000);

function fixture(): LocalDatabase {
  const q = (id: string, extra = {}) => ({ id, cliente_nombre: id, equipo_modelo: 'iPhone 13', tipo_operacion: 'Venta a STACK', estado_cotizacion: 'Pendiente', resultado_operacion: 'Pendiente', monto_oferta_preliminar: 6200, created_at: hours(-48), ...extra });
  const c = (id: string, quote: string, offset: number, estado: string, extra = {}) => ({ id, cotizacion_id: quote, cliente_nombre: quote, fecha_hora: hours(offset), duracion_minutos: 30, estado_cita: estado, created_at: hours(-24), ...extra });
  return {
    config: structuredClone(C.defaults), precios_referencia: [], eventos_analitica: [],
    inventario: [
      { id: 'i1', sku: 'STK1', marca: 'Apple', modelo: 'iPhone 14', estado: 'Stock', fecha_compra: days(31), precio_publicacion: 8990, clasificacion: 'B', imagenes: [] },
      { id: 'i2', sku: 'STK2', marca: 'Apple', modelo: 'iPad Air', estado: 'Apartado', fecha_compra: days(3), precio_publicacion: 9490, clasificacion: 'A', imagenes: ['a', 'b', 'c', 'd', 'e'] },
      { id: 'i3', sku: 'STK3', marca: 'Apple', modelo: 'iPhone 12', estado: 'Vendido', precio_final_venta: 5000, fecha_venta: hours(-24) },
    ],
    cotizaciones_leads: [
      q('nueva'), q('agendada', { resultado_operacion: 'Aceptado' }), q('vencida', { resultado_operacion: 'Aceptado' }),
      q('asistio'), q('final', { resultado_operacion: 'Aceptado', monto_oferta_final: 5800 }), q('cerrada', { resultado_operacion: 'Compra concretada', monto_oferta_final: 5000 }),
    ],
    citas: [
      c('c1', 'nueva', 4, 'Pendiente de confirmación'), c('c2', 'agendada', 2, 'Agendada'), c('c3', 'vencida', -24, 'Agendada'),
      c('c4', 'asistio', -3, 'Asistió'), c('c5', 'final', -24, 'Asistió'), c('c6', 'cerrada', -48, 'Completada'),
      { id: 'c7', cotizacion_id: null, tipo: 'Compra', cliente_nombre: 'Daniela', fecha_hora: hours(3), duracion_minutos: 30, estado_cita: 'Agendada', inventario_id: 'i2' },
    ],
  };
}

test('Cada cotización y cita se convierte en una operación con su etapa', () => {
  const ops = buildOperations(fixture(), now), stage = (id: string) => ops.find(o => o.id === id)!.stage;
  assert.equal(stage('nueva'), 0);
  assert.equal(stage('agendada'), 1);
  assert.equal(stage('vencida'), 1);
  assert.equal(stage('asistio'), 2);
  assert.equal(stage('final'), 3);
  assert.equal(stage('cerrada'), 4);
  const direct = ops.find(o => o.id === 'c_c7')!;
  assert.equal(direct.kind, 'COMPRA');
  assert.equal(direct.stage, 1);
  assert.equal(ops.length, 7);
});

test('Visita vencida solo si falta la asistencia; quien ya asistió no cuenta como vencida', () => {
  const ops = buildOperations(fixture(), now);
  assert.deepEqual(ops.filter(o => o.late).map(o => o.id), ['vencida']);
});

test('Pendientes: vencidas primero, luego por confirmar, oferta final y revisión; las confirmadas a tiempo no cuentan', () => {
  const tasks = pendingTasks(buildOperations(fixture(), now));
  assert.deepEqual(tasks.map(o => o.id), ['vencida', 'nueva', 'final', 'asistio']);
});

test('Acciones: asistencia y confirmación son directas; el resto abre la ficha', () => {
  const ops = buildOperations(fixture(), now), action = (id: string) => taskAction(ops.find(o => o.id === id)!);
  assert.match(action('vencida')!.attr!, /data-op-attend="c3"/);
  assert.match(action('nueva')!.attr!, /data-op-confirm="c1"/);
  assert.equal(action('asistio')!.href, '#admin/operacion/asistio');
  assert.equal(action('cerrada'), null);
});

test('Inventario detenido y métricas de Hoy', () => {
  const db = fixture(), ops = buildOperations(db, now);
  assert.deepEqual(staleInventory(db, now).map(r => [r.item.sku, r.days]), [['STK1', 31]]);
  const m = todayMetrics(db, ops, now);
  assert.equal(m.sales, 5000);
  assert.equal(m.stock, 1);
  assert.equal(m.stale, 1);
  assert.equal(m.toConfirm, 1);
});

test('Fechas relativas en hora de Ciudad de México', () => {
  assert.equal(whenLabel(now, now), 'Hoy 18:00');
  assert.equal(whenLabel(now + 86400000, now), 'Mañana 18:00');
  assert.equal(whenLabel(now - 86400000, now), 'Ayer 18:00');
});

test('Las pantallas se generan sin escapar datos del cliente', () => {
  const db = fixture();
  db.cotizaciones_leads[0].cliente_nombre = '<img src=x onerror=alert(1)>';
  const ops = buildOperations(db, now);
  for (const html of [renderToday(db, ops, false, now), renderBoard(ops, 'Todas', false), renderFicha(db, ops.find(o => o.id === 'nueva'), { details: '', review: '', schedule: '', busy: false }, now)])
    assert.ok(!html.includes('<img src=x'), 'el nombre debe ir escapado');
  assert.match(renderBoard(ops, 'Todas', false), /POR CONFIRMAR, 1 operación/);
  assert.match(renderBoard(ops, 'Compra', false), /POR CONFIRMAR, 0 operaciones/);
});

test('Inventario: filtros, antigüedad y banderas', () => {
  const db = fixture();
  const all = renderInventoryCards(db, 'Todos', false, now);
  assert.match(all, /2 EQUIPOS · \$18,480\./);
  assert.match(all, /APARTADO/);
  assert.match(all, /31 días/);
  assert.match(renderInventoryCards(db, 'Detenidos', false, now), /1 EQUIPO · \$8,990\./);
  assert.match(renderInventoryCards(db, 'Grado A', false, now), /STK2/);
  assert.ok(!renderInventoryCards(db, 'Grado A', false, now).includes('data-quick-sale="i1"'));
});
