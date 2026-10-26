# STACK
MVP de compra y venta de tecnología con Next.js, TypeScript, React y Tailwind CSS. Preparado para Vercel y Supabase.

## Arranque
Requiere Node.js 22.18 o posterior.

```sh
npm ci
npm run dev
```

Abre http://127.0.0.1:4173. Panel: http://127.0.0.1:4173/#admin.

Sin conexión a Supabase utiliza inventario de prueba y almacenamiento del navegador. Para conectar el entorno real, configura las variables de `.env.example` en `.env.local` o Vercel.

## Validación y producción local
```sh
npm run typecheck
npm test
npm run build
npm run test:next
npm start
```

`npm start` requiere compilar antes.

### Solicitudes de citas y Trade-In

En bases existentes, aplicar `supabase/STACK_SOLICITUDES_CITA.sql` antes de usar el nuevo flujo; las instalaciones nuevas lo incluyen en `STACK_ACTIVAR_SUPABASE.sql`. Si se aplicó una versión anterior, volver a ejecutar el archivo actualizado. La actualización conserva los datos y mantiene el Trade-In en “Pendiente” incluso al autorizar la revisión presencial. Esa autorización aparta el equipo y habilita la agenda, sin confirmar el intercambio. El botón para agendar desde Cotizaciones aparece únicamente después de aceptar la revisión y precarga el horario solicitado. Las solicitudes públicas quedan en “Pendiente de confirmación” y ocupan el horario elegido. El panel permite confirmar o reprogramar la misma cita y consultar el WhatsApp desde su detalle. Aceptar la revisión no requiere un precio final; concretar la compra sí requiere una referencia válida. La integración para enviar mensajes por WhatsApp sigue pendiente.

## Seguimiento administrativo (tanda 1)

La agenda incluye una bandeja de citas pasadas sin resolver de todas las semanas, solicitudes por confirmar, contacto por WhatsApp y cierre con motivo. El paso del tiempo no registra inasistencia automáticamente. Al cancelar, registrar inasistencia o cerrar una operación con un equipo apartado, el administrador elige conservarlo o liberarlo. La liberación verifica otros compromisos al guardar, dentro de la misma transacción. Abrir WhatsApp prepara el mensaje; no lo envía ni registra contacto realizado.

En una base existente, aplicar `supabase/migrations/20261026000000_seguimiento_admin.sql` después de las migraciones anteriores y antes de publicar esta versión. El archivo de activación completa también la incluye. Esta actualización no se aplica automáticamente a una base remota. Los cierres conservan el historial, el motivo y la fecha de cierre; para retomar una operación cerrada se inicia una nueva solicitud.

## Solicitud completa del cliente (tanda 2)

Venta y Trade-In conservan los datos requeridos del equipo, condición, batería/ciclos según familia, accesorios, contacto y consentimiento. El recorrido los organiza en cuatro pasos: equipo, condición, contacto y visita. Compra requiere contacto y visita. Consultar un estimado no guarda una cotización; el botón “Enviar solicitud con horario” guarda cotización y cita juntas mediante una transacción. Un horario ocupado no deja registros incompletos. Los reintentos de la misma solicitud no duplican registros. La solicitud queda pendiente de confirmación por STACK.

Aplicar `supabase/migrations/20261026010000_solicitud_completa_cliente.sql` después de la actualización de seguimiento y antes de publicar esta versión. También está incluido en el archivo de activación completa. Los endpoints anteriores se conservan para compatibilidad; el nuevo formulario usa `/api/estimacion` y `/api/solicitudes`.

Al enviar se obtiene un enlace privado de consulta, sin cuenta, con vencimiento de 30 días. El acceso es de lectura y requiere un token firmado; el folio por sí solo no permite consultar. El token viaja en el fragmento de la URL y no se registra en los eventos de analítica. La vista omite contacto, notas y motivos internos. Los cambios de cita se solicitan por WhatsApp y los acuerda STACK; no modifican la agenda automáticamente. En modo de prueba el enlace solo funciona en el navegador que conserva los datos locales.

El avance del formulario se conserva 24 horas en `sessionStorage` de la pestaña; tras recargar se pide revisar y aceptar nuevamente el consentimiento. Los datos se eliminan al enviar correctamente o al empezar de nuevo. No se guardan datos de contacto en analítica. Las respuestas opcionales a un rechazo del estimado se registran como eventos sin contacto, sin crear una solicitud parcial.

## Experiencia y claridad (tanda 3)

Las citas distinguen el motivo de la visita y muestran por separado el equipo del cliente y el equipo de STACK en Trade-In. El código SKU pertenece únicamente al equipo de STACK. En ventas se conserva “Pago solicitado”; en compras y Trade-In se evita repetirlo. La consulta privada del cliente muestra también los dos equipos, sin notas ni costos internos.

El catálogo permite combinar presupuesto, capacidad, condición, familia, marca y disponibilidad, y ordenar por precio o nombre. Conserva filtros y posición de regreso desde una ficha en la misma pestaña. Las fichas incluyen disponibilidad, batería cuando corresponde, accesorios y garantía; los datos faltantes se identifican sin inventar condiciones. Los equipos apartados o vendidos ofrecen alternativas disponibles. Las preguntas frecuentes reflejan el envío completo y la confirmación posterior por STACK.

Esta tanda no requiere otra migración. Para operación real siguen siendo necesarias las actualizaciones de las tandas 1 y 2, el inventario y fotografías reales y las condiciones comerciales aprobadas por STACK.

## Estructura

- `pages/`: páginas, metadatos de producto y rutas API de Next.js.
- `src/components/`: estructura React y componentes de arranque en TypeScript.
- `src/lib/core.ts`: reglas tipadas de ofertas, elegibilidad, Trade-In, métricas y CSV.
- `src/runtime/`: módulo de interacciones del catálogo, cotizador y panel.
- `src/styles/`: Tailwind CSS y estilos específicos de STACK.
- `public/assets/`: fotografías e imágenes públicas.
- `src/server/api.ts`: validaciones y operaciones de API invocadas por Next.js.
- `supabase/migrations/`: esquema SQL preparado para el entorno de datos.
- `tests/`: pruebas de reglas, API y servidor Next de producción.

## Vercel
Importa el repositorio con el preset Next.js. Configura las variables de entorno y `PUBLIC_ORIGIN` con el origen exacto del despliegue. Los secretos no deben llevar el prefijo `NEXT_PUBLIC_`.

La conexión real, aplicación del esquema SQL y despliegue siguen pendientes. El modo de prueba no constituye una operación comercial.

## Documentación
- [Arquitectura y configuración](docs/ARQUITECTURA.md)
- [Requisitos implementados y modificables](docs/IMPLEMENTACION_SRS.md)
- [Arranque y pendientes](docs/ARRANQUE_MVP.md)
- [Pendientes del front](docs/REVISION_FRONT_SRS_MVP.md)
- [Eventos en español](docs/EVENTOS_SEGUIMIENTO.md)
- [Dashboard](docs/DASHBOARD_HANDOFF.md)
- [Documentación PDF](output/pdf/STACK_MVP_Documentacion_y_dashboard_v1.pdf)

## Referencias visuales
Las imágenes del inventario de prueba son referencias ilustrativas y no certifican stock ni especificaciones reales. Fotografías de Mac e iPad: Apple Newsroom; Dell: catálogo oficial; Lenovo: Lenovo StoryHub; imágenes de iPhone proporcionadas para el proyecto.
