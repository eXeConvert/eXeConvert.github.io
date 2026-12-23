# 0012. De cualquier formato a cualquier otro, con el `.elpx` en medio

- **Estado:** aceptada
- **Fecha:** 2026-12-23

## Contexto

Para pasar un `.lyx` o un `.docx` a PDF había que crear antes el `.elpx`,
guardarlo y volver a abrirlo. Los dos tramos ya existían, así que solo faltaba
unirlos, en la terminal y en la web.

Al unirlos aparecían en el documento final textos que nadie había escrito. Un
`.elpx` necesita un título de proyecto, de página y de bloque, y el importador
los pone cuando el original no los tiene: el nombre del archivo, «Página 1» y
«Contenido».

## Decisión

- Toda entrada se convierte a `.elpx` y de ahí se exporta con el mismo código
  que un `.elpx` abierto por el usuario. No hay conversores directos.
- El importador devuelve cuáles de sus títulos son inventados
  (`InventedTitles`: el del proyecto y los identificadores de páginas y
  bloques). El exportador los omite solo en la conversión directa.
- El `.elpx` que se guarda no cambia: lleva esos títulos, porque eXeLearning
  los necesita.
- Convertir a su mismo formato se rechaza con un mensaje.
- En la web, `.elpx` sale marcado al importar, que es para lo que más se usa.

## Alternativas descartadas

- **Un conversor para cada pareja de formatos.** Multiplica el código y los
  resultados distintos para un mismo documento.
- **Reconocer los títulos inventados por su texto.** Un documento puede tener
  un apartado que se llame «Contenido».
- **Marcarlos dentro del `.elpx`.** Se añadiría al proyecto un dato que
  eXeLearning no conoce.

## Consecuencias

- Si el usuario guarda el `.elpx` y lo exporta después, los títulos inventados
  sí salen: ya son los de su proyecto, y puede haberlos aceptado.
- El resultado hereda lo que el `.elpx` no recoge del original, sobre todo el
  diseño.
