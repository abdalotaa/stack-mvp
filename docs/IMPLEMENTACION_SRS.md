# Estado del MVP y modificables

Actualizado el 7 de octubre de 2026. Stack de aplicación: Next.js, React, TypeScript y Tailwind CSS. Referencia: SRS v1.0. El documento de requisitos no autoriza por sí mismo publicaciones ni cambios en cuentas externas.

## Recorridos implementados

| Alcance del SRS | Implementación | Dependencia para producción |
| --- | --- | --- |
| Home compra/venta | Venta prioritaria, compra, Trade-In, condición A/B/C y preguntas frecuentes | Copy final del negocio |
| Cotización por familia | iPhone, MacBook, iPad, Android, computadoras, tablets y consolas; sugerencias de modelo, campos y accesorios por familia | Catálogo maestro y reglas de anexos B/D |
| Elegibilidad | Funcionalidad, bloqueos, pantalla rota, batería mínima y piezas cambiadas según familia | Confirmar reglas de operación |
| Contacto y consentimiento | Nombre/WhatsApp antes de revelar oferta, aceptación y versión del aviso | Aviso final aprobado; modo real bloqueado mientras falte |
| Oferta | Referencia exacta marca/modelo/capacidad/grado, CeX + $1; reglas de margen/capital; 24 horas y revisión física | CSV real; no se ofrece un precio automático sin referencia |
| Rechazo | Motivo, monto esperado, oferta externa y fuente opcionales | Uso operativo de seguimiento |
| Agenda | Disponibilidad, 30 minutos configurables, lugares, ajuste plaza, pago, resumen y folio | Migración y conexión; calendario externo aún no sincronizado |
| Trade-In | Producto disponible, bonificación, diferencia a pagar o saldo a favor | Confirmar 7% y políticas reales |
| Catálogo | Búsqueda, filtros de familia/marca/estado, stock/apartado/vendido, destacados | Stock vigente real |
| Ficha | Ruta propia, SKU, galería, especificaciones, condición, accesorios, garantía y WhatsApp | Fotografías y garantía reales; placeholder si falta foto |
| Administración | Alta, edición y reutilización; SKU; compras/ventas, costos, margen, utilidad y días en inventario | Usuarios autorizados de Supabase Auth y migración |
| Archivos | Precios CeX CSV con mapeo, stock CSV con exclusión de histórico, carga de fotos | Archivos reales y bucket de Storage |
| Revisión presencial | Reclasificar/recalcular oferta, registrar resultado, notas y vínculo a contrato | Procedimiento de revisión y contrato final; alta de compra se captura desde inventario |
| Asistencia | Marcar asistencia, inasistencia, cancelación y operación completada | Uso del panel con cuentas autorizadas |
| Seguimiento | 20 eventos en español, conteos y registro operativo; integración GA4 con consentimiento | ID real y conexión; no hay etiquetas publicadas en Google |
| Privacidad de inventario | API pública con columnas permitidas; costos, IMEI, serie, compradores y márgenes privados | Servidor con secretos y permisos correctos |
| SEO | Fichas legibles, metadatos, canonical y datos Product desde servidor | Dominio y publicación; comprobar indexación después del lanzamiento |

## Todo lo modificable desde el panel

- Contacto: WhatsApp, dirección de tienda y garantía pública.
- Seguimiento: ID de medición GA4. Los nombres de eventos están centralizados en `src/lib/core.ts`; cambiar uno requiere actualizar su configuración externa.
- Valuación: diferencia sobre CeX, bonificación Trade-In, ajuste en plaza, margen mínimo y máximo de capital por oferta.
- Agenda: lugares, horarios, días de atención y duración de cita.
- Cotizador: familias, marcas/modelos, campos habilitados, reglas de elegibilidad y accesorios por familia. Las estructuras avanzadas se editan como JSON en el panel.
- Legal: aviso de privacidad, versión y estado de aprobación. La aprobación corresponde al responsable del negocio.
- Precios de referencia: marca, modelo, capacidad, grado y precio mediante CSV con columnas mapeadas.
- Inventario: marca, familia/subfamilia, modelo, capacidad, RAM, procesador, color, condición y estética, batería/ciclos, accesorios, fotos, precio público, estado, destacados, etiqueta comercial y visibilidad de vendidos.
- Datos privados de inventario: IMEI, número de serie, costo/fecha de compra, proveedor/origen, pago de compra, precio mínimo; precio/comprador/pago/fecha de venta. Los cálculos de utilidad, margen y días son automáticos.
- Cotizaciones: grado revisado, resultado de operación, notas y URL del contrato. La oferta final se recalcula con la referencia cargada.
- Citas: estado de asistencia/operación.

## Se cambia en archivos o plataforma

- Textos/secciones de home, diseño, colores y composición: archivos actuales de la interfaz; no hay editor visual de contenido.
- Dominio, credenciales, usuarios administradores, secreto de reservas y bucket: configuración del servidor/plataforma. Ningún secreto se guarda en la interfaz pública.
- Conexión de calendario externo, nuevas reglas avanzadas o nuevas integraciones: trabajo adicional de integración.

## Validación y límites

Pruebas automatizadas: valuación, exclusiones, Trade-In en ambos sentidos, límites financieros, CSV, métricas y API con Supabase simulado. En navegador se recorrió cotización, consentimiento, oferta, cita con plaza/Trade-In, apartado, ficha y CSV de precios/stock con datos ficticios.

No se modificó la base remota ni se desplegó. El MVP local conserva datos en ese navegador y muestra claramente la simulación. Los archivos preparados para Supabase necesitan aplicación y pruebas reales antes de declarar cumplimiento operativo al 100%. Consulta `ARRANQUE_MVP.md` para los pendientes concretos de lanzamiento.
