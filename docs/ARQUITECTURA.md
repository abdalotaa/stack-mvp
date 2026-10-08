# Arquitectura de STACK

STACK utiliza Next.js 16.4, React 19.3, TypeScript estricto y Tailwind CSS 4.3. Vercel ejecuta las páginas y API mediante la integración nativa de Next.js. Supabase proporciona datos, autenticación y almacenamiento cuando el entorno está configurado.

## Aplicación

Pages Router resuelve la portada, `/equipos/[slug]` y `/api/*`. Los componentes React, las interacciones del catálogo y dashboard, las reglas compartidas, la API y las pruebas se escriben en TypeScript. La comprobación de tipos es estricta y `allowJs` está desactivado. Los formularios y tablas del módulo de interacciones gestionan su DOM dentro de los puntos de montaje de la interfaz.

Tailwind se procesa con PostCSS y comparte el proyecto con hojas de estilo específicas de STACK. No se activa Preflight, para que las reglas de presentación del sistema visual mantengan su orden. Lucide se instala como dependencia del proyecto.

Las fichas conectadas a inventario real se renderizan en servidor con título, descripción, canonical y Product JSON-LD. Los productos ocultos o inexistentes devuelven 404. En modo local, el inventario es de muestra y las operaciones se guardan en el navegador.

## Seguridad y datos

La API limita las columnas públicas del inventario. Costos, IMEI, serie y compradores requieren acceso administrativo. Las sesiones se verifican con Supabase Auth y una lista de UUID autorizados. Las cotizaciones usan accesos firmados. Los secretos permanecen en servidor y nunca usan el prefijo `NEXT_PUBLIC_`.

Las solicitudes operativas tienen validación de origen, tamaño y frecuencia por instancia. Un despliegue de varias instancias necesita un limitador compartido para mantener el control de frecuencia global.

## Operación

Node 22.18 o posterior. `npm ci` instala las versiones del lockfile. `npm run dev` abre el puerto 4173. `npm run build` compila y `npm start` sirve producción local. Next carga `.env.local`; Vercel utiliza sus variables de entorno. `PUBLIC_ORIGIN` debe coincidir con el origen exacto del despliegue.

Validación: `npm run typecheck`, `npm test`, `npm run build` y `npm run test:next`. Las pruebas de integración utilizan Supabase simulado y no escriben en la base real.

El dashboard se abre en `/#admin`. El subdominio propuesto necesita DNS y enrutamiento; el acceso separado mantiene los mismos controles de autenticación.

## Pendientes de producción

Conexión real y esquema SQL, cuentas autorizadas, inventario/fotos y precios, aviso legal, dirección y horarios, calendario externo, GA4, dominio y despliegue. La estructura del proyecto está preparada para Vercel; no hay un despliegue publicado en esta entrega.

Referencias técnicas: [Next.js](https://nextjs.org/docs), [Tailwind CSS](https://tailwindcss.com/docs/installation/framework-guides/nextjs).
