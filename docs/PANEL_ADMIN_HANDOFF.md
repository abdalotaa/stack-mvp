# Handoff: Panel de admin STACK · Propuesta de rediseño

Fuente: `Panel de admin STACK · Propuesta-project.zip`, conservado sin cambios en `docs/handoff-panel-admin/` (abrir con `python -m http.server` dentro de esa carpeta; `_runtime/` es solo el visor, no se porta). Reemplaza visualmente al dashboard descrito en `DASHBOARD_HANDOFF.md`; la lógica de datos del MVP (`src/runtime/mvp-runtime.ts`, `/api/admin`) se conserva.

Los valores de las maquetas son datos de muestra. Lo que sigue distingue **diseño** (lo que dicen las maquetas), **datos** (de dónde sale cada cifra) y **por decidir** (lo que el diseño no define).

---

## 1. Overview

Panel de operación diaria para el equipo de STACK (compra/venta de equipos seminuevos y Trade-In). Cambia el modelo del dashboard actual (barra lateral + tablas por tabla de base de datos) a uno **orientado a la tarea**: primero lo que hay que atender hoy, después el tablero de operaciones, luego el inventario.

| # | Artboard | Archivo | Tamaño | Propósito |
|---|----------|---------|--------|-----------|
| 01 | Hoy | `Main.dc.html` | 1440×1080 | Pendientes ordenados por urgencia, agenda, inventario detenido |
| 02 | Operaciones (tablero) | `Operaciones.dc.html` | 1440×1080 | Kanban de 5 etapas, cotizaciones + citas unificadas |
| 03 | Inventario | `Inventario.dc.html` | 1440×1080 | Cuadrícula de equipos con antigüedad y filtros |
| 04 | Ficha de operación | `Ficha.dc.html` | 1440×1000 | Detalle de una operación; ejemplo Trade-In S-1041 |
| 05 | Móvil · Hoy | `Movil.dc.html` | 390×844 | Versión de bolsillo de "Hoy" |

Idea rectora: **una operación = una cotización + su cita**, con un único "siguiente paso" visible en cada pantalla. Los textos de titular son frases ("TIENES 6 PENDIENTES.") y usan el estilo de campaña de la marca (display/headline mayúsculas con punto final, lead-in ligero encima).

---

## 2. Layout

### Marco común (artboards 01–03)
- **Cabecera negra** `min-height 76px`, padding horizontal `space-12` (48px), `gap space-8`, wrap permitido. Orden: logotipo (alto 40px, `assets/8ed1…svg`) → `nav` (flex 1) → buscador (44px alto, mín. 300px) → botón **+ NUEVO**.
- Ítem de nav: eyebrow (12px/700, `letter-spacing .14em`), padding `28px 0 24px`, subrayado de 2px. Activo: texto `#fff` + subrayado `brand-sky`; inactivo: `brand-gray`, subrayado transparente. Marcar `aria-current="page"`. Contador (p. ej. OPERACIONES **4**) en `brand-sky`.
- Contenido sobre `surface-soft`, padding lateral 48px, inferior 64px.

### 01 Hoy
1. **Banda negra** (`padding 48 48 40`): lead-in (`28/36 300`, `brand-gray`) con la fecha → titular `display` 56/58 con el número de pendientes en `brand-sky` → fila de 4 métricas separadas por filetes `brand-slate` (VISITAS HOY, POR CONFIRMAR, VENTAS · 7 DÍAS, EN STOCK + "· N detenidos"). Cada métrica `flex 1 1 200px`; etiqueta eyebrow; valor `headline` 36/40.
2. **Dos columnas** (`gap 32`, wrap): principal `flex 999 1 560px`, lateral `flex 1 1 340px`.
   - Principal: eyebrow **AHORA** → tarjeta de la tarea más urgente (borde 1px `line`, radio 8, padding 32) con punto de estado 10px, titular 32/38, línea de datos, y 3 acciones (primaria azul 48px, secundaria con contorno, terciaria texto con icono WhatsApp). Después eyebrow **DESPUÉS** + etiqueta derecha ("Ordenado por urgencia" / "N resueltas hoy") + lista de filas (padding `18 24`, estado 120px de ancho, nombre/detalle flexibles, botón de 44px alto y mín. 168px).
   - Lateral: **AGENDA DE HOY** (línea de tiempo: hora 22/28 800 en 72px, borde izquierdo 2px, divisor "AHORA hh:mm" azul con filete de 2px) y **INVENTARIO DETENIDO** (tarjeta con 3 filas: miniatura 52px, nombre, SKU · precio, días en rojo 20px/800).

