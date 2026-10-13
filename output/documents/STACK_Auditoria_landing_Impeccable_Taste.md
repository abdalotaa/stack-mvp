# Auditoría de la landing STACK

Fecha: 9 de octubre de 2026. Rama: `codex/landing-experimentos`.

Revisión de la landing premium en `/demo`, usando Impeccable para calidad técnica y Taste para composición, jerarquía y claridad. Se inspeccionaron el código, el detector y el navegador en ventanas de 1440 × 900 y 375 × 812. No se modificó la aplicación como parte de esta auditoría.

## Veredicto

La identidad es coherente: fotografías de tecnología, tipografía Manrope y DM Sans, azul como acento y escenas que explican cotización, revisión e intercambio. La base es buena, pero necesita mejorar controles móviles, recursos y repetición de contenido antes de cerrar el diseño.

El detector encontró únicamente el degradado del footer. Se considera una excepción autorizada por el usuario, no un defecto que deba eliminarse. Lo mismo aplica al cierre oscuro y al tamaño de la firma STACK. El wordmark es decorativo, está fuera del árbol accesible y tiene alternativa de color sólido para alto contraste.

## Puntuación de diagnóstico

| Dimensión | Nota | Evidencia principal |
|---|---:|---|
| Accesibilidad | 3/4 | Etiquetas, jerarquía y contraste medido correctos; reproducción con teclado pendiente |
| Rendimiento | 2/4 | Fotografías pesadas, fuentes externas y carga del módulo completo |
| Adaptación móvil | 3/4 | Sin desbordamiento horizontal en los tamaños probados; controles pequeños |
| Sistema visual y colores | 2/4 | Tokens base presentes, pero colores repetidos directamente en CSS |
| Integridad de implementación | 4/4 | Lenguaje visual reconocible y movimiento ligado al producto; detector sin otros hallazgos |
| Total | **14/20** | **Buena base con puntos concretos por resolver** |

Esta puntuación es un diagnóstico de Impeccable, no una nota de Lighthouse ni una certificación WCAG. Hallazgos: 0 P0, 0 P1, 8 P2 y 1 P3. No se comprobó un bloqueo de la tarea principal dentro del alcance revisado.

## Hallazgos priorizados

### P2 Controles pequeños para tocar

Ubicación: `src/styles/premium.css:7`, `src/styles/premium.css:26`, `src/styles/motion.css:178`, `src/styles/footer.css:11`, `src/styles/footer.css:21` y controles del catálogo y FAQ en `src/styles/styles.css`.

Se midieron Buscar y Menú en 38 × 38 px, Cotizar en 110 × 38 px, enlaces Ver equipo en aproximadamente 74 × 21 px, preguntas frecuentes de 21 px de alto y reproducción de 36 px de alto. La navegación del footer también tiene enlaces de unos 21 px de alto.

Impacto: el área real que recibe el toque es pequeña, incluso cuando hay espacio alrededor. Ampliar el área activa a 44 × 44 px como objetivo cómodo para móvil, manteniendo la escala visual. No se declara que todos estos casos incumplan WCAG: el mínimo AA y sus excepciones de espaciado deben evaluarse individualmente.

Acción sugerida: `$impeccable adapt`.

### P2 Texto secundario demasiado pequeño

Ubicación: `src/styles/premium.css:48`, `src/styles/premium.css:56`, `src/styles/premium.css:67`, `src/styles/motion.css:194` y `src/styles/footer.css:33`.

Hay condición de producto a 9 px, notas a 10 px, controles de reproducción a 11 px y etiquetas de inspección o venta a 10 px en móvil. El contraste no sustituye un tamaño cómodo.

Impacto: los datos que ayudan a decidir se leen con esfuerzo. Subir condición, especificaciones y controles hacia 12–14 px, reservando tamaños menores para información realmente auxiliar.

Acción sugerida: `$impeccable typeset`.

