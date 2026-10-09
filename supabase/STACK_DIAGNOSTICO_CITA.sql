-- Ejecuta TODO este único bloque. No usa tablas temporales.
-- Devuelve un ERROR intencional con el diagnóstico; ningún cambio queda guardado.
do $diagnostico$
declare
  equipo uuid;
  codigo text;
  mensaje text;
  contexto text;
begin
  select id into equipo from public.inventario where sku='STK000001';
  -- El bloque de excepción revierte todos los efectos de la llamada.
  begin
    perform public.reservar_cita_stack(jsonb_build_object(
      'tipo','Compra',
      'inventario_id',equipo,
      'fecha_hora','2026-10-14T11:30:00-06:00',
      'lugar','Solesta',
      'preferencia_recepcion_valor',null,
      'cliente_nombre','Prueba técnica',
      'cliente_whatsapp','5500000000',
      'consentimiento_version','mock-local-v1',
      'mock_local',true
    ));
    raise exception using errcode='ZX001', message='La función sí pudo reservar. La prueba se revirtió; revisar el envío desde Next.js.';
  exception when others then
    get stacked diagnostics codigo=returned_sqlstate, mensaje=message_text, contexto=pg_exception_context;

  end;
  -- Devolver el diagnóstico como ERROR es intencional: garantiza la reversión.
  raise exception using message=format(E'DIAGNOSTICO DE RESERVA\nCódigo original: %s\nMensaje: %s\nContexto: %s',codigo,mensaje,contexto);
end;
$diagnostico$;
