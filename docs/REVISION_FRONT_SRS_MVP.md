# Pendientes del front frente al SRS
Fecha: 7 de octubre de 2026. Referencia: SRS v1.0.

El front de STACK utiliza Next.js, React, TypeScript y Tailwind CSS. Incluye catálogo, búsqueda y filtros, ficha por SKU, cotización de cuatro pasos, consentimiento, oferta, agenda, Trade-In y panel administrativo.

## Para completar el alcance
- Validar todos los modelos, capacidades, marcas y accesorios con los anexos B y D.
- Completar filtros públicos por subfamilia y sus reglas de combinación.
- Sustituir inventario y fotografías de prueba por registros reales.
- Confirmar dirección, horarios, garantía, condiciones y aviso legal aprobado.
- Mejorar el editor de catálogo maestro y reglas; actualmente la configuración avanzada usa JSON.
- Conectar y verificar GA4 con consentimiento y Google Calendar con el servicio de agenda.
- Implementar actualización entre sesiones para disponibilidad, inventario y citas.
- Completar la liberación del equipo apartado al cancelar citas y revisar el alta de inventario después de comprar.
- Revisar todos los recorridos con cuentas reales autorizadas, pruebas móviles y teclado.
- Configurar dominio del sitio y acceso del dashboard, publicar y verificar indexación.

## Modificables
Contacto, garantía, parámetros de oferta, bono Trade-In, ajuste de plaza, horarios, lugares, familias, marcas/modelos, elegibilidad, accesorios, aviso legal, ID GA4, inventario, referencias, estados de citas y revisión de cotizaciones.

La lista detallada está en `IMPLEMENTACION_SRS.md`. Los estados de producción y sus dependencias están en `ARRANQUE_MVP.md`. Tener la interfaz disponible no sustituye la validación de datos, integración y operación real.
