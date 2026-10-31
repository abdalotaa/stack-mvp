# Demostraciones desde un enlace público

Edita `.env.local` en la raíz del proyecto. Estas opciones se leen en el servidor y no se publican al navegador.

```env
PUBLIC_ORIGINS=http://127.0.0.1:4173,http://localhost:4173,https://f3brhjfj-4173.usw3.devtunnels.ms
STACK_ALLOW_LOCAL_PRIVACY_MOCK=true
STACK_DEMO_ORIGINS=https://f3brhjfj-4173.usw3.devtunnels.ms
```

- `PUBLIC_ORIGINS`: direcciones exactas autorizadas para enviar formularios; separa varias con comas. La antigua opción `PUBLIC_ORIGIN` también funciona y se combina con esta lista.
- `STACK_ALLOW_LOCAL_PRIVACY_MOCK`: permite el aviso de prueba únicamente en desarrollo. `false` desactiva la excepción local y pública.
- `STACK_DEMO_ORIGINS`: enlaces públicos en los que permites el aviso de prueba. Deben estar también en `PUBLIC_ORIGINS`. No acepta comodines.

Conserva el texto y la versión del aviso de prueba; no es necesario marcarlo como un aviso legal aprobado. Las solicitudes siguen guardándose en la base conectada y se identifican como pruebas. Esto no crea una base separada ni elimina registros anteriores.

## Desactivar solo las pruebas públicas

Vacía la lista de demostraciones:

```env
STACK_DEMO_ORIGINS=
```

Localhost conserva la posibilidad de probar. Para impedir además el envío de formularios desde el túnel, quítalo de `PUBLIC_ORIGINS`:

```env
PUBLIC_ORIGINS=http://127.0.0.1:4173
```

Si también usas `PUBLIC_ORIGIN`, elimina el túnel de esa variable. Para dejar de compartir toda la página, detén o pon privado el puerto en la herramienta que genera el túnel; las listas de orígenes controlan formularios, no la visibilidad de la página.

## Desactivar todas las excepciones de prueba

```env
STACK_ALLOW_LOCAL_PRIVACY_MOCK=false
STACK_DEMO_ORIGINS=
```

En producción (`NODE_ENV=production`), el aviso de prueba se rechaza automáticamente aunque estas opciones estén habilitadas. El servidor de desarrollo no pasa a producción por sí solo ni la demostración tiene fecha de caducidad automática.

## Aplicar cualquier cambio

Guarda `.env.local`, detén el servidor con `Control + C` y ejecuta `npm run dev`. Si cambia tu enlace público, reemplázalo en las dos listas y reinicia. Usa la dirección con `https://`, sin rutas ni `/` final.

Dev Tunnels cambia internamente Origin y Host a localhost. En desarrollo, STACK reconoce este reenvío por su host público exacto y lo compara con ambas listas; vaciar STACK_DEMO_ORIGINS también bloquea esta modalidad.