### 02 Operaciones
- Encabezado: lead-in + titular `headline` "N OPERACIONES ACTIVAS." a la izquierda; a la derecha píldoras de tipo (Todas/Vende/Compra/Trade-In), divisor 1px y conmutador de vista (Tablero / Semana).
- Tablero: `grid repeat(5, minmax(240px, 1fr))`, `gap 16`, scroll horizontal (`overflow-x: auto`) bajo 1440. Columnas: POR CONFIRMAR → CONFIRMADA → EN REVISIÓN → OFERTA FINAL → CERRADA. Cabecera de columna con filete inferior 2px y contador 20/800.
- Tarjeta: padding 18, `gap 10`; fila tipo+folio; cliente 17/22 700 + equipo 13/20; pie con cuándo (13/600) y monto (16/800); botón de avance 44px ("Confirmar visita →", etc.), ausente en CERRADA.

### 03 Inventario
- Encabezado "N EQUIPOS · $total." + píldoras de filtro con conteo.
- `grid repeat(auto-fill, minmax(250px, 1fr))`, `gap 16`. Tarjeta: foto 190px alto sobre `surface-soft` (imagen `max 78% × 160px`, `contain`), píldora de grado arriba-izquierda, bandera arriba-derecha; cuerpo padding 18 con SKU eyebrow, modelo 20/26 700, especificación 13/20, precio 24/800 + días, **barra de antigüedad** de 4px, botones Vender (azul) y Editar (contorno), 44px alto.

### 04 Ficha de operación
- Cabecera negra con regreso (`← OPERACIONES / S-1041 · TRADE-IN`) y botón WhatsApp. Banda negra con lead-in "Trade-In de", nombre en `display` y **stepper de 5 pasos** (SOLICITUD · VISITA · REVISIÓN · OFERTA FINAL · CIERRE): `grid 5 cols`, filete superior 3px; hecho = `brand-sky` con ✓, actual = blanco, pendiente = `brand-slate`.
- Principal: tarjeta **SIGUIENTE PASO** (borde 2px `accent`, padding 32) con titular, formulario/estado y acciones; debajo dos tarjetas de equipo (cliente vs. STACK) en `grid 2 cols`, foto 200px.
- Lateral (`flex 1 1 340px`): VISITA, CLIENTE, HISTORIAL (lista cronológica descendente) y enlace destructivo "Cerrar sin concretar" en rojo.

### 05 Móvil
390×844, margen lateral 20px. Cabecera negra con logotipo de 32px (variante `659e…svg`), botón de búsqueda 44×44, fecha y titular 34/38. Una tarjeta de tarea, "PRÓXIMAS VISITAS" (lista), y **barra inferior fija de 84px** (HOY · OPERACIONES · INVENTARIO · NUEVO) con safe-area (`padding-bottom 24px`).

---

## 3. Tokens

El sistema ya está en `docs/handoff-panel-admin/ds/stack/tokens.json` (mismo que el sitio público: Montserrat, tema claro/negro). Las maquetas usan hex literales; en código usar los tokens.

