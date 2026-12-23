# 0016. Las actividades interactivas, como ejercicios para hacer en papel

- **Estado:** aceptada
- **Fecha:** 2026-12-23

## Contexto

Al convertir un proyecto a `.docx`, `.odt`, `.pdf` o `.md` se usaba el HTML de
cada iDevice. En los juegos y los cuestionarios ese HTML no tiene las preguntas:
están en sus datos, a menudo cifrados, y el programa las dibuja al abrir la
página. Al documento llegaba solo el enunciado general, sin aviso. Lo encontró
el corpus del ADR 0015.

eXeLearning 4 sabe imprimir sus actividades como fichas. Ese código,
`WorksheetExporter`, ya está en el `exporters.bundle.js` que el proyecto incluye
para leer los `.elp`, y funciona también en Node.

## Decisión

- `src/activities.ts` pasa los iDevices por el `WorksheetExporter` de eXeLearning
  y convierte su ficha en HTML corriente: casillas «☐», huecos con puntos,
  tablas para emparejar, sopas de letras y crucigramas.
- Las respuestas no salen, como en las fichas de eXeLearning.
- Salen todas las preguntas, aunque el juego solo pida un porcentaje de ellas.
- Lo que se baraja se baraja siempre igual, para que convertir dos veces el
  mismo proyecto dé el mismo documento.
- De lo que no se puede imprimir se avisa por su título: trivial, mapa, puzle,
  vídeo interactivo, vídeo con preguntas y las preguntas que dependen de un
  audio, un vídeo o un modelo 3D.
- El código de eXeLearning solo se carga si hay algún iDevice que no sea de texto.

## Alternativas descartadas

- **Leer los datos de cada actividad por nuestra cuenta.** Son más de treinta
  formatos que eXeLearning puede cambiar en cada versión.
- **Abrir la página en un navegador y copiar lo que se ve.** Se ve la primera
  pregunta, o el tablero del juego, y la terminal necesitaría un navegador para
  cualquier formato.
- **Incluir las respuestas.** El documento suele ser para el alumnado.

## Consecuencias

- Al actualizar los bundles con `npm run sync:exe` pueden cambiar las clases de la
  ficha. La prueba del corpus comprueba varias actividades, no todas.
- Comprobado con `valid/all-idevices` del corpus en los cuatro formatos. En la
  terminal, las imágenes `.svg` siguen saliendo como texto en el `.docx`.
