# Probar STACK con Supabase desde tu computadora

El código está en `codex/supabase-integration`. `.env.local` está configurado
con `STACK_DATA_MODE=supabase`, URL del proyecto, clave pública, UUID autorizado
y un secreto aleatorio de reservas. La clave privada se dejó vacía intencionalmente.
No se ha conectado ni modificado la base remota desde esta sesión.

## Pasos para activar

1. Abre `.env.local` y pega la clave privilegiada rotada después de
   `SUPABASE_SERVICE_ROLE_KEY=`. El archivo está excluido de Git y tiene permisos 600.
2. En Supabase > SQL Editor, copia y ejecuta TODO
   `supabase/STACK_ACTIVAR_SUPABASE.sql`. Es el script completo; NO hace falta
   ejecutar también las dos migraciones anteriores. Comprueba que finalice sin errores.
3. Ejecuta `npm run dev` y abre `http://127.0.0.1:4173`.
   Si ya había un servidor abierto, detenlo y vuelve a iniciarlo para cargar `.env.local`.
4. En `http://127.0.0.1:4173/#admin`, inicia sesión con el correo y contraseña
   del usuario Supabase Auth cuyo UUID es `f854fac4-45f5-4109-aeb2-7c689716936a`.
   El UUID autoriza a un usuario existente; el script NO crea su contraseña.
5. Importa tu CSV de precios y stock vigente desde el panel. No se copian
   automáticamente los productos de muestra ni datos de localStorage a Supabase.
6. En Configuración, completa el aviso de privacidad y su versión, y activa la
   aprobación del texto. Hasta hacerlo, los contactos y citas permanecen bloqueados.
   Esto conserva el requisito del SRS; el script no inventa un aviso legal aprobado.

Usa exactamente el origen indicado, `http://127.0.0.1:4173`, para evitar un
rechazo de origen al guardar. Para volver a la simulación, cambia
`STACK_DATA_MODE=local` y reinicia Next.js. Los datos locales anteriores se conservan.
No se modificó la configuración del entorno de Vercel.

El acceso al inventario de muestra está en la barra encima del bloque principal:
**Ver inventario de muestra** abre `/demo`, con productos y operaciones en
localStorage. Allí está **Abrir panel de prueba** y **Volver al catálogo real**.
Las fichas de muestra permanecen dentro de `/demo`; la vista real y su panel
siguen conectados a Supabase.

## Qué contiene el SQL completo

- Las cinco tablas de la captura, si no existen, y las ampliaciones necesarias
  del SRS: privacidad, validación física, oferta final, resultado, contrato,
  datos de citas, merchandising y configuración operativa.
- Validación de nombres/tipos de las columnas. Si el esquema existente difiere,
  el script falla en vez de convertir o eliminar registros silenciosamente.
- UUID y fechas predeterminados; monto preliminar nullable para leads sin oferta.
- Secuencia de SKU STK000001… que continúa después del mayor SKU existente;
  índice único y relaciones de citas con cotizaciones/inventario.
- Métricas de venta calculadas en PostgreSQL. Si las columnas ya son generadas,
  el trigger no intenta escribirlas; el API tampoco envía métricas derivadas.
- Reservas atómicas con comprobación de oferta, disponibilidad, inventario,
  horario, lugar, consentimiento y forma de pago. El ajuste y la duración
  se toman de configuración del servidor, no de valores enviados por el navegador.
- RLS y permisos por columna. La whitelist pública permite productos Stock,
  Apartado y Vendido que estén marcados para mostrarse. Un Apartado se muestra
  con su estado y no puede reservarse otra vez.
- Lista privada de administradores con el UUID autorizado, y recarga de la API.

El script conserva registros y UUID existentes. Puede detenerse si hay SKU o
referencias duplicadas, relaciones huérfanas o tipos distintos de la captura.
Si ocurre, comparte el error sin claves; esos casos requieren reparar datos
concretos, no borrar tablas. Las políticas RLS anteriores de STACK se reemplazan
porque una política permisiva previa podría anular la nueva restricción.
La lista privada de permisos se sincroniza con el único UUID aprobado: revoca
otras membresías administrativas si existían, sin borrar registros de las cinco
tablas principales. Para altas futuras, actualizar también STACK_ADMIN_USER_IDS.

## Accesos

