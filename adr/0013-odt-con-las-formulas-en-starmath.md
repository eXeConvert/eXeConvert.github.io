# 0013. ODT de entrada y de salida, con las fórmulas en StarMath

- **Estado:** aceptada
- **Fecha:** 2026-12-23

## Contexto

Faltaba el formato de LibreOffice. Un intento anterior se dejó por las
fórmulas. En un `.odt`, cada fórmula es un objeto incrustado con MathML, y lo
natural era escribir ahí el que produce temml a partir del LaTeX.

Probado en LibreOffice 7.4.7, ese MathML no basta. LibreOffice lo traduce al
abrirlo a su propio lenguaje, StarMath, y en esa traducción aparecían «¿» rojas
en los sistemas alineados, `|v|` se leía como «o» lógico y se perdían la barra y
el circunflejo.

Al importar, `mathml-to-latex` (la biblioteca que se usa con Word) tampoco
servía con lo que escribe LibreOffice: `lim` y `sin` en cursiva, sistemas sin
su llave a la medida y «área» convertida en `\acute{a}rea`.

## Decisión

**Salida.** `src/starmath.ts` traduce el MathML a StarMath y se escribe como
anotación `StarMath 5.0`, que es lo que LibreOffice lee si existe. Cada fórmula
lleva además:

- el MathML, para otros programas;
- el LaTeX original en otra anotación (`application/x-tex`), que eXeConvert usa
  si vuelve a abrir el archivo.

La fórmula va sin tamaño, para que lo calcule LibreOffice, y el documento pide
alinearla con la línea de texto (`MathBaselineAlignment`). Si es solo de
símbolos (ℕ, ∞), se le añade un grupo vacío: sin él, LibreOffice calcula poca
altura y la corta. Una fórmula que temml no entiende se queda como LaTeX en el
texto.

**Entrada.** `src/odt-import.ts` lee el documento y `src/mathml-latex.ts`
traduce las fórmulas. No se importan los cambios eliminados, los comentarios ni
los índices, y las notas al pie quedan al final de su apartado. Un archivo con
contraseña se rechaza con un mensaje.

## Comprobación

- 80 fórmulas de prueba (fracciones, matrices, sistemas, integrales, límites,
  química, vectores), vistas en LibreOffice: ninguna «¿» y todas correctas.
- 824 documentos reales de clase con 3.887 fórmulas: todas dan un LaTeX que
  temml acepta. Dos de los fallos de esta prueba están corregidos: los
  paréntesis que OpenOffice guardaba con códigos de su propia fuente y los
  números con espacio (120 000).

Que temml las acepte no prueba que las 3.887 digan lo mismo que el original:
eso se ha mirado a la vista solo en unos cuantos exámenes.

## Alternativas descartadas

- **Las fórmulas como imagen.** Se verían bien, pero no se podrían editar.
- **Escribir solo MathML.** Es lo que falla, según lo dicho arriba.
- **Traducir de LaTeX a StarMath directamente.** Obligaría a interpretar otra
  vez el LaTeX, cosa que temml ya hace.
- **Usar LibreOffice para convertir.** No existe en el navegador, y en la
  terminal obligaría a tenerlo instalado.

## Consecuencias

- No se ha probado en Word ni en Google Docs, que abren `.odt` por su cuenta.
- `\boxed` pierde el recuadro: StarMath no lo tiene.
- El diseño del documento no se conserva, como en las demás importaciones.
