# Write

App web para tomar apuntes en iPad. Sin servidor: todo se guarda en el dispositivo.

## Qué hace

Cuadernos, carpetas, etiquetas y pestañas; índice, marcadores y 13 tipos de hoja; capas, elementos, tarjetas de estudio,
audio sincronizado, importar y exportar PDF. La corrección de letra (`js/handwriting.js`) compara cada trazo con tu propia
letra (`js/myletters.js`) y también puede escribir texto con ella. No reconoce ni lee lo escrito a mano.

## Probar en el PC

    python -m http.server 8123

## Publicar

    node tools/build.mjs

Sube el contenido de `dist/` a un sitio con HTTPS (Netlify, Cloudflare Pages…).
Con GitHub Pages no hace falta: `.github/workflows/publicar.yml` construye y publica en cada `push` a `main`
(activa antes *Settings → Pages → Source: GitHub Actions*).

## Actualizaciones

Cada publicación cambia la versión. La app instalada la descarga sola y la aplica en la pantalla principal;
no hay que quitarla de la pantalla de inicio. Los apuntes no se tocan.

Cambiar de dirección (dominio) sí empieza con el almacenamiento vacío: guarda antes una copia de seguridad.

## Instalar en el iPad

Abre la dirección en Safari → Compartir → Añadir a pantalla de inicio.
Usa la app desde el icono: sus datos son independientes de los de Safari.

## Terceros

`vendor/pdfjs`: PDF.js de Mozilla 6.5.438 (licencia Apache 2.0).
