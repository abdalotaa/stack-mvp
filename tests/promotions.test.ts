import test from 'node:test';
import assert from 'node:assert/strict';
import { describeSchedule, promotionStatus, publicPromotion, scheduleFromHours, scheduleMode, validatePromotion, validatePromotionOrder, visiblePromotions, type Promotion } from '../src/lib/promotions.ts';

const NOW = Date.parse('2026-12-08T15:00:00Z');
const promo = (over: Partial<Promotion> = {}): Promotion => ({ id: '00000000-0000-4000-8000-000000000001', titulo: 'Hot Sale', imagen_escritorio: 'https://cdn.example.com/a.jpg', imagen_movil: null, inventario_id: null, activa: true, orden: 0, inicia_en: null, termina_en: null, ...over });

test('El estado de una promoción depende de la pausa y de su vigencia', () => {
  assert.equal(promotionStatus(promo(), NOW), 'activa');
  assert.equal(promotionStatus(promo({ activa: false }), NOW), 'pausada');
  assert.equal(promotionStatus(promo({ inicia_en: '2026-12-09T00:00:00Z' }), NOW), 'programada');
  assert.equal(promotionStatus(promo({ termina_en: '2026-12-08T14:59:59Z' }), NOW), 'vencida');
  assert.equal(promotionStatus(promo({ termina_en: new Date(NOW).toISOString() }), NOW), 'vencida', 'el fin es exclusivo');
  assert.equal(promotionStatus(promo({ inicia_en: new Date(NOW).toISOString() }), NOW), 'activa', 'el inicio es inclusivo');
});

test('El inicio solo muestra promociones activas, vigentes y en orden', () => {
  const list = [
    promo({ id: 'b', orden: 2 }), promo({ id: 'a', orden: 1 }), promo({ id: 'p', activa: false }),
    promo({ id: 'v', termina_en: '2026-12-01T00:00:00Z' }), promo({ id: 'f', inicia_en: '2026-12-20T00:00:00Z' }),
  ];
  assert.deepEqual(visiblePromotions(list, true, NOW).map(p => p.id), ['a', 'b']);
  assert.deepEqual(visiblePromotions(list, false, NOW), [], 'el interruptor general oculta toda la sección');
});

test('Por horas: empieza ahora y termina después de las horas indicadas', () => {
  assert.deepEqual(scheduleFromHours(24, NOW), { inicia_en: '2026-12-08T15:00:00.000Z', termina_en: '2026-12-09T15:00:00.000Z' });
  assert.throws(() => scheduleFromHours(0, NOW), /entre 1/);
  assert.throws(() => scheduleFromHours(1.5, NOW), /entre 1/);
  assert.throws(() => scheduleFromHours(24 * 61, NOW), /entre 1/);
});

test('Valida lo que llega del panel', () => {
  const clean = validatePromotion({ titulo: '  Buen Fin  ', imagen_escritorio: 'https://x.supabase.co/storage/v1/object/public/fotos/a.jpg', activa: true, inventario_id: '', imagen_movil: '' });
  assert.equal(clean.titulo, 'Buen Fin');
  assert.equal(clean.inventario_id, null);
  assert.equal(clean.imagen_movil, null);
  assert.equal(clean.orden, 0);
  assert.throws(() => validatePromotion({ titulo: '', imagen_escritorio: 'https://a/b.jpg', activa: true }), /nombre/);
  assert.throws(() => validatePromotion({ titulo: 'x', activa: true }), /banner/);
  assert.throws(() => validatePromotion({ titulo: 'x', imagen_escritorio: 'javascript:alert(1)', activa: true }), /imagen/i);
  assert.throws(() => validatePromotion({ titulo: 'x', imagen_escritorio: 'http://inseguro.com/a.jpg', activa: true }), /HTTPS/);
  assert.throws(() => validatePromotion({ titulo: 'x', imagen_escritorio: 'https://a/b.jpg', activa: 'si' }), /activa/);
  assert.throws(() => validatePromotion({ titulo: 'x', imagen_escritorio: 'https://a/b.jpg', activa: true, inventario_id: 'no-uuid' }), /equipo/);
  assert.throws(() => validatePromotion({ titulo: 'x', imagen_escritorio: 'https://a/b.jpg', activa: true, inicia_en: '2026-12-10T00:00:00Z', termina_en: '2026-12-09T00:00:00Z' }), /posterior/);
});

test('Las imágenes en base64 solo se aceptan en la prueba local', () => {
  const data = 'data:image/png;base64,iVBORw0KGgo=';
  assert.throws(() => validatePromotion({ titulo: 'x', imagen_escritorio: data, activa: true }), /HTTPS/);
  assert.equal(validatePromotion({ titulo: 'x', imagen_escritorio: data, activa: true }, { allowData: true }).imagen_escritorio, data);
});

test('La respuesta pública no expone campos internos', () => {
  const view = publicPromotion({ ...promo(), activa: true, created_at: 'x', updated_at: 'y' });
  assert.deepEqual(Object.keys(view).sort(), ['id', 'imagen_escritorio', 'imagen_movil', 'inicia_en', 'inventario_id', 'orden', 'termina_en', 'titulo']);
});

test('El orden solo acepta identificadores únicos', () => {
  const a = '00000000-0000-4000-8000-00000000000a', b = '00000000-0000-4000-8000-00000000000b';
  assert.deepEqual(validatePromotionOrder([a, b]), [a, b]);
  assert.throws(() => validatePromotionOrder([a, a]), /inválido/);
  assert.throws(() => validatePromotionOrder('a'), /inválido/);
});

test('Describe la vigencia para el panel', () => {
  assert.equal(describeSchedule(promo(), NOW), 'Sin fecha de fin');
  assert.match(describeSchedule(promo({ termina_en: '2026-12-09T03:00:00Z' }), NOW), /^Termina en 12 horas/);
  assert.match(describeSchedule(promo({ termina_en: '2026-12-26T06:00:00Z' }), NOW), /^Hasta el/);
  assert.match(describeSchedule(promo({ inicia_en: '2026-12-20T06:00:00Z' }), NOW), /^Empieza el/);
  assert.match(describeSchedule(promo({ termina_en: '2026-12-01T06:00:00Z' }), NOW), /^Terminó el/);
  assert.equal(scheduleMode(promo()), 'sin-limite');
  assert.equal(scheduleMode(promo({ termina_en: '2026-12-26T06:00:00Z' })), 'fechas');
});
