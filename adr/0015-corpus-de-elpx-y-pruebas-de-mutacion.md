# 0015. Probar con el corpus de `.elpx` y medir las pruebas con mutaciones

- **Estado:** aceptada
- **Fecha:** 2026-12-23

## Contexto

Todos los `.elpx` que leían las pruebas los había creado antes el propio
conversor, a partir de Markdown, HTML o LaTeX, y solo llevan iDevices de texto.
Ninguna prueba abría un proyecto escrito por eXeLearning, con cuestionarios,
juegos o bloques ocultos, ni un archivo roto.

[elpx-test-corpus](https://github.com/ateeducacion/elpx-test-corpus) reúne 94
proyectos de ese tipo, válidos, raros e inválidos, cada uno con lo que se
espera de él. Pasados por la terminal, ninguno colgó el conversor, pero
aparecieron fallos que las pruebas no podían ver: un `content.xml` mal formado
se convierte sin error en un documento vacío, y las preguntas de un «verdadero
o falso» no llegan al documento.

Faltaba además saber cuánto comprueban las pruebas que ya hay. Que una línea se
ejecute no dice si alguna comprobación fallaría al cambiarla.

## Decisión

- `tests/corpus.test.mjs` convierte a Markdown todos los casos del corpus. Lo
  que eXeLearning abre tiene que convertirse, y lo que no, terminar con un
  mensaje de error y no con una traza.
- El corpus no se copia al repositorio. La prueba lo busca en la carpeta
  `../elpx-test-corpus` o en la que diga `ELPX_CORPUS`, y si no está se salta.
  El workflow descarga una versión etiquetada.
- Lo que el corpus encuentra y aún no está arreglado se escribe como prueba
  `todo`, que falla sin detener las demás. Al arreglarlo se quita la marca.
- Las pruebas de mutación se lanzan a mano con `npm run test:mutation`
  ([Stryker](https://stryker-mutator.io/), `stryker.config.mjs`), solo sobre los
  módulos que sus pruebas importan directamente. No están en el workflow.

## Alternativas descartadas

- **Más archivos sintéticos hechos aquí.** Repiten lo que ya se le ha ocurrido a
  quien los escribe, y hay que mantenerlos.
- **Copiar el corpus al repositorio.** Son 7 MB de binarios que se quedarían
  atrás con cada versión nueva.
- **Instalarlo como dependencia desde GitHub.** Se descargaría en cada
  `npm ci`, en los tres sistemas, para una prueba que corre en uno.
- **Mutar todo el código.** Salen unos dos mutantes por línea y cada uno repite
  las pruebas. A través de la terminal compilada, 440 líneas tardaron 28
  minutos, y casi todos los mutantes acabaron por tiempo agotado, que no dice
  nada.
- **Stryker como dependencia de desarrollo.** Añade 192 paquetes a cada
  instalación para algo que el workflow no usa. Se llama con `npx` y la versión
  fijada.

## Consecuencias

- Para usar una versión nueva del corpus se cambia la etiqueta en `test.yml`.
  Puede traer casos que hoy fallen.
- Solo se comprueba la salida a Markdown, la más rápida. Un fallo que solo
  tenga la escritura del `.docx` o del `.odt` no se vería.
- `starmath.ts`, `mathml-latex.ts` y el resto de módulos que solo se prueban a
  través de la terminal quedan fuera de las mutaciones mientras no tengan
  pruebas que los importen.
- Un mutante que sobrevive no siempre pide una prueba. Muchos son textos de
  mensajes, y hay que mirarlos uno a uno.