| Token | Valor | Uso en el panel |
|-------|-------|-----------------|
| `accent` / `brand-blue` | `#0049ff` | Acción primaria, enlaces, filtro activo, borde "Siguiente paso", etiqueta EN REVISIÓN / OFERTA FINAL |
| `brand-sky` | `#59a5dc` | Subrayado de nav activo, contadores, botón **+ NUEVO**, número del titular, pasos cumplidos (sobre negro) |
| `brand-black` | `#000` | Cabecera, banda de titular, botón "Tablero" activo, borde de columna |
| `surface` | `#fff` | Tarjetas |
| `surface-soft` | `#f5f5f7` | Fondo de página, fondo de fotos, botón "Hecho" |
| `#14171a` (`surface-soft` oscuro) | | Fondo del buscador sobre negro, borde de cabecera |
| `ink` / `text-muted` | `#000` / `#515b62` | Texto principal / secundario |
| `brand-gray` | `#919ca1` | Texto secundario sobre negro; nav inactivo; horas pasadas |
| `line` / `line-strong` | `#c5cdcf` / `#515b62` | Bordes de tarjeta y divisores / bordes de botones y campos |
| `space-1…16` | 4,8,12,16,24,32,48,64 | Ver §2; valores intermedios `10/14/18/20/22/28` aparecen en las maquetas, ver "Por decidir" |
| `radius-sm/md/pill` | 4 / 8 / 999 | Campos y buscador / tarjetas y botones / píldoras de filtro y badges |
| `text-display` 56/58 800 | | Titular de Hoy y de Ficha |
| `text-headline` 36/40 800 | | Titular de Operaciones/Inventario, cifras de métricas |
| `text-lead-in` 28/36 300 | | Frase sobre el titular |
| `text-title` 24/32 700 | | Nombre de equipo en Ficha |
| `text-body` / `text-caption` / `text-eyebrow` | 16/26 · 13/20 500 · 12/16 700 `.14em` | Cuerpo, metadatos, etiquetas |

### Colores fuera del sistema (hay que dar de alta)
Las maquetas usan tres colores semánticos que **no existen en `tokens.json`**:

| Propuesta de token | Valor | Dónde | Nota |
|--------------------|-------|-------|------|
| `status-danger` | `#c0262d` | Visita vencida, borde de tarjeta tardía, días ≥ 18, "Cerrar sin concretar" | Verificar contraste ≥ 4.5:1 sobre `#fff` y `#f5f5f7` |
| `status-warning` | `#a15c00` | POR CONFIRMAR, conteo de columna, antigüedad 11–17 d | Idem |
| `status-success` | `#137a3f` | Antigüedad < 11 d | Idem |
| `accent-hover` | `#0036bd` | `a:hover` | |

El tema negro (`dark`) del sistema no se usa como conmutador: el panel es "claro con cabecera/banda negras". No implementar selector de tema.

---

## 4. Componentes

| Componente | Variantes | Props / datos | Notas |
|------------|-----------|---------------|-------|
| `PanelHeader` | página / ficha | `active`, `opsCount`, `breadcrumb` | La ficha reemplaza nav por "← OPERACIONES / folio · tipo" |
| `NavItem` | activo, inactivo, con contador | `href`, `badge` | |
| `SearchField` | — | `placeholder="Cliente, folio o SKU"` | Atajo ⌘K (en Windows mostrar **Ctrl K**) |
| `Button` | primary (azul, 48/52px), secondary (contorno `line-strong`), ghost-link (azul, con icono), danger-link (rojo), header-cta (sky, mayúsculas) | `loading`, `disabled` | Radio 8 |
| `FilterPill` | off / on (`aria-pressed`) | `label`, `count?` | 40px alto, radio pill; on = fondo `accent`, texto blanco |
| `ViewToggle` | Tablero / Semana | | Activo negro, inactivo con contorno |
| `Metric` | | `label`, `value`, `suffix?` | Sobre negro |
| `TaskCard` ("AHORA") | vencida / confirmación / revisión … | `status`, `title`, `meta[]`, `actions[]` | Una sola; la más urgente |
| `TaskRow` | pendiente / resuelta | `status`, `client`, `detail`, `actionLabel` | Resuelta: opacidad .55, nombre tachado, botón "Hecho · deshacer" |
| `AgendaItem` | pasada / próxima / sin confirmar | `time`, `client`, `subtitle` | Borde izq. sólido gris (pasada), negro (próxima), punteado (sin confirmar) |
| `NowMarker` | — | hora actual | Filete azul 2px; se inserta entre pasadas y próximas |
| `StaleItemRow` | — | `thumb`, `name`, `sku`, `price`, `days` | Enlaza a Inventario |
| `OpCard` | normal / tardía | `kind`, `folio`, `client`, `device`, `when`, `amount`, `stage`, `late` | Tipo coloreado: VENDE azul, COMPRA negro, TRADE-IN gris |
| `BoardColumn` | con tarjetas / vacía | `title`, `count`, `tone` | Vacía: recuadro punteado "Sin operaciones aquí." |
| `InventoryCard` | con/sin bandera | `sku`, `model`, `grade`, `spec`, `price`, `days`, `flag` | Ver §5 |
| `AgeBar` | verde / ámbar / rojo | `days` | Ancho = `min(100, días/31·100)%` — ver "Por decidir" |
| `Badge` | grado, bandera | | Grado: fondo negro, texto blanco, "GRADO B". Bandera: fondo blanco, borde `line-strong` |
| `Stepper` | hecho / actual / pendiente | `steps[5]`, `current` | |
| `NextStepPanel` | editando / guardado | `headline`, contenido por etapa | Ver §5 |
| `MoneyInput` | — | `value` | 52px alto, 24/800, borde `line-strong`, radio 4 |
| `SidePanelCard` | Visita / Cliente / Historial | | |
| `BottomTabBar` | — | 4 tabs | Móvil |

