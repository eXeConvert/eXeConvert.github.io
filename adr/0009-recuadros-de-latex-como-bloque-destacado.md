# 0009. Los recuadros de LaTeX pasan a bloque destacado

- **Estado:** aceptada
- **Fecha:** 2026-12-22

## Contexto

LyX exporta a LaTeX, y eXeConvert ya importaba `.tex`, así que quien escribe en
LyX puede llevar sus temas a eXeLearning por ese camino. Probado con un tema
real de matemáticas (números complejos, 346 fórmulas), las definiciones, que
iban en un recuadro (`\fcolorbox` con un `minipage` dentro), salían como texto
corriente y sin nada que las distinguiera.

La importación quita a propósito el diseño del original en todos los formatos:
`docx-import.ts` descarta los `<div>`, los `<span>` y todos los estilos, para
que el proyecto tome el aspecto del estilo de eXeLearning que se elija.

## Decisión

Un recuadro con párrafos dentro (`\fbox`, `\framebox`, `\colorbox`,
`\fcolorbox`, los de `fancybox` y los entornos `framed` y `shaded`) se importa
como `<div class="exe-block-info">`, el bloque de información que ofrece el
editor de eXeLearning. La limpieza común deja pasar ese `<div>` y ningún otro.
Un recuadro alrededor de una o varias palabras, sin párrafos, sigue siendo
texto.

## Alternativas descartadas

- **`<blockquote>`.** Fue lo primero que se probó. Ningún estilo de eXeLearning
  le da aspecto propio, así que el recuadro no se distinguía del texto.
- **Un `<div>` con el marco y el color del original.** Obligaría a dejar pasar
  estilos en la limpieza común a todas las importaciones, y un color fijado en
  el contenido puede no leerse con un estilo oscuro.
- **Una tabla de una celda.** Se vería el marco, pero un lector de pantalla
  anunciaría una tabla donde no la hay.

## Consecuencias

- Se conserva que ese texto está destacado, no el color ni el marco.
- Cada estilo de eXeLearning le da su aspecto, y el autor puede cambiarlo por
  otro tipo de bloque (aviso, alerta…) desde el editor.
- Al exportar a `.docx` y `.md` queda como texto corriente: esos formatos no
  tienen un bloque equivalente.