### P2 Imágenes sobredimensionadas y sin variantes

Ubicación: imágenes del catálogo en `src/runtime/mvp-runtime.ts:661`, familias en `src/runtime/mvp-runtime.ts:294` y fotos de Trade-In.

`dell-laptop.png` pesa 3,694,905 bytes; `iphone-hero.png`, 922,915; la foto del equipo actual de Trade-In, 881,448; la siguiente, 488,460. La primera foto de Trade-In tiene 2560 × 2560 píxeles y se mostró a unos 247 px de ancho en escritorio. La imagen Dell también se usa como miniatura de familia de 76 px. Los elementos inspeccionados usan imágenes directas sin `srcset`; las familias no tienen carga diferida. El catálogo y Trade-In sí usan `loading="lazy"`.

Impacto: consumo innecesario de datos y posible retraso de carga en redes móviles. Generar WebP/AVIF y variantes del tamaño necesario; usar optimización de imágenes y reservar las dimensiones. Medir después en una compilación de producción.

Acción sugerida: `$impeccable optimize`.

### P2 Fuentes cargadas desde un import externo

Ubicación: `src/styles/styles.css:1`.

Manrope y DM Sans se solicitan mediante `@import` a Google Fonts. El CSS declara `display=swap`, pero sigue dependiendo de una solicitud externa para mostrar las fuentes elegidas.

Impacto: solicitudes adicionales y cambio de tipografía durante la carga. Usar `next/font` o archivos locales y cargar solo los pesos necesarios.

Acción sugerida: `$impeccable optimize`.

### P2 Demasiadas etiquetas sobre los títulos

Ubicación: secciones montadas por `src/runtime/mvp-runtime.ts:295`, `src/runtime/mvp-runtime.ts:700` y demás bloques de la landing.

Se encontraron siete etiquetas superiores visibles: dos SELECCIÓN STACK, LO QUE VES LO QUE RECIBES, ANTES DE ELEGIR, ASÍ DE SIMPLE, STACK TRADE IN y VENDE TU EQUIPO. El selector de etiquetas devuelve ocho nodos, pero el del hero está oculto y no se cuenta como visible.

Impacto: varias secciones comienzan igual y compiten con sus propios títulos. Taste recomienda como máximo una por cada tres secciones; aquí conviene eliminar las redundantes y conservar únicamente las que aclaran una categoría, como Trade-In. Es una valoración de diseño, no una infracción técnica.

Acción sugerida: `$impeccable distill`.

### P2 Etiquetas distintas para una misma acción

Ubicación: `src/components/StorefrontShell.tsx:21`, `src/components/StorefrontShell.tsx:32` y hero actualizado en `src/runtime/mvp-runtime.ts:669`.

Cotizar mi equipo y Vender mi equipo llevan al mismo inicio de cotización. Comprar, Comprar tecnología y Conocer los equipos apuntan al catálogo. La distinción Cotizar mi Trade In sí tiene sentido porque cambia el contexto del flujo.

Impacto: el visitante debe interpretar si cada botón inicia un proceso distinto. Elegir una etiqueta consistente por intención, conservando las diferencias que sí cambian el flujo.

Acción sugerida: `$impeccable clarify`.

### P2 La reproducción explícita se desactiva con teclado

Ubicación: `src/runtime/mvp-runtime.ts:27`, `src/runtime/mvp-runtime.ts:59` y `src/runtime/mvp-runtime.ts:102`.

El manejador de teclado establece `data-input="keyboard"`. La función `enabled()` devuelve falso en ese estado, y `playScene()` la utiliza también cuando el usuario activa un botón de reproducción. Se activó Ver recorrido con Enter y se comprobó el estado keyboard con movimiento reducido desactivado; la condición del código retorna antes de animar.

Impacto: el botón promete una reproducción que no ejecuta para quien usa teclado. Mantener quietas las entradas automáticas durante navegación por teclado, pero permitir la reproducción solicitada expresamente, respetando siempre movimiento reducido.