---

## 5. Estados e interacciones

### Hoy (01)
| Elemento | Estado | Comportamiento |
|----------|--------|----------------|
| Titular "TIENES N PENDIENTES." | N cambia | `N = pendientes sin resolver`; al marcar una fila "Hecho" disminuye en 1 y la etiqueta DESPUÉS cambia a "N resueltas hoy" (si N=0 → "Ordenado por urgencia") |
| `TaskRow` botón | por defecto | Etiqueta = acción de la etapa (Confirmar visita / Capturar oferta / Cerrar operación) |
| `TaskRow` botón | resuelta | Fila 55% opacidad, nombre tachado, botón gris "Hecho · deshacer"; clic revierte |
| `TaskCard` Registrar asistencia | clic | Navega a la Ficha de la operación |
| `TaskCard` Reprogramar | clic | **Sin diseño** (ver §9) |
| `TaskCard` WhatsApp | clic | Abre `wa.me` con el teléfono del cliente |
| Agenda | — | "AHORA hh:mm" se posiciona según la hora de la tienda (America/Mexico_City); pasadas en gris |
| Inventario detenido | fila | Enlaza a Inventario; muestra los 3 con más días (≥ 18) |

### Operaciones (02)
| Elemento | Estado | Comportamiento |
|----------|--------|----------------|
| `FilterPill` tipo | clic | Filtra tarjetas en las 5 columnas; los contadores de columna se recalculan; el titular **no** cambia |
| `OpCard` botón "<acción> →" | clic | Mueve la tarjeta a la siguiente etapa. Acciones por columna: Confirmar visita → Iniciar revisión → Capturar oferta → Cerrar operación; en CERRADA no hay botón |
| `OpCard` tardía | — | Borde y fecha en `status-danger`; al avanzar pierde la marca de tardía |
| Último avance | → CERRADA | El texto "cuándo" pasa a "Concretada" |
| Titular | — | Cuenta operaciones con etapa < CERRADA |
| `OpCard` nombre | clic | Abre la Ficha |
| Conmutador Semana | clic | **Sin diseño** |

### Inventario (03)
| Elemento | Estado | Comportamiento |
|----------|--------|----------------|
| Filtros | Todos · Detenidos (≥ 18 d) · Apartados · Sin fotos · Grado A | Un solo filtro activo; cada píldora muestra su conteo; titular recalcula "N EQUIPOS · suma de precios" |
| Bandera | `N/5 FOTOS` · `OCULTO` · `APARTADO` | "Sin fotos" = `OCULTO` o `N/5 FOTOS` |
| Color de antigüedad | ≥ 18 d rojo · 11–17 d ámbar · < 11 d verde | Aplica a texto "N días" y a la barra |
| Vender / Editar | clic | **Sin diseño** del destino; "Vender" = venta rápida (commit `Transiciones de pasos, inventario con antigüedad, venta rápida y fotos`) |

### Ficha (04)
| Elemento | Estado | Comportamiento |
|----------|--------|----------------|
| Stepper | etapa REVISIÓN | pasos 1–2 ✓ (sky), 3 actual (blanco) |
| `NextStepPanel` | **editando** | Titular "Revisa el equipo y captura la oferta final."; campo de oferta; texto "Estimado: $X \| El cliente paga: $Y"; botones "Guardar oferta final →" y "Pedir valoración" |
| `NextStepPanel` | **guardada** | Titular "Esperando que el cliente acepte."; texto "Oferta de $X guardada…"; botones "Cerrar operación →" y "Cambiar oferta"; el stepper avanza a OFERTA FINAL |
| Cálculo | — | `El cliente paga = max(0, precio del equipo STACK − oferta)` |
| Cerrar sin concretar | clic | **Pide confirmación** (acción destructiva); registra motivo opcional — no diseñado |

