# Implementación del panel de admin (rediseño)

Referencia: `PANEL_ADMIN_HANDOFF.md` y `handoff-panel-admin/`.

## Qué se implementó

- **Marco nuevo**: cabecera negra con navegación, búsqueda (Ctrl K), menú `+ NUEVO` y barra inferior en móvil. Sustituye a la barra lateral.
- **Hoy** (`#admin/hoy`, pantalla inicial), **Operaciones** (`#admin/operaciones`), **Ficha** (`#admin/operacion/<id>`), **Inventario** en tarjetas (`#admin/inventario`) y **Móvil** (< 760 px).
- **Operación = cotización + su cita.** La etapa se deriva de datos reales (`src/lib/admin-operations.ts`): cerrada → oferta final cargada → cita `Asistió` → cita `Agendada` → por confirmar. Las citas sin cotización (compras directas) también aparecen.
- Las acciones directas del tablero reutilizan lo que ya existía: confirmar visita y registrar asistencia guardan la cita; revisión, oferta final, agendar, reprogramar, cierre con motivo, venta rápida, fotos, edición, importación y ocultar usan los formularios y diálogos del MVP.
- Citas, Precios, Eventos, Ajustes y Cotizaciones se conservan con su contenido anterior bajo el marco nuevo.

Archivos: `src/lib/admin-operations.ts` (modelo y pantallas), `src/runtime/mvp-runtime.ts` (shell y acciones), `src/styles/panel.css`, `tests/admin-operations.test.ts`.

## Diferencias respecto a las maquetas

| Maqueta | Implementación | Motivo |
|---|---|---|
| Campo "Oferta final" editable en la Ficha | Formulario de revisión existente: condición validada → el sistema calcula la oferta | El monto sale de `reviewQuoteAmount`; no se debe teclear libremente |
| Botón "Hecho · deshacer" en Hoy | La tarea desaparece al ejecutar la acción y se muestra un aviso | Los cambios son reales, no un interruptor local |
| Detenido ≥ 18 días | Detenido > 20 días | Mantiene el umbral ya usado por la etiqueta "Parado" |
| Estados por tipo de equipo | `OCULTO`, `APARTADO`, `N/5 FOTOS` son banderas, no estados nuevos | Los estados siguen siendo Stock / Apartado / Vendido |
| Vista "Semana" del tablero | Enlace al calendario de Citas | Ya existe una vista semanal |
| Reprogramar, Pedir valoración | Reprogramar abre el agendador; "Pedir valoración" no se implementó | Sin definición de flujo |

## Pendiente

- Estados de carga/esqueleto, vacío de búsqueda y móvil de la Ficha no tienen diseño propio.
- Contraste de `#c0262d`, `#a15c00` y `#137a3f` por verificar; viven como variables en `panel.css`.
- Verificado con datos de muestra del modo demo (`/demo#admin`) y 87 pruebas; no contra Supabase real.