Visitantes: la API consulta inventario con la clave pública y columnas explícitas;
filtra nuevamente la respuesta. Costos, IMEI, serie, proveedor, margen, utilidad,
precio mínimo y compradores quedan fuera de la whitelist. No introducir datos
confidenciales dentro de los JSON de especificaciones o accesorios ni en fotos.

La migración permite inserciones Anon limitadas de leads y eventos, sin lectura
posterior ni modificación. Las inserciones directas necesitan `return=minimal`,
no `.insert(...).select()`. La cotización del MVP sigue pasando por nuestra API:
la API calcula el monto, valida consentimiento y firma el acceso a su reserva.
Los montos recibidos por inserción anónima directa deben tratarse como declaraciones
no verificadas; no pasan por el cálculo ni throttle del API. Los eventos operativos
administrativos no pueden insertarse con Anon.

Administración: la sesión se verifica con Supabase Auth y con STACK_ADMIN_USER_IDS
antes de operar. `/#admin` es un fragmento del navegador; la protección real está
en `/api/admin/*`. Authenticated accede a filas solamente si su UUID está en
`private.stack_admin_users`. Service Role se utiliza exclusivamente en servidor.
PostgreSQL no puede leer el entorno de Vercel: mantener las listas de UUID del
archivo de entorno y la tabla privada sincronizadas. No exponer el esquema
`private` en la Data API de Supabase.

## Clientes y tipos

- `src/lib/supabase/client.ts`: navegador, solo clave pública.
- `src/lib/supabase/server.ts`: Anon, sesión SSR y cliente administrativo que
  exige token válido y UUID autorizado antes de construirse.
- `src/lib/supabase/pages-server.ts`: adaptador de cookies req/res para el
  Pages Router actual. El login Bearer existente no se reemplazó.
- `src/server/catalog.ts`: whitelist compartida por API y ficha SSR.
- `src/types/database.types.ts`: contrato de la captura y del SQL de activación;
  no se presenta como una generación del esquema remoto. Los defaults conocidos
  están tipados y el monto sin referencia es `number | null`.

Las relaciones FK se crean/preservan en PostgreSQL; sus nombres pueden variar
si ya existen. Antes de sustituir los tipos por una generación remota, revisar
el diff y volver a verificar TypeScript. Con Supabase CLI autenticado:

```bash
supabase gen types typescript --project-id sfswnkmcgzohmaflpqqb --schema public > src/types/database.types.ts
```

## Ejemplo público seguro

```ts
// Servidor: misma función usada por src/server/api.ts y las fichas SSR.
import { fetchPublicCatalog } from '../src/server/catalog';
const productos = await fetchPublicCatalog();
```

```ts
// Navegador, con Supabase activo:
import type { PublicInventory } from '../src/server/catalog';
const response = await fetch('/api/inventario');
if (!response.ok) throw new Error('No pudimos consultar el catálogo.');
const productos: PublicInventory[] = await response.json();
```

Si faltan credenciales, la API responde 503 con instrucciones. Si falla la
conexión, el navegador muestra el error: no cambia silenciosamente a localStorage.
La selección explícita de modo local sigue funcionando igual que antes.

## Entorno y validación

`.env.example` y `Vercel.env.example` documentan los mismos nombres; la plantilla
Vercel no se importa automáticamente. Nunca añadir prefijo NEXT_PUBLIC_ a la clave
privada ni a BOOKING_SECRET. Cambiar variables públicas requiere reconstruir el build.

```bash
npm run typecheck
npm test
npm run build
npm run test:next
```

El SQL se verificó con PostgreSQL en memoria: ejecución y repetición, conservación
de registros, SKU únicos, RLS y columnas privadas, leads sin oferta, métricas,
reservas y bloqueo de horarios duplicados. Las pruebas del API usan Supabase
simulado. No equivalen a haber aplicado ni probado el SQL en tu proyecto remoto:
esa comprobación ocurre después de que ejecutes el script y pegues la clave.

Para repetir las pruebas SQL sin tocar Supabase ni añadir dependencias al MVP:

```bash
npm install --prefix /tmp/stack-sql-validation @electric-sql/pglite
node tests/sql/activation.mjs /tmp/stack-sql-validation/node_modules/@electric-sql/pglite/dist/index.js
```

Esta prueba también cubre Trade-In, ajustes de plaza tomados de configuración
y coexistencia con columnas de métricas GENERATED en una base existente.

