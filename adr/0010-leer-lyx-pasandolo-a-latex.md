# 0010. Los `.lyx` se leen pasándolos a LaTeX

- **Estado:** aceptada
- **Fecha:** 2026-12-22

## Contexto

LyX guarda sus documentos en un formato propio, de texto. Hasta ahora había que
exportarlos a LaTeX antes de importarlos, un paso más que exige tener LyX a
mano y que al salir pierde o cambia cosas: rutas de imagen reescritas, nombres
de teorema escondidos en macros, órdenes propias de LyX.

## Decisión

`src/lyx-import.ts` lee el `.lyx` y escribe con él un LaTeX sencillo, que sigue
por `latex-import.ts` como cualquier otro `.tex`. Solo escribe lo que esa
importación aprovecha: estructura, texto, fórmulas, imágenes, tablas, teoremas y
recuadros. El diseño de la página se deja fuera.

- Las notas de LyX no se importan, y las ramas, solo si están activadas en el
  documento, como hace LyX al exportar.
- Los nombres de los teoremas («Ejemplo», «Ejercicio») son los de las
  traducciones de LyX, en castellano, catalán e inglés. En otros idiomas salen
  en inglés.
- Los documentos hijos (`.lyx` o `.tex`) se leen igual que los `\input`.
- Se admiten los `.lyx` comprimidos. Los de versiones anteriores a LyX 1.4 se
  rechazan con un mensaje que pide volver a guardarlos.

## Alternativas descartadas

- **Un importador propio, del `.lyx` al `.elpx`.** Repetiría numeración,
  referencias, macros, tablas y limpieza, que ya resuelve el de LaTeX, y los dos
  se irían separando.
- **Usar LyX para exportar.** No funciona en el navegador y obligaría a
  instalarlo en la versión de terminal.
- **Pandoc.** No lee `.lyx`.

## Validación

Se comparó, palabra a palabra y fórmula a fórmula, con el `.tex` que exporta el
propio LyX 2.3.7:

- Un tema real de matemáticas de Secundaria: las mismas 330 fórmulas, 9
  imágenes, 12 recuadros y 12 teoremas.
- Los manuales y ejemplos que trae LyX (86 documentos): todos se importan. Las
  palabras que faltan son sobre todo atajos de teclado, que LyX calcula al
  exportar, y las plantillas de currículum, cuyos campos van sin etiquetar.

## Consecuencias

- Una mejora en la importación de LaTeX vale también para LyX.
- Un elemento de LyX sin equivalencia conserva su texto.
- La bibliografía no se importa, igual que en LaTeX.