### Foco y teclado
Todos los controles ≥ 44px alto (las píldoras de filtro son de 40px: subirlas a 44px de área táctil). El anillo de foco del sistema (2px, 3px de separación, token `focus`) **no aparece en las maquetas**; aplicarlo a enlaces, botones, input y píldoras. Fondo negro → usar `brand-sky`.

---

## 6. Responsive

Solo hay diseño para 1440 y 390. Comportamiento inferido de las reglas flex/grid de las maquetas:

| Ancho | Qué cambia |
|-------|------------|
| ≥ 1440 | Como las maquetas |
| ~1024–1439 | Columna lateral baja bajo la principal cuando no cabe (`flex-wrap`); el tablero conserva 5 columnas con scroll horizontal; inventario `auto-fill` |
| < 768 | **Layout móvil de Hoy (artboard 05)**: barra inferior, una tarjeta de tarea, "Próximas visitas". Cabecera superior sin nav ni buscador (se reemplazan por icono de búsqueda y tab bar) |
| < 768 en Operaciones, Inventario, Ficha | **No diseñado.** Propuesta: tablero → lista con selector de etapa (chips) o una columna a la vez; inventario 1–2 columnas; Ficha en una columna con stepper compacto |

El motivo del móvil: el equipo atiende en tienda/visitas con una mano; por eso la tarea vencida y la próxima visita ocupan lo primero y la navegación va abajo, en zona de pulgar.

---

## 7. Casos límite

- **Cero pendientes:** titular "TIENES 0 PENDIENTES." no está diseñado; propuesta "TODO AL DÍA." y ocultar la tarjeta AHORA (mostrar la siguiente visita).
- **Sin tarea vencida:** la tarjeta AHORA muestra la siguiente por urgencia (orden: vencidas → por confirmar hoy → en revisión → oferta final → por confirmar mañana).
- **Columna vacía:** recuadro punteado `line` con "Sin operaciones aquí."
- **Sin resultados de filtro (Inventario):** no diseñado; reutilizar el mensaje de "sin resultados" del dashboard actual.
- **Texto largo:** `min-width: 0` en contenedores flex; nombre de cliente y modelo a máximo 2 líneas con elipsis; folio y SKU nunca truncan. Montserrat es ancha: probar nombres de 30+ caracteres y modelos tipo "MacBook Pro 14″ M1 Pro 1 TB".
- **Monto "Asesor":** cuando una operación aún no tiene valoración (S-1033) el monto es la palabra "Asesor"; mantener, no mostrar $0.
- **Sin foto:** en Inventario `OCULTO`/`N/5 FOTOS`; en Ficha la foto del cliente es un recuadro con la etiqueta "FOTO DEL CLIENTE". No hay estado de imagen rota: usar el mismo recuadro.
- **Importes:** formato `$12,490` (sin decimales, separador de miles coma, es-MX).
- **Fechas relativas:** "Hoy / Mañana / Ayer / día de la semana (Vie)" + hora 24 h. La fecha del lead-in ("Martes 17 de noviembre.") debe salir de la fecha real en zona CDMX, no estar fija.
- **Carga:** no diseñada. Propuesta: esqueletos con las mismas medidas que las tarjetas (evita saltos); métricas con guion "—".
- **Error de red al mover una operación:** no diseñado. Propuesta: revertir la tarjeta a su columna y mostrar mensaje inline; **no** actualizar de forma optimista sin rollback.
- **Concurrencia:** dos usuarios moviendo la misma operación; el servidor debe rechazar un salto de etapa que ya no corresponde.

---

## 8. Movimiento

Las maquetas no definen animaciones. Recomendación mínima, respetando `prefers-reduced-motion`:

