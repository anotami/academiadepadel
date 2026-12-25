# Herramientas del sitio

Todo es estático: estas herramientas generan o revisan archivos que luego se publican tal cual.

| Archivo | Qué hace |
|---|---|
| `datos.mjs` | Fuente única: nombre, WhatsApp, redes, las 4 sedes y los tipos de clase. Lo que falta queda como `[COMPLETAR: ...]`. |
| `chequeos.mjs` | Auditoría de las páginas públicas: título y descripción únicos, un solo H1, canonical, Open Graph, JSON-LD válido, enlaces rotos, imágenes sin alt o sin ancho/alto, WhatsApp distinto al de la academia. Cuenta también los restos de "cancha" y de formas en "tú" para la conversión a voseo. |
| `webp.py` | Convierte JPG/PNG de `assets/img` a WebP (calidad 80, máx. 1600 px). Deja los originales. |

```
node scripts/sitio/chequeos.mjs          # informe
node scripts/sitio/chequeos.mjs --json   # para scripts
python3 scripts/sitio/webp.py            # necesita Pillow
```

## Páginas de sede
`node scripts/sitio/generar-sedes.mjs` genera `sedes/<sede>/index.html` desde `datos.mjs` (4 sedes), con schema `SportsActivityLocation`,
`BreadcrumbList` y `FAQPage`. Si una sede tiene algún `[COMPLETAR]` en los datos, su página sale con `noindex` y no entra al sitemap.
Para completar una sede, editá su entrada en `datos.mjs` y volvé a correr el generador.

## Páginas de clases
`node scripts/sitio/generar-clases.mjs` genera `clases/<inicial|intermedio|particulares|mujeres|ninos>/index.html` desde `datos.mjs` (`CLASES`),
con schema `Service`, `BreadcrumbList` y `FAQPage`. El contenido sale de lo ya publicado en la home; los precios solo aparecen en `clases/precios/`, que los lee de `PLANES` (`assets/js/reservar.js`): si cambian, volvé a correr el generador.

## Sobre Gabriel y Preguntas frecuentes
`node scripts/sitio/generar-info.mjs` genera `sobre-gabriel/` y `preguntas-frecuentes/`. Todo sale de lo ya publicado en la home
(`#quien-soy` y `#faq`): si cambiás esos textos en `index.html`, volvé a correr el generador.

## Sitemap y reconstrucción
`node scripts/sitio/sitemap.mjs` regenera `sitemap.xml` con las páginas públicas (sin `noindex`) y la fecha real del último cambio de cada una (git).
Quedan afuera a propósito `evento.html`, `jornada.html` y `links.html`. Después de cambiar datos o textos: correr `generar-sedes`, `generar-clases`,
`generar-info`, luego `sitemap` y por último `chequeos`.

## Guías
`node scripts/sitio/generar-guias.mjs` genera `guias/` (índice) y las guías nuevas del arreglo `GUIAS` (una por semana). El índice lee el título y la descripción
de las guías ya publicadas, así que nunca queda desfasado. Cada guía nueva se arma con material ya publicado y validado en el sitio (por ejemplo, el banco de ejercicios).
