# STACK
MVP de compra y venta de tecnología con Next.js, TypeScript, React y Tailwind CSS. Preparado para Vercel y Supabase.

## Arranque
Requiere Node.js 22.18 o posterior.

```sh
npm ci
npm run dev
```

Abre http://127.0.0.1:4173. Panel: http://127.0.0.1:4173/#admin.

Sin conexión a Supabase utiliza inventario de prueba y almacenamiento del navegador. Para conectar el entorno real, configura las variables de `.env.example` en `.env.local` o Vercel.

## Validación y producción local
```sh
npm run typecheck
npm test
npm run build
npm run test:next
npm start
```

`npm start` requiere compilar antes.

## Estructura
- `pages/`: páginas, metadatos de producto y rutas API de Next.js.
- `src/components/`: estructura React y componentes de arranque en TypeScript.
- `src/lib/core.ts`: reglas tipadas de ofertas, elegibilidad, Trade-In, métricas y CSV.
- `src/runtime/`: módulo de interacciones del catálogo, cotizador y panel.
- `src/styles/`: Tailwind CSS y estilos específicos de STACK.
- `public/assets/`: fotografías e imágenes públicas.
- `src/server/api.ts`: validaciones y operaciones de API invocadas por Next.js.
- `supabase/migrations/`: esquema SQL preparado para el entorno de datos.
- `tests/`: pruebas de reglas, API y servidor Next de producción.

## Vercel
Importa el repositorio con el preset Next.js. Configura las variables de entorno y `PUBLIC_ORIGIN` con el origen exacto del despliegue. Los secretos no deben llevar el prefijo `NEXT_PUBLIC_`.

La conexión real, aplicación del esquema SQL y despliegue siguen pendientes. El modo de prueba no constituye una operación comercial.

## Documentación
- [Arquitectura y configuración](docs/ARQUITECTURA.md)
- [Requisitos implementados y modificables](docs/IMPLEMENTACION_SRS.md)
- [Arranque y pendientes](docs/ARRANQUE_MVP.md)
- [Pendientes del front](docs/REVISION_FRONT_SRS_MVP.md)
- [Eventos en español](docs/EVENTOS_SEGUIMIENTO.md)
- [Dashboard](docs/DASHBOARD_HANDOFF.md)
- [Documentación PDF](output/pdf/STACK_MVP_Documentacion_y_dashboard_v1.pdf)

## Referencias visuales
Las imágenes del inventario de prueba son referencias ilustrativas y no certifican stock ni especificaciones reales. Fotografías de Mac e iPad: Apple Newsroom; Dell: catálogo oficial; Lenovo: Lenovo StoryHub; imágenes de iPhone proporcionadas para el proyecto.
