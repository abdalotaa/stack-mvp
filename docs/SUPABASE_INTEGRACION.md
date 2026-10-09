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