## Aviso MOCK para reservas locales

Ejecuta `supabase/STACK_PRIVACIDAD_MOCK_LOCAL.sql` después del script de activación. Conserva `legal_aprobado=false`, instala el aviso marcado `(ESTO ES UN MOCK)` y actualiza la función de reserva. No reemplaza un aviso definitivo existente. En `.env.local`, `STACK_ALLOW_LOCAL_PRIVACY_MOCK=true` habilita ese aviso exclusivamente con `npm run dev`, `PUBLIC_ORIGIN` en localhost y peticiones locales. Reinicia el servidor si acabas de cambiar el entorno. Las citas y cotizaciones se guardan realmente en Supabase; `/demo` sigue siendo localStorage.

En Vercel y en `npm run start` el mock no habilita operaciones, incluso si la variable se configura accidentalmente como true. Para lanzamiento sustituye aviso y versión, resuelve los campos `[PENDIENTE: …]`, revisa el texto y aprueba la configuración definitiva desde el panel. La validación de sesión administrativa no cambia.

## Error 23514 al confirmar una cita

Si PostgreSQL informa `citas_estado_cita_check`, ejecuta `supabase/STACK_CORREGIR_ESTADOS_CITAS.sql`. La restricción original puede no admitir `Agendada`. El ajuste conserva su expresión y añade los estados del panel: Agendada, Asistió, No asistió, Cancelada y Completada. No modifica filas; puede ejecutarse varias veces. Los scripts completos de activación y del mock ya incorporan el ajuste.

## Preferencia de recepción al comprar inventario

Ejecuta `supabase/STACK_CORREGIR_PREFERENCIA_CITAS.sql` si el catálogo conectado rechazaba `Compra de inventario` con `citas_preferencia_recepcion_valor_check`. No cambies ese CHECK: según el diccionario, el campo indica cómo recibe dinero quien vende a STACK. API y función de reserva guardan NULL para tipo Compra; el resumen muestra Compra de inventario a partir del tipo. Venta a STACK conserva Efectivo, Transferencia o Trade-In. El cambio también está incluido en los scripts completos. `/demo` mantiene localStorage y el catálogo conectado mantiene Supabase.


## Cotizaciones de venta y Trade-In (2026-10-12)

En una base ya conectada, ejecuta `supabase/migrations/20261012000000_cotizaciones_trade_in.sql`
antes de usar esta versión. Es repetible; agrega los campos de operación, equipo solicitado
y aprobación, y reemplaza la función de reserva. No reclasifica mocks anteriores ni libera apartados.
La activación completa y los scripts de reparación de preferencia y mock también incorporan el cambio.

Cotizaciones muestra Venta a STACK o Trade-In, el equipo del cliente y el modelo/SKU solicitado.
Un Trade-In agenda la cita pero mantiene el equipo en Stock. Seleccionar «Aceptado» o pulsar «Aceptar recepción y apartar equipo»
confirma la recepción para revisar el equipo, valida el stock y registra el apartado provisional.
No cierra la operación ni exige una oferta final. Bloquea citas canceladas o con inasistencia. Solo se ejecuta desde la API
con sesión de administrador autorizado. Una compra directa conserva el apartado al agendar.
Cancelar una cita no libera automáticamente un equipo aprobado: se revisa desde Inventario.


## Resultado Aceptado, equipo solicitado y fotos

Después de la migración anterior, ejecuta `supabase/migrations/20261012010000_cotizacion_aceptada.sql`
para actualizar las funciones de selección, revisión y reserva. Puede ejecutarse varias veces.
La aceptación de Venta a STACK confirma la recepción para revisión sin reservar inventario.
La de Trade-In aparta provisionalmente el equipo solicitado, con el trato sujeto a revisión física.
Una cita posterior puede utilizar ese mismo apartado; otro cliente no puede reservarlo.
El resultado Compra concretada conserva los requisitos de condición y oferta final.

Al iniciar Trade-In desde una ficha, el equipo solicitado se conserva y se guarda al enviar
la cotización. Cambiar la selección en la agenda también se guarda antes de confirmar la cita.
El modelo/SKU en Cotizaciones es un enlace a la ficha exacta.

Se creó el bucket público `inventario` en el proyecto conectado el 2026-10-12, limitado a
JPG, PNG y WebP de hasta 5 MB. Las cargas se realizan desde la API autenticada de administración.
La prueba de carga y lectura pública pasó; la imagen ficticia de verificación fue eliminada.


