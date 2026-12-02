# Instrucciones para Claude: Academia de Pádel GP

## Zona horaria
- Gabriel está en **Lima (UTC-5, sin horario de verano)**. "Hoy", "esta semana", "mañana" se calculan con la hora de Lima, nunca con la UTC del contenedor (entre las 19:00 y las 24:00 de Lima, UTC ya es el día siguiente). Para saber la fecha de hoy: `TZ=America/Lima date`.
- El panel ya usa `hoyLima()` (`assets/js/portal-common.js`); en código nuevo, nada de `new Date().toISOString().slice(0, 10)` para "hoy".

## Reglas de Firestore
- `firestore.rules` es la única fuente de verdad. Los cambios **no se aplican solos**: Gabriel los publica a mano en Firebase Console → proyecto `academiadepadel-e5441` → Firestore Database → Reglas → Publicar.
- **Cada vez que haga falta publicar reglas, pegá en el chat el contenido COMPLETO de `firestore.rules` en un bloque de código, listo para copiar y pegar.** No alcanza con dar el nombre del archivo o un link.
- Avisá qué cambia y qué puede romperse al publicar, porque se publica el archivo entero.
- Si algo falla con `permission-denied`, primero sospechá que la regla del repo no está publicada.

## Asistente (`scripts/asistente`)
- Escribe en la base real con la cuenta de profesor (`GP_ASISTENTE_EMAIL` / `GP_ASISTENTE_PASSWORD`). Nunca imprimas la contraseña ni el correo completo.
- Siempre en dos pasos: `simular` → mostrarle el plan a Gabriel → `aplicar --plan <ID>` solo con su confirmación explícita.
- Para revisar, usá `ver alumnos`/`ver clases` o lecturas puntuales (solo lectura). Antes de cambiar `logica.mjs`, corré `node autotest.mjs`.

## Repo
- La rama principal es `claude/padel-academy-website-lima-5eheuu`, no `main`.
