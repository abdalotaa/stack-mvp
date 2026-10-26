import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import { activityEvents, activitySummary, describeActivity, renderActivityDashboard } from '../src/lib/activity-dashboard.ts';
import type { LocalDatabase } from '../src/types/runtime';

const now = Date.parse('2026-10-08T18:00:00Z');
function data(): LocalDatabase {
  return { config: C.defaults, inventario: [{ id: 'phone', modelo: 'iPhone 15', sku: 'STK000006' }], precios_referencia: [], citas: [], cotizaciones_leads: [], eventos_analitica: [
    { tipo_evento: 'clic_ficha', fecha_evento: '2026-10-08T10:00:00-06:00', datos_evento: { producto_id: 'phone' }, origen_dispositivo: 'Desktop' },
    { tipo_evento: 'producto_visto', fecha_evento: '2026-10-08T10:01:00-06:00', datos_evento: { producto_id: 'phone' }, origen_dispositivo: 'Mobile' },
    { tipo_evento: 'cotizacion_iniciada', fecha_evento: '2026-10-08T10:02:00-06:00', datos_evento: {} },
    { tipo_evento: 'cotizacion_terminada', fecha_evento: '2026-10-08T10:03:00-06:00', datos_evento: {} },
    { tipo_evento: 'cita_iniciada', fecha_evento: '2026-10-08T10:04:00-06:00', datos_evento: {} },
    { tipo_evento: 'cita_agendada', fecha_evento: '2026-10-08T10:05:00-06:00', datos_evento: {} },
    { tipo_evento: 'clic_whatsapp', fecha_evento: '2026-10-08T10:06:00-06:00', datos_evento: {} },
    { tipo_evento: 'venta_registrada', fecha_evento: '2026-09-01T10:00:00-06:00', datos_evento: {} },
  ] };
}

test('Resumen cuenta acciones confirmadas sin confundir aperturas con resultados', () => {
  const events = activityEvents(data(), '7', now);
  assert.deepEqual(activitySummary(events), { views: 1, quotes: 1, whatsapp: 1, bookings: 1 });
  assert.equal(events[0].tipo_evento, 'clic_whatsapp');
  assert.equal(events.length, 7);
});

test('Periodo Hoy usa fecha de México y descarta fechas inválidas o futuras', () => {
  const snapshot = data();
  snapshot.eventos_analitica = [
    { fecha_evento: '2026-10-08T02:00:00Z' },
    { fecha_evento: '2026-10-08T08:00:00Z' },
    { fecha_evento: '2026-10-09T08:00:00Z' },
    { fecha_evento: 'invalid' },
  ];
  assert.equal(activityEvents(snapshot, 'today', now).length, 1);
});

test('Historial traduce equipos y dispositivos; filtros y contenido se escapan', () => {
  const snapshot = data();
  const description = describeActivity(snapshot.eventos_analitica[1], snapshot);
  assert.equal(description.device, 'Celular');
  assert.ok(description.explanation.includes('iPhone 15'));
  snapshot.eventos_analitica.push({ tipo_evento: 'busqueda_realizada', fecha_evento: '2026-10-08T10:07:00-06:00', datos_evento: { termino_busqueda: '<script>bad</script>', resultados: 0 } });
  const html = renderActivityDashboard(snapshot, { period: '7', category: 'Catálogo', limit: 12 }, true, 0, now);
  assert.ok(html.includes('&lt;script&gt;bad&lt;/script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<h5>Se confirmó una cita</h5>'));
  assert.ok(html.includes('value="Todas"'));
});

test('Solicitudes guardadas no se presentan como confirmaciones; conteos operativos usan estados reales',()=>{
  const snapshot=data();snapshot.citas=[{estado_cita:'Pendiente de confirmación'},{estado_cita:'Agendada'},{estado_cita:'Asistió'},{es_bloqueo:true,estado_cita:'Agendada'}];
  const html=renderActivityDashboard(snapshot,{period:'7',category:'Todas',limit:12},true,0,now);
  assert.match(html,/Solicitudes de cita recibidas/);
  assert.match(html,/Se recibió una solicitud de cita/);
  assert.doesNotMatch(html,/Citas confirmadas/);
  assert.match(html,/Confirmadas por atender<\/dt><dd>1/);
  assert.match(html,/Esperan confirmación<\/dt><dd>1/);
});