## Agenda administrativa, En trato y archivo de compras

Ejecuta `supabase/migrations/20261012020000_agenda_admin.sql` después de las migraciones
anteriores para activar las citas administrativas, la edición y los bloqueos internos.
Agrega dos campos a `citas` y las funciones de agenda; no borra ni reclasifica registros.
Los scripts completos de activación y reparación también incluyen este cambio.

En Cotizaciones, Aceptado se presenta como **En trato** en verde. Desde ahí se agenda con
contacto y equipos precargados, o se edita/reprograma la cita existente. Al cerrar una compra,
el registro sale de la lista activa y aparece en Compras concretadas o Compras no concretadas,
desplegables con conteos. El archivo es una agrupación de los registros, no una eliminación.

En Citas se pueden crear visitas para clientes o bloquear un intervalo interno del mismo día.
Las citas usan los días, horarios, lugares y duración configurados. Los bloques pueden reservar
un intervalo mayor. Todas las citas y bloques se pueden editar o reprogramar desde su detalle.
Cancelar un bloqueo libera su horario; cancelar una cita conserva la liberación manual de inventario.

La agenda valida cruces de intervalos y citas duplicadas por cotización dentro de la transacción,
incluyendo las reservas públicas y los cambios de estado. Corregir el contacto desde una cita
vinculada actualiza también su cotización. La excepción de oferta vencida se permite únicamente
para agendar desde administración una recepción ya aceptada: no altera la vigencia ni envía
avisos al cliente. El flujo público conserva su validación de vigencia y únicamente ve horarios
disponibles; los motivos internos de los bloques no forman parte de esa respuesta.


En el selector Resultado, **Cancelar / declinar** guarda el resultado existente
Compra no concretada, tanto en Venta a STACK como en Trade-In. Al guardar, la cotización
sale de la lista activa y aumenta el conteo de Compras no concretadas. La cancelación no
requiere recalcular una oferta; conserva el último monto final disponible. Este ajuste no
agrega campos ni requiere una migración nueva.


## Eliminar citas y bloqueos

Ejecuta `supabase/migrations/20261013000000_eliminar_citas.sql` después de la migración de agenda.
Agrega la función de eliminación para la API de administración. Desde el detalle de una cita o
bloqueo, Eliminar pide confirmación antes de borrar el registro de forma permanente. Al confirmar,
desaparece de la agenda y su intervalo vuelve a estar disponible. La cotización vinculada y el
estado del equipo en inventario se conservan; los apartados siguen liberándose manualmente.


## Ocultar y volver a mostrar inventario

Ejecuta `supabase/migrations/20261013010000_visibilidad_inventario.sql` después de las migraciones
anteriores. Agrega `visible_catalogo` con valor inicial true, actualiza la política pública y las
validaciones de selección/reserva. Los equipos existentes conservan su visibilidad inicial.

En Inventario, Ocultar retira el equipo del catálogo, ficha pública y nuevas selecciones Trade-In.
Administración conserva el registro, marcado como Oculto, con sus cotizaciones, citas y estado.
Volver a mostrar lo publica de nuevo sin cambiar Stock/Apartado/Vendido ni datos de la operación.
Los enlaces a equipos ocultos desde Cotizaciones abren su edición administrativa. Una recepción
Trade-In aprobada conserva la posibilidad de agendar con el equipo solicitado aunque se oculte.

## Eliminar productos y conservar historial

Ejecutar `supabase/migrations/20261013020000_eliminar_inventario.sql` después de la migración de visibilidad. En Editar, «Eliminar equipo» abre la confirmación con modelo, SKU y conteo. «Solo el producto» retira el equipo del inventario operativo y catálogo; conserva cotizaciones, citas y ventas. «Producto y registros vinculados» pide una segunda confirmación y borra sus cotizaciones y citas (incluidas las vinculadas mediante la cotización); libera los horarios. Las ventas y sus métricas siempre se conservan. Internamente se conserva el registro del equipo marcado `eliminado_en` para proteger referencias históricas y no reutilizar su SKU. El registro no puede republicarse ni reservarse de nuevo. El borrado de registros vinculados es atómico, exclusivo del administrador, y rechaza una confirmación cuyo conteo haya cambiado.
