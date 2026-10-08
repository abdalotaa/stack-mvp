# Eventos de seguimiento de STACK

Los nombres del MVP están en español y siguen el SRS 13 y 14. Son eventos personalizados de GA4 y nombres de `tipo_evento` en Supabase. Los nombres internos de etiquetas sugeridos en Tag Manager son `GA4 — nombre_del_evento`; sus activadores son `Evento — nombre_del_evento`. Esta nomenclatura no significa que haya un contenedor de Google configurado.

| Evento | Momento |
| --- | --- |
| busqueda_realizada | Enviar búsqueda de catálogo |
| producto_visto | Abrir ficha individual |
| clic_ficha | Pulsar tarjeta o enlace de producto |
| clic_whatsapp | Pulsar contacto de WhatsApp |
| cotizacion_iniciada | Abrir flujo de venta o Trade-In |
| cotizacion_terminada | Guardar contacto, equipo y resultado de cotización |
| oferta_mostrada | Revelar monto preliminar válido |
| oferta_aceptada | Elegir continuar a agenda |
| oferta_rechazada | Elegir rechazo |
| respuesta_rechazo_guardada | Guardar preguntas opcionales de recuperación |
| cita_iniciada | Entrar a agenda |
| cita_agendada | Reserva guardada y confirmada |
| asistencia_registrada | Operador marca Asistió |
| inasistencia_registrada | Operador marca No asistió |
| compra_concretada | Operador registra compra de equipo por STACK |
| compra_no_concretada | Operador registra compra no concretada |
| venta_registrada | Operador marca inventario Vendido |
| forma_pago_preferida | Elegir efectivo, transferencia o Trade-In |
| trade_in_seleccionado | Elegir Trade-In |
| producto_interes_trade_in | Elegir producto disponible para Trade-In |

`datos_evento` incluye una lista permitida de parámetros: producto/SKU, familia/modelo/capacidad/grado, montos, motivo categórico de rechazo, oferta externa/fuente, lugar, preferencia de pago, estado, resultados, bonificación/diferencia/paso y sesión/página. Nombres, teléfonos, IMEI, series, notas libres y textos de contacto no se envían a Analytics.

El evento `busqueda_realizada` guarda número de resultados. El término se conserva únicamente en el registro operativo, con filtro de correos y posibles teléfonos. No se manda texto libre de búsqueda a Google. El filtro reduce entradas accidentales; los operadores deben evitar usar el buscador para introducir datos personales.

Supabase y GA4 son destinos independientes. La vista local guarda eventos en este navegador. Con el servidor configurado, `/api/eventos` guarda en `eventos_analitica`; los eventos de asistencia, compra y venta requieren sesión de administrador. GA4 recibe eventos únicamente con consentimiento en Privacidad. El ID de medición real se configura desde el panel y activa la carga de Google tag después del consentimiento. No se configuró una cuenta externa ni un ID inventado.