| Elemento | Disparo | Animación | Duración | Easing |
|----------|---------|-----------|----------|--------|
| Botones / píldoras | hover, pressed | cambio de color/fondo; `scale(.98)` al presionar | 120 ms | `ease-out` |
| `OpCard` | avanzar de etapa | sale de la columna (fade + 8px) y entra en la siguiente | 200 ms | `cubic-bezier(.2,0,0,1)` |
| `TaskRow` | marcar Hecho | opacidad a .55 y tachado | 150 ms | `ease-out` |
| Stepper | avanzar | el filete se rellena de izquierda a derecha | 250 ms | `ease-out` |
| `NextStepPanel` | editando ↔ guardado | cross-fade del contenido | 150 ms | `ease-out` |
| Barra de antigüedad | montaje | ancho 0 → valor | 300 ms | `ease-out` (opcional) |

Sin animación en teclas de foco ni en el "AHORA" de la agenda.

---

## 9. Accesibilidad

- **Estructura:** un `h1` por pantalla (el titular); `h2` para la tarea AHORA; `nav aria-label="Panel"`; `aria-current="page"` en el ítem activo (ya en las maquetas); `ol` para agenda, historial y stepper; `ul` para la lista de tareas.
- **Orden de foco (Hoy):** logotipo → nav → buscador → + NUEVO → tarjeta AHORA (acciones) → filas de DESPUÉS → agenda → inventario detenido.
- **Filtros:** `aria-pressed` (ya en las maquetas); anunciar el cambio de conteo con una región `aria-live="polite"` ("12 equipos mostrados").
- **Tablero:** cada columna es una `section` con `aria-label="Por confirmar, 3 operaciones"`. Al mover una tarjeta, anunciar "S-1048 pasó a Confirmada" (`role="status"`) y devolver el foco a la tarjeta en su nueva columna. Todo movimiento debe poder hacerse con teclado (el botón "→" ya lo permite; **no** introducir arrastrar y soltar como única vía).
- **Barra de antigüedad:** decorativa (`aria-hidden`); el valor "N días" ya es texto.
- **Color no es el único canal:** rojo/ámbar/verde siempre junto a texto ("VISITA VENCIDA", "31 d"). Mantenerlo.
- **Imágenes:** `alt` = modelo en inventario; `alt=""` en miniaturas que acompañan texto equivalente (como las maquetas).
- **Botones solo icono:** búsqueda móvil ya tiene `aria-label`. Añadir etiqueta a los iconos de WhatsApp si quedan sin texto.
- **Resuelta/deshacer:** el botón cambia de nombre accesible ("Hecho · deshacer"); además anunciar cambio de conteo del titular.
- **Contraste:** `brand-gray` sobre negro 7.5:1 OK; `brand-gray` **no** sobre blanco (2.8:1) — en las maquetas las horas pasadas de la agenda (`#919ca1` sobre `#f5f5f7`) lo incumplen: usar `text-muted`.
- **Tamaños mínimos:** etiquetas de 10–11px (tab bar móvil, bandera de inventario) están por debajo del `eyebrow` del sistema (12px); subir a 12px.

---

## 10. Datos y mapeo al MVP

El panel actual carga todo con `GET /api/admin` (`inventario`, `precios_referencia`, `cotizaciones_leads`, `citas`, `eventos_analitica`, `config`). El rediseño **no necesita endpoints nuevos para leer**, pero sí una capa que unifique cotización + cita en "operación".

| Dato del diseño | Origen probable | Pendiente |
|-----------------|-----------------|-----------|
| Folio (S-1041) | `cotizaciones_leads` | Verificar que exista un folio legible; si no, generarlo |
| Tipo VENDE / COMPRA / TRADE-IN | tipo de solicitud / `appointment-purpose` | Confirmar mapeo con `src/lib/appointment-purpose.ts` |
| Etapa (5) | combinar estado de cotización + estado de cita | **Definir tabla de equivalencias** estado → columna; el MVP no tiene estas 5 etapas hoy |
| Visita vencida | cita pasada sin asistencia registrada | Regla: `fecha < ahora` y estado ≠ asistió/cancelada |
| "Asistió a las 10:04" | marca de tiempo al registrar asistencia | Puede no existir |
| Historial | `eventos_analitica` + cambios de estado | No hay bitácora de cambios por operación; hace falta |
| Pendientes (N) | filas "por confirmar" + vencidas + etapas que esperan acción del equipo | Definir exactamente qué cuenta |
| Ventas 7 días | `inventario` vendido en 7 días (ya existe en el dashboard) | Reutilizar cálculo |
| En stock · detenidos | `inventario` en Stock; detenido ≥ 18 días | El umbral 18 d debe ser **configuración** (`config`), no constante |
| Días en inventario | fecha de alta/ingreso | Confirmar campo (el commit de "antigüedad" ya lo introdujo) |
| Fotos N/5, OCULTO | `inventory-visibility.ts` + galería | `OCULTO` = no publicado |
| Teléfono WhatsApp | cliente de la cotización | Normalizar a formato internacional |

