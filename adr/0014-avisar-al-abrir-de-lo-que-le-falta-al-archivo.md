# 0014. Avisar al abrir el archivo de lo que le falta

- **Estado:** aceptada
- **Fecha:** 2026-12-23

## Contexto

Algunos formatos piden un paso previo que quien los usa no sospecha. Un `.lyx`
no lleva las imágenes dentro y hay que abrirlo en un `.zip` con ellas. La web
lo decía en una línea gris, la misma para un documento con imágenes que para
uno sin ellas, y al final de la conversión.

Probado cada formato, había más casos, y varios no avisaban de nada: un `.html`
perdía sus imágenes, un `.md` las dejaba rotas (desde ahora se incluyen, con un
`.zip` como los demás), y en un `.docx` los gráficos
desaparecían y los dibujos `.emf` no se veían.

## Decisión

- La web mira el archivo al abrirlo (`src/file-needs.ts`) y, solo si le falta
  algo, lo dice en un recuadro destacado antes del botón «Convertir», con los
  pasos para resolverlo. No impide convertir.
- Hay además una ayuda general, por formatos (`src/format-help.ts`), que se abre
  desde la portada y, con un archivo abierto, por el apartado de su formato.
- Lo que solo se sabe después de convertir (qué imagen falta en un `.zip`) sale
  en el mismo tipo de recuadro, no al final de la línea de estado.

## Alternativas descartadas

- **Solo una página de ayuda.** Nadie la abre para un paso que no sabe que
  existe.
- **Un aviso fijo por formato.** Sale también cuando no hace falta, y se deja
  de leer.
- **Impedir la conversión.** El resultado sin imágenes puede servir.

## Consecuencias

- La revisión previa busca las referencias con expresiones regulares, sin
  convertir el documento: puede escapársele una imagen con la ruta en una macro
  de LaTeX. El aviso posterior la recoge.
- Los pasos están en dos sitios, los avisos (`i18n.ts`) y la ayuda
  (`format-help.ts`): se cambian a la vez.
- Los títulos sin estilo solo se señalan en textos de más de 1500 caracteres y
  si la salida es `.elpx`, la única con páginas.
