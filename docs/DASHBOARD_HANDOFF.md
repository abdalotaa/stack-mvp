# Adaptación del handoff del dashboard

Referencia recibida: `Rediseño del dashboard total.zip`. Su contenido original se conserva en `docs/handoff-dashboard`. Se utilizó como referencia visual; no se incorporó ni ejecutó su runtime `support.js` en el MVP.

## Implementado

- Barra lateral de 232 px, navegación activa, cabecera blanca, fondo gris y acento azul según el handoff.
- Panel separado visualmente de la cabecera y pie públicos; conserva el acceso de regreso a la tienda.
- Cinco indicadores calculados con los registros cargados: stock, ventas de los últimos siete días, cotizaciones pendientes, citas del día en Ciudad de México y promedio de márgenes de ventas registradas. No se copiaron cifras ni tendencias ficticias del handoff.
- Inventario con badges de condición y estado, búsqueda, mensaje sin resultados, acciones de edición/reutilización y altas/importación existentes.
- Cotizaciones compactas con revisión desplegable; citas con hora, lugar, preferencia y actualización de estado.
- Configuración agrupada en tienda/contacto, precios/Trade-In, límites, medición/privacidad y texto legal. JSON avanzado conservado en una sección desplegable.
- Eventos como lista cronológica con datos desplegables y resumen de los 20 tipos de evento.
- Navegación horizontal y tarjetas en dos columnas en móvil; tablas con desplazamiento interno.

## Alcance y diferencias

Los estados de inventario siguen siendo Stock, Apartado y Vendido. “Publicado” aparece en el ejemplo visual, pero no se añadió como estado nuevo del negocio. La tabla CeX conserva referencias de adquisición; no compara esos importes con precios de venta como si fueran equivalentes.

Las notificaciones por correo, recordatorios y sincronización automática de CeX del handoff son controles de muestra, no integraciones existentes. Se conservaron los controles funcionales del MVP. La autenticación de producción, conexión real y publicación en subdominio requieren configuración antes de producción.

Archivos de implementación: `src/runtime/mvp-runtime.ts`, `src/styles/dashboard.css` y `src/components/StorefrontShell.tsx`; Next.js empaqueta la interfaz y sus estilos. El handoff no se sirve desde el servidor público.

## Verificación

Las 10 pruebas automatizadas pasan, incluida la entrega de la hoja de estilos y la protección de archivos privados. En navegador se verificaron navegación de las seis secciones, búsqueda, edición y guardado de un registro ficticio, guardado de configuración, apertura de revisión, citas, eventos y vistas de escritorio y móvil. No se modificó Supabase remoto.
