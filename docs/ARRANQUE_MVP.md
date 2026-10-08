# Arranque del MVP de STACK

El MVP incluye el flujo de cuatro pasos, fichas individuales, agenda, Trade-In, recuperación de rechazo, panel operativo y eventos en español. WhatsApp configurado: 56 4674 6029, código de país México. La vista local permite revisar las pantallas sin modificar Supabase.

## Prueba local

Ejecuta `npm ci` y `npm run dev` con Node 22.18 o posterior y abre `http://127.0.0.1:4173`. Para producción local: `npm run build` y después `npm start`. El punto de entrada actual es Next.js. El panel está en `#admin`. En modo local, datos e inventario de muestra se guardan en localStorage de ese navegador. No es una autenticación de producción y no se agenda una visita real. Evita introducir datos personales reales en las pruebas.

No hay referencias de precio inventadas. Importa el CSV de prueba incluido para recorrer la oferta completa; la cotización debe usar marca/modelo/capacidad/grado presentes en el CSV. El archivo es una fixture de pruebas, no una base de precios de STACK ni CeX.

## Conexión a Supabase

1. Revisar y aplicar `supabase/migrations/20261006_mvp_stack.sql` en el proyecto. Se preparó para las cinco tablas observadas; no se ejecutó en la sesión. Si existen referencias duplicadas, el índice único fallará sin borrar registros.
2. Configurar las variables de `.env.example` en `.env.local` o Vercel. Next.js carga `.env.local` automáticamente. `SUPABASE_SECRET_KEY` o `SUPABASE_SERVICE_ROLE_KEY` nunca se entrega al navegador ni debe usar el prefijo `NEXT_PUBLIC_`. El API key público se usa en servidor para autenticación. `BOOKING_SECRET` debe ser un secreto aleatorio largo. `STACK_ADMIN_USER_IDS` contiene UUID de Edgar y administradores aprobados.
3. Mantener las tablas privadas con RLS. El servidor entrega únicamente columnas públicas de inventario y verifica sesiones con Supabase Auth antes de administrar. No se habilita lectura pública de todas las columnas ni escritura anónima directa.
4. Completar dirección, garantía, catálogo maestro, horarios reales, reglas y texto legal/versionado en Configuración. El servidor bloquea captura de contacto/citas hasta que el aviso esté aprobado. Cargar solo stock vigente y precios reales.
5. Comprobar recorridos con cuentas y datos de prueba. La RPC de reserva serializa agenda/inventario para impedir doble reserva; el servidor firma acceso a cotización y no permite editar otra cotización con solo su ID.

`vercel.json` configura la integración nativa de Next.js con Vercel. No se desplegó. Con `PUBLIC_ORIGIN` configurado, las fichas de inventario real se sirven con título, descripción, canonical y datos Product indexables. URLs: `/equipos/modelo-stk000123`. No se publican costos, IMEI, series ni compradores. El esquema de datos Product no anuncia valoraciones ni garantías inexistentes.

## Pendientes de lanzamiento

- Aplicación y prueba real de la migración y conexión: aún no hay secretos del proyecto en el entorno de este workspace.
- CSV real y mapeo del anexo A; catálogo/modelos del anexo B. El mapeo de encabezados se elige en el panel. Los números de precio deben usar punto decimal; comas se interpretan como separadores de miles.
- Aviso final y condiciones aprobados del anexo C; parámetros por familia y Trade-In del anexo D. El 7% es modificable y tentativo; ajuste de plaza $100 y diferencia CeX $1 siguen el SRS.
- Dirección de tienda, garantía, inventario/fotos reales y disponibilidad de plazas/horarios.
- Integración efectiva con Google Calendar u otro proveedor: esta versión consulta y reserva horarios propios en Supabase; no sincroniza aún el calendario externo. La agenda está separada en servicio/RPC para conectar esa integración.
- GA4: falta el ID de medición real, configurable en el panel. El MVP carga Google tag después del consentimiento. Tag Manager es opcional si se adopta ese método de instalación; no se configuró una cuenta externa.
- Fotos: la carga directa está implementada y valida PNG/JPEG/WebP, hasta 5 MB en servidor. Falta crear/configurar el bucket `inventario` (o `STACK_STORAGE_BUCKET`) y cargar fotos reales. La vista local admite archivos pequeños de hasta 500 KB.
- Stock: la importación CSV está implementada con mapeo de columnas y exclusión de histórico cuando se mapea estado. Falta el archivo real de stock; revisar el mapeo antes de importar. SKU y cálculos se resuelven al guardar.
- Asistencia, compra y venta pueden registrarse. Compra concretada todavía no da de alta automáticamente el equipo en inventario: se reutiliza/crea desde panel para capturar sus datos físicos y costo.
- Confirmar permisos/usuarios/propiedad de cuentas y realizar QA real con Supabase, datos persistidos y los criterios SRS 21.

Los tableros avanzados, algoritmo avanzado, carrito, checkout, depósito automático y pagos en línea permanecen fuera del MVP. El anterior documento de revisión se conserva como auditoría inicial; este documento describe la implementación nueva y sus límites.
