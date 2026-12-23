# 0017. Lo oculto se queda fuera salvo que se pida

- **Estado:** aceptada
- **Fecha:** 2026-12-23

## Contexto

En eXeLearning se puede ocultar una página, un bloque o un iDevice, y también
reservarlos al profesorado. El conversor no lo miraba y lo exportaba todo: las
soluciones o las notas para el profesorado acababan en el documento del
alumnado sin que nadie lo supiera.

## Decisión

- Lo oculto y lo reservado al profesorado no sale en ningún documento.
- Se incluye con `--include-hidden` en la terminal y con una casilla en la web,
  que solo aparece si el proyecto tiene algo así.
- La terminal avisa cuando deja algo fuera por este motivo.
- Las reglas son las de eXeLearning: una página oculta oculta las que cuelgan de
  ella, y la primera página se ve siempre.
- Una página oculta elegida expresamente con `--pages` sale, pero sin sus
  bloques ocultos.
- Si a una página se le ha quitado algo, no se usa la página web ya hecha que
  trae el `.elpx`, porque lo lleva dentro.

## Alternativas descartadas

- **Exportarlo todo y avisar.** El fallo grave es repartir las soluciones, y un
  aviso se pasa por alto.
- **Quitarlo siempre.** El profesorado puede querer su propia copia completa.

## Consecuencias

- Un proyecto con contenido oculto da ahora un documento más corto que en la
  versión 0.11.0.
- Pasar de `.elp` a `.elpx` no cambia: lo oculto sigue en el proyecto, oculto.