Acción sugerida: `$impeccable harden`.

### P2 No hay limpieza del runtime al desmontar

Ubicación: `src/components/Storefront.tsx:11` y `src/runtime/mvp-runtime.ts:10`.

El efecto evita el doble registro de Strict Mode mediante una referencia, pero no retorna una limpieza. El runtime añade escuchas globales y un IntersectionObserver sin exponer una función de eliminación.

Impacto: al desmontar y volver a montar la pantalla podrían conservarse escuchas u observadores anteriores. La duplicación tras navegación no se reprodujo en esta revisión; el hallazgo es la ausencia comprobada de limpieza. Retornar un dispose que quite escuchas, desconecte observadores y cancele animaciones.

Acción sugerida: `$impeccable harden`.

### P3 Colores repetidos fuera de los tokens

Ubicación: `src/styles/footer.css:2`, `src/styles/footer.css:11`, `src/styles/footer.css:26` y diagramas en `src/styles/motion.css:174`.

Existen tokens para acento, tinta, superficie y líneas, pero footer y gráficos repiten colores concretos. El sistema puede conservar un footer oscuro sin añadir un selector de tema.

Impacto: cambios futuros de paleta exigirán editar varios lugares. Crear tokens semánticos para el footer, el degradado y las líneas de las escenas.

Acción sugerida: `$impeccable document`.

## Lo que funciona y debe conservarse

- Comprar y vender son acciones visibles dentro del primer viewport en ambos tamaños probados.
- No se observó desbordamiento horizontal: 1425 px de contenido en ventana de 1440 y 360 px en ventana de 375, con el ancho reservado por la barra de desplazamiento.
- Las fotografías cargaron y tienen descripciones. El catálogo dispone de alternativa cuando falta una foto.
- Los textos y botones muestreados sobre fondos sólidos no dieron resultados por debajo del umbral de contraste calculado. Esto no cubre todos los estados, transparencias o imágenes de fondo.
- El menú móvil abre y actualiza `aria-expanded`; los controles revisados tienen nombres accesibles. El botón de reproducción mostró foco visible al usar Enter.
- Las escenas son finitas, se activan por visibilidad y cancelan animaciones al ocultar la pestaña. Los textos no dependen de la animación para entenderse.
- El código contempla movimiento reducido y oculta la reproducción en ese modo. No se hizo emulación de esa preferencia en esta pasada.
- La landing usa fotografías, catálogo, guía de condición, agenda explicada, intercambio y preguntas frecuentes; no repite una sola composición para toda la página.
- El cierre oscuro y el degradado solicitado se integran en la paleta. No conviene retirarlos por el aviso genérico del detector.

## Orden recomendado

1. `$impeccable adapt`: ampliar controles móviles.
2. `$impeccable harden`: reproducción explícita por teclado y limpieza del runtime.
3. `$impeccable optimize`: imágenes y fuentes.
4. `$impeccable typeset`: legibilidad de información secundaria.
5. `$impeccable distill` y `$impeccable clarify`: etiquetas y acciones consistentes.
6. `$impeccable document`: unificar tokens del cierre y las escenas.
7. `$impeccable polish`: comprobar la integración después de los cambios.

Se pueden aplicar estas acciones juntas o por separado y repetir la auditoría al finalizar.

## Límites de esta revisión

Se revisó la landing de demostración y su implementación, no el dashboard, el esquema Supabase ni todos los pasos de cotización. El servidor estaba en desarrollo: no se midieron LCP, INP o CLS de producción, no se ejecutó Lighthouse y no se certifica WCAG. Se usó una ventana móvil emulada, no un teléfono físico ni gestos táctiles sintetizados. Quedan pendientes pruebas con lector de pantalla, ampliación de texto, preferencia de movimiento reducido y navegación repetida entre rutas.
