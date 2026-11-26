# Propuesta de panel de administración más ergonómico

Prototipo navegable en **`/design/admin`** (con `npm run dev`: http://127.0.0.1:4173/design/admin). Convive con el panel actual (`/#admin`, `/demo#admin`) y no lo modifica. Usa datos de ejemplo en memoria: no lee ni escribe Supabase ni el navegador, y los botones solo simulan el resultado.

## Qué cambia y por qué

| Hoy | Propuesta | Motivo |
|---|---|---|
| 7 secciones al mismo nivel en el menú | 3 principales (**Hoy, Operaciones, Inventario**) y 3 herramientas (Precios, Actividad, Ajustes) | El trabajo diario ocurre en tres lugares; lo demás se usa de vez en cuando. |
| Cotizaciones y Citas separadas, aunque abren la misma ficha | Una sola sección **Operaciones** con etapas (Por confirmar → Confirmada → En revisión → Oferta final → Cerrada) y vista **Lista / Agenda** | Una solicitud es un solo recorrido; ya no hay que adivinar en qué pestaña buscarla. |
| Inicio: métricas grandes y bandeja aparte; botones que repiten el menú | **Hoy**: métricas en una franja, «Por hacer» ordenado por urgencia con el botón del siguiente paso en cada fila, agenda del día e inventario detenido | Abrir el panel responde «¿qué hago ahora?» sin navegar. |
| Editar un equipo o una solicitud cambia de página | **Ficha lateral** sobre la lista (Esc para cerrar) | Se conserva el contexto, la búsqueda y la posición en la lista. |
| Ficha de solicitud con formularios largos | Barra de avance + caja **«Siguiente paso»** con un solo botón principal; equipo, visita e historial debajo | Una decisión a la vez; lo raro (cerrar sin concretar) queda abajo y en rojo. |
| Inventario: 3 acciones por fila + «Más acciones» + selects de estado y orden | Filtros en **chips con conteo** (En venta, Stock, Apartados, Detenidos, Ocultos, Vendidos), una acción al pasar el mouse, clic en la fila abre la ficha | Menos ruido visual; las acciones aparecen cuando se necesitan. |
| Sin acciones masivas | **Selección múltiple**: apartar, ocultar/mostrar en catálogo, ajustar precio | Útil al promover o pausar varios equipos. |
| Búsquedas con botón «Buscar», cada una en su sección | Búsqueda instantánea y **búsqueda global ⌘K / Ctrl+K o «/»** (clientes, folios, SKU, secciones) | Encontrar cualquier cosa desde cualquier pantalla. |
| Atajos | `1` `2` `3` cambian de sección, `Esc` cierra | Para quien usa el panel todo el día. |
| «Nuevo» repartido (alta de equipo, agendar cita, bloquear horario) | Un botón **Nuevo** con menú | Siempre en el mismo lugar. |
| Alta de equipo con todos los campos | Alta con lo indispensable (modelo, condición, precio, costo, fecha); el resto en la ficha | Registrar rápido en mostrador. |
| Configuración en acordeones con guardado al final | Subnavegación a la izquierda y barra «cambios sin guardar» que solo aparece si hay cambios | No se pierde un cambio ni hay que bajar a buscar el botón. |
| El botón flotante de WhatsApp del sitio aparece dentro del panel | Se quita del panel; WhatsApp aparece por cliente, donde sirve | Evita tapar acciones y confundir el canal. |
| Móvil: navegación horizontal | **Barra inferior** con Hoy, Operaciones, Inventario y Más; fichas a pantalla completa | Se usa con una mano en tienda. |

Las reglas de negocio no cambian: estados de inventario (Stock, Apartado, Vendido), semáforo de días (0–10, 11–17, 18+), aceptación conjunta de visita y revisión, cierre con motivo y la fórmula de oferta.

## Capturas

Panel actual: `propuesta-admin/actual_inicio.png`, `propuesta-admin/actual_inventario.png`.

Propuesta (escritorio): `desktop_hoy.png`, `desktop_operaciones_o2.png`, `desktop_operaciones_agenda.png`, `desktop_inventario_bulk.png`, `desktop_inventario_i1.png`, `desktop_hoy_palette.png`. Móvil: `mobile_hoy.png`, `mobile_operaciones_o6.png`.

Se puede abrir una ficha directo desde la URL, por ejemplo `/design/admin#operaciones/o2` o `/design/admin#inventario/i1`.

## Si se adopta

El panel actual genera HTML en `src/runtime/mvp-runtime.ts`. La propuesta está hecha en React con CSS Modules (`src/design/admin/`). Para adoptarla, conviene migrar sección por sección conectando estos componentes a `StackService` y a las funciones de `src/lib/` (que ya tienen pruebas), empezando por Hoy y Operaciones. Si no se adopta, basta con borrar `pages/design/`, `src/design/` y estos documentos.
