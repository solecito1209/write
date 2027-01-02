# Write

App web para tomar apuntes en iPad. Sin servidor: todo se guarda en el dispositivo.

## Qué hace

Cuadernos, carpetas, etiquetas y pestañas; índice, marcadores y 13 tipos de hoja; capas, elementos, tarjetas de estudio,
audio sincronizado, importar y exportar PDF.

**Organización.** Tocar un cuaderno enseña sus hojas (`js/sheets.js`) y se entra por la que se elija. Las hojas sueltas son cuadernos de
una hoja (`kind: 'note'`): viven en cualquier carpeta o en *Notas rápidas*, que solo guarda hojas sueltas.

**Diario.** Un cuaderno de hojas sueltas con fecha, ánimo e ideas para escribir (`js/diary.js`). Cada hoja nueva lleva la fecha
de hoy; tocándola se cambia para escribir sobre otro día. El calendario muestra los días escritos, la racha y lo que pasó un día como hoy.

**Herramientas.** Al flotar, el Apple Pencil enseña la marca que va a dejar, con su grosor, color y forma (`js/tips.js`). Tocar otra vez la
herramienta activa abre sus opciones, con una muestra de cómo saldrá.

**Cambio rápido.** Safari no entrega a la web el doble toque ni el apretón del Pencil. En su lugar: doble toque con la punta, o un botón
flotante (un toque cambia; mientras se mantiene, el lápiz borra). Se elige en *Ajustes → Cambio rápido de herramienta*.

**Letra bonita.** Se ajusta en *Ajustes → Tu letra*. `js/reader.js` lee las palabras en el propio dispositivo, sin conexión; `js/beautify.js` acerca cada letra a
uno de los alfabetos de `js/alphabet.js` (o a tu letra, `js/myletters.js`) conservando tamaño y sitio. Lo que no se lee con
seguridad solo se limpia (`js/handwriting.js`). Con el lazo también se convierte la escritura en texto.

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

`vendor/reader/model.js`: red entrenada para Write con estas muestras de escritura, todas CC BY 4.0:

- [UJI Pen Characters v2](https://archive.ics.uci.edu/dataset/177/uji+pen+characters+version+2), de F. Prat, M. J. Castro, D. Llorens, A. Marzal y J. M. Vilar (2008).
- [PluColl](https://doi.org/10.5281/zenodo.7894283), de L. Schomaker (1994).
- [Pen-Based Recognition of Handwritten Digits](https://archive.ics.uci.edu/dataset/81/pen+based+recognition+of+handwritten+digits), de E. Alpaydin y F. Alimoglu (1998).

`vendor/reader/words.js`: palabras frecuentes en español e inglés, adaptadas de
[FrequencyWords](https://github.com/hermitdave/FrequencyWords), de Hermit Dave (CC BY-SA 4.0).