Reglas del negocio que el diseño **no** debe cambiar (de `DASHBOARD_HANDOFF.md`): estados de inventario siguen siendo **Stock / Apartado / Vendido**; "Oculto" y "N/5 FOTOS" son **banderas de visibilidad**, no estados nuevos. Costos, IMEI, serie y compradores solo con acceso administrativo; no mostrarlos en tarjetas.

---

## 11. Discrepancias en las maquetas (no copiar tal cual)

1. **Contador de nav "OPERACIONES 4"** es fijo y no coincide con el titular de Operaciones (9 activas con los datos de muestra). Definir una sola regla y derivar ambos del mismo cálculo.
2. **"TIENES 6 PENDIENTES"** se calcula como `6 − resueltas` con 6 literal. Debe salir de datos.
3. **Etiqueta "Memoria:"** en Inventario antecede a valores como "128 GB | Batería: 84 %" y "i5 · 512 GB | RAM: 16 GB". Es incorrecta; mostrar etiquetas por atributo (Memoria, Batería, RAM) o solo los valores.
4. **"EN STOCK 10"** (Hoy) vs. 8 tarjetas en Inventario: ambos son muestra; la cifra de Hoy y la de Inventario deben coincidir.
5. **Estimado fijo en Ficha** ("$5,200") y precio de STACK `$16,490` están literales en la lógica de "El cliente paga".
6. **Atajo ⌘K** solo es válido en macOS.
7. Colores de estado hex literales (§3).
8. `Ficha` solo muestra el flujo **Trade-In**. Para Vende y Compra el stepper de 5 pasos y el panel de "Siguiente paso" no se definieron (Compra no tiene "oferta del cliente").

---

## 12. Por decidir (el diseño no lo cubre)

- Destino y diseño de: **+ NUEVO** (¿menú de crear cotización / cita / equipo?), **Reprogramar**, **Pedir valoración**, **Cerrar sin concretar** (motivo), **Vender** (venta rápida), **Editar**, vista **Semana**, nav **PRECIOS** y **AJUSTES**.
- Dónde viven las secciones que el dashboard actual ya tiene y esta propuesta no muestra: precios de referencia, configuración, eventos/analítica, importación CeX, alta de inventario, edición con fotos. Hasta decidir, **no eliminarlas**: mantener accesibles desde PRECIOS / AJUSTES / + NUEVO.
- Móvil de Operaciones, Inventario y Ficha.
- Escala de espaciado: se usan `10, 14, 18, 20, 22, 28` fuera de `space-*`. Redondear a tokens (`12/16/16/24/24/32`) o ampliar la escala.
- Umbrales de antigüedad (11 y 18 días) y de la barra (31 días como 100 %): ¿configurables?
- Autenticación y roles: sin diseño de login, sesión expirada ni permisos por rol (el MVP usa Supabase Auth con lista de UUID).

---

## 13. Plan de implementación sugerido

1. Añadir tokens semánticos faltantes (§3) a `src/styles` y respetar variables existentes del sistema público.
2. Capa de datos `operaciones` (cotización + cita → operación con etapa) con pruebas en `tests/`; definir tabla estado → etapa.
3. Marco común (`PanelHeader`, nav, buscador, botones, píldoras) en `src/components`, reemplazando la barra lateral de `dashboard.css`.
4. Pantallas en orden de valor: **Hoy → Operaciones → Ficha → Inventario → Móvil**.
5. Reubicar las secciones existentes no cubiertas (§12) para no perder funcionalidad.
6. Verificar en navegador a 1440, ~1024 y 390 con datos reales de pruebas; no modificar Supabase remoto.

**Archivos de referencia:** `docs/handoff-panel-admin/{Main,Operaciones,Inventario,Ficha,Movil}.dc.html`, `canvas.json` (posición de artboards), `ds/stack/tokens.json`, `assets/` (imágenes de equipos y logotipos).
