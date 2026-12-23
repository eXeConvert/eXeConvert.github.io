# Changelog

Todos los cambios relevantes de este proyecto se documentan aquí.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.0.0/)
y el proyecto sigue [Versionado Semántico](https://semver.org/lang/es/).

Categorías usadas: **Añadido**, **Cambiado**, **Corregido**, **Eliminado**.

## [Unreleased]

## [0.12.0] - 2026-12-23

### Cambiado
- Portada de la web más sencilla: una sola zona para abrir el archivo, el
  formato de salida en botones con su icono, las opciones de páginas plegadas y
  un único botón cada vez, «Convertir» (antes «Previsualizar») y después
  «Guardar».
- Infografía con textos más cortos y letra más grande.
- Lo oculto en eXeLearning y lo reservado al profesorado ya no sale en los
  documentos si no se pide (ADR 0017).

### Corregido
- Un proyecto con el `content.xml` dañado da un error en la terminal, en lugar de
  un documento vacío.
- En `.docx`, los párrafos y las listas dentro de un elemento de lista salían
  seguidos en una sola línea.

### Añadido
- La web mira el archivo al abrirlo y avisa, antes de convertirlo, de lo que le
  falta y de cómo resolverlo: imágenes que no van dentro (`.lyx`, `.tex`,
  `.html`, `.md`), archivos de `\input`, imágenes en un formato no admitido,
  gráficos y SmartArt de Word, documentos sin estilos de título o con contraseña
  (ADR 0014).
- Las imágenes de un `.md` se incluyen: en la web, abriendo un `.zip` con el
  documento y sus imágenes; en la terminal, también desde la carpeta del `.md`.
- El `.md` se puede guardar en un `.zip` con sus imágenes. En la terminal, con
  una salida `.zip`: `execonvert tema.elpx tema.zip`.
- Ayuda «Qué necesita cada formato» en la web.
- Los archivos `.doc`, `.rtf`, `.tar.gz` o `.rar` se rechazan diciendo cómo
  convertirlos en uno que sí se lee.
- Aviso de las imágenes que faltan también al importar `.html` y `.md`, en la web y en
  la terminal.
- Imagen para redes, que sale también al compartir el enlace de la web.
- Las preguntas de los juegos, los cuestionarios y demás actividades de
  eXeLearning salen en `.docx`, `.odt`, `.pdf` y `.md` como ejercicios para
  hacer en papel, sin las respuestas. Se avisa de las que no se pueden pasar a
  un documento (ADR 0016).
- Opción para incluir lo oculto y lo reservado al profesorado: una casilla en la
  web, que aparece si el proyecto tiene algo así, y `--include-hidden` en la
  terminal (ADR 0017).
- Se abre un proyecto metido en una carpeta dentro del `.zip`, como el que
  descarga GitHub, o un `.zip` con un solo `.elpx` o `.elp` dentro.
- `execonvert inspect` lee también los `.elp` y marca las páginas ocultas.
- Prueba con los 94 proyectos de `elpx-test-corpus` y pruebas de mutación, de
  Ernesto Serrano (ADR 0015).

## [0.11.0] - 2026-12-23

### Añadido
- Documentos de LibreOffice (`.odt`) de entrada y de salida, en la web y en la
  terminal (ADR 0013). Las fórmulas salen como fórmulas de LibreOffice, que se
  pueden editar, y al importar pasan a LaTeX.
- Conversión directa de cualquier formato de entrada a `.docx`, `.odt`, `.md` o
  `.pdf`, sin guardar antes el `.elpx`: `execonvert informe.lyx informe.pdf`
  (ADR 0012). En la web se elige en «Convertir a», también al importar. El
  documento no lleva los títulos que eXeConvert pone al `.elpx` cuando el
  original no los tiene («Página 1», «Contenido», el nombre del archivo).

### Cambiado
- Si `execonvert update` encuentra una versión que npm todavía no ofrece, lo
  dice y pide probar más tarde. Antes salía el error de npm.

### Corregido
- Al exportar a Markdown, las tablas se perdían y en su lugar quedaba un código
  (`EXE_MD_TABLE_0…`).
- Las celdas combinadas se conservan al importar.
- Una página web sin `<head>` ya no repite su título como primer párrafo.
- En el PDF, las fracciones de apartados seguidos ya no se tocan.
- Si la web se ha actualizado mientras la página estaba abierta, al importar
  LaTeX o LyX pide recargarla. Antes salía un error en inglés del navegador.

## [0.10.1] - 2026-12-23

### Corregido
- Importación de LaTeX y LyX, probada con otro documento real (ADR 0011):
  - Las imágenes se encuentran aunque su ruta empiece por carpetas que ya no
    están (la del proyecto entero o la de otro ordenador) y, en un `.zip`,
    también solo por su nombre.
  - La web y la terminal avisan de las imágenes que no se han incluido. Con
    `--json`, en `missingImages`.
  - Los correos y las afiliaciones de los autores ya no quedan sueltos al
    principio: se quitan con el autor. En una carta o un currículum se
    conservan.
- La web pide «Previsualizar», que es como se llama el botón, en vez de
  «convertir», y al importar el botón de guardar pone «Guardar .elpx» desde el
  principio. Antes ponía «Guardar .docx» hasta previsualizar.

## [0.10.0] - 2026-12-23

### Añadido
- Importación de documentos de LyX: `.lyx`, o un `.zip` con el `.lyx` y sus
  imágenes, a `.elpx`, en la web y en la versión de terminal. Ya no hace falta
  exportarlos antes a LaTeX (ADR 0010).

### Corregido
- Importación de LaTeX, probada con un tema exportado desde LyX:
  - Entran las imágenes que están en una carpeta por encima del `.tex`
    (`../images/…`), las que tienen espacios en el nombre, como las escribe
    LyX, y, dentro de un `.zip` hecho en Windows, las que llevan tildes.
    También se leen así los archivos de `\input` de otra carpeta.
  - Los teoremas llevan su nombre («Ejemplo», «Ejercicio») cuando el documento
    lo da con una macro o con acentos de LaTeX. Antes salía
    `\protect\examplename`.
  - Los recuadros con párrafos dentro (`\fcolorbox`, `\fbox`, `framed`…) pasan
    a ser un bloque destacado de eXeLearning (ADR 0009). Antes se perdían.
  - Las medidas que se fijan en el texto (`\fboxsep 5pt`, `\parindent=0pt`) ya
    no aparecen como si fueran contenido.

### Cambiado
- El nombre del autor en el pie lleva a IES Bilateria.

## [0.9.0] - 2026-11-05

### Añadido
- La versión de terminal y los instaladores también importan PDF, con el mismo
  conversor que la web: `execonvert informe.pdf informe.elpx`. Las opciones
  del diálogo pasan a parámetros: `--pages 1-3,5`, `--keep-headers`,
  `--no-images`, `--ocr` y `--ocr-lang spa|cat|eng|glg|eus`. Los datos del
  idioma del OCR se descargan la primera vez (ADR 0008).

## [0.8.1] - 2026-11-05

### Corregido
- Al importar un PDF, las llamadas de nota al pie y los exponentes quedan
  pegados a su palabra y a la puntuación que los sigue («química¹.»). Antes
  salían separados por espacios. Viene del conversor de EdiMarkdown 3.5.4.
- La infografía de formatos tenía palabras sin tilde en castellano y en
  catalán («Exportacion», «version», «unico»…).

## [0.8.0] - 2026-11-05

### Añadido
- La web importa PDF: abre el conversor de EdiMarkdown, que deja elegir las
  páginas, quitar encabezados y pies repetidos, conservar las imágenes y
  aplicar OCR a las páginas escaneadas, con una vista previa antes de crear el
  proyecto. Se recupera el contenido, no el diseño; las notas al pie quedan al
  final de su sección. El conversor solo se descarga al abrir un PDF, y
  Tesseract.js, solo si se aplica el OCR (ADR 0007). La versión de terminal no
  importa PDF.

## [0.7.6] - 2026-10-30

### Eliminado
- La web y la página de la versión de terminal ya no cuentan las visitas: se
  retira el contador propio que enviaba a bilateria.org la dirección de la
  página y la de procedencia (ADR 0006). La versión de terminal nunca lo usó.
  El aviso «Privacidad» del pie explica ahora qué hace de verdad cada página.

## [0.7.5] - 2026-10-30

### Corregido
- Con Node 26, cada orden de la versión de npm empezaba con un aviso técnico
  en inglés («ExperimentalWarning: localStorage is not available…»). Lo
  provocaban las bibliotecas `docx` y `pdfmake` al cargarse; ahora no sale.

## [0.7.4] - 2026-10-30

### Añadido
- Tema oscuro en la web, la infografía y la página de la versión de terminal:
  sigue al del dispositivo y un botón en la cabecera lo cambia a mano. La
  elección se recuerda en el navegador. La vista previa del documento convertido
  y la imagen PNG de la infografía siguen en claro, porque son el resultado.

### Cambiado
- El instalador de Windows habla el idioma de Windows: castellano, catalán,
  gallego, euskera o, en cualquier otro, inglés, como hasta ahora. El gallego y
  el euskera son traducciones de usuarios de Inno Setup, el programa que crea el
  instalador.
- Al cargar en la web un `.zip` con un sitio entero, el aviso dice cuántas
  páginas tiene y que la tabla de títulos se aplica dentro de cada página.
- El icono «eXeConvert CLI» del menú Inicio de Windows abre una ventana de
  órdenes con la ayuda, que se queda abierta para escribir. Antes abría una
  ventana que se cerraba antes de poder leerla. Lo mismo pasaba al buscar
  «execonvert» en el menú Inicio: ahora la ayuda espera a que se pulse una
  tecla.
- La última pantalla del instalador de Windows explica cómo usar el programa,
  en lugar de remitir a «los iconos instalados».
- La versión de npm pide Node.js 22.12 o posterior, por el cambio de Puppeteer
  (ADR 0005).

### Corregido
- Con Node 26, la versión de npm no podía hacer PDF: el navegador que descarga
  al instalarse quedaba a medio descomprimir, sin ningún aviso. Ahora usa
  Puppeteer 25, que lo descomprime entero (ADR 0005).
- En Windows, la versión de terminal hablaba siempre inglés. Ahora usa el idioma
  del sistema (castellano, catalán o inglés).
- El primer PDF después de instalar podía fallar en Windows por agotar el
  tiempo de espera mientras se abría el navegador. Ahora espera hasta dos
  minutos.
- La página de la versión de terminal avisa de que en Windows las órdenes de npm
  se escriben en el Símbolo del sistema: PowerShell las bloquea si no tiene
  permitido ejecutar scripts.

## [0.7.3] - 2026-10-29

### Corregido
- El AppImage no arrancaba en un Ubuntu 22.04 o 24.04 recién instalado: pedía
  `libfuse2`, que ya no viene de serie, con un aviso técnico en inglés. Ahora se
  construye con el `appimagetool` actual, que no la necesita.
- El paquete `.deb` no declaraba las bibliotecas que necesita su navegador
  para crear los PDF; en un sistema mínimo el PDF fallaba con un error del
  cargador de bibliotecas. Ahora el sistema las instala solo. Probado en
  Debian 12 y Ubuntu 22.04 y 24.04.
- Si aun así faltan, el error dice en palabras normales qué pasa y qué hacer,
  en castellano, catalán o inglés; el detalle técnico sale solo con
  `EXECONVERT_DEBUG=1`.
- La instalación con npm descargaba dos navegadores (636 MB) y solo se usa uno;
  ahora baja el que hace falta (377 MB).
- «Preparando las imágenes…» ya no aparece al convertir un documento sin
  imágenes.

## [0.7.2] - 2026-10-29

### Corregido
- Al importar un sitio que no marca su menú con `<nav>`, como los de MkDocs,
  las páginas salían sin el orden ni los nombres del menú, cada una con una
  subpágina para su `<h1>`, con el índice lateral como contenido y con el icono
  de enlace permanente en los títulos. Ahora el menú puede ser también una
  lista de enlaces a las páginas del sitio, solo se importa el contenido
  marcado como principal (`<main>`), el `<h1>` con que empieza cada página es
  su título y los enlaces permanentes se quitan. Probado con la web de MkDocs
  descargada con `wget`. Detalle en `adr/0004`.

## [0.7.1] - 2026-10-29

### Corregido
- Al importar un sitio de Google Sites, cada página salía dos veces: una con
  el nombre del sitio de la cabecera y, dentro, otra con el título de la
  página. La cabecera que lleva el menú del sitio ya no se importa, y el
  primer `<h1>` que repite el título de la página es ese título, no una
  subpágina. Probado con un Google Sites real de 27 páginas.

## [0.7.0] - 2026-10-29

### Añadido
- Un `.zip` con un sitio web entero, como el que exporta Google Takeout de un
  Google Sites, se importa como un solo proyecto: cada página del sitio es una
  página de eXeLearning, en el orden y con la jerarquía de su menú, y los
  enlaces entre ellas siguen funcionando. Entran las páginas que se alcanzan
  desde la principal; un `.html` suelto al que no lleva ningún enlace, no.
  Detalle en `adr/0003`.

### Cambiado
- Runtime embebido de eXeLearning actualizado de **v4.0.5** a **v4.0.6**;
  comprobadas las conversiones de la CLI y la vista previa web. Trae los
  estilos oficiales nuevos Cedec, eTwinning, INTEF y Kids, y las correcciones
  de esa versión, como las fórmulas en línea que se cortaban en el primer `=` o
  `+`. Los proyectos de versiones anteriores se siguen convirtiendo igual.

## [0.6.4] - 2026-10-29

### Corregido
- Las imágenes de un documento importado (`.docx`, `.md`, `.html` o `.tex`)
  llegaban al `.elpx` incrustadas en el texto, repetidas en la vista previa y a
  tamaño original: una página de Google Sites con dos fotos daba un proyecto de
  16,5 MB. Ahora son archivos de `content/resources`, como los guarda
  eXeLearning, y las JPEG, PNG y WebP de más de 1920 px de lado se reducen a
  esa medida; la misma página queda en 2,4 MB. Las animadas, las SVG y las
  JPEG en CMYK no se tocan. Detalle en `adr/0002`.
- La página que recoge el contenido anterior al primer encabezado de un
  `.html` se llamaba «Página 1»; ahora toma el título de la página web.
- Los enlaces a otras páginas del sitio, a anclas de la misma página o al
  índice de un `.docx` llevaban a ninguna parte dentro del proyecto. Ahora se
  quitan y queda su texto; los enlaces a direcciones completas se mantienen.

## [0.6.3] - 2026-09-18

### Cambiado
- Runtime embebido de eXeLearning actualizado de **v4.0.3** a **v4.0.5**;
  comprobadas las conversiones de la CLI y la vista previa web. Incluye la
  nueva plantilla oficial `educablue` y las fuentes de las plantillas en
  `.woff2`. La compatibilidad con proyectos anteriores no cambia: los `.elp`
  de la rama 2.x y los `.elpx` de cualquier 4.0.x se siguen convirtiendo con
  el motor oficial.
- `npm run sync:exe` admite los dos formatos de paquete estático. Hasta la
  4.0.3 la release traía los bundles en `.zip`; desde la 4.0.5 solo viaja
  `bundles/manifest.json` y los `.zip` se reconstruyen a partir de él con
  `scripts/build-bundles-from-manifest.mjs`, con idéntica estructura interna.
  Así se puede seguir sincronizando una versión anterior sin cambiar nada del
  código de conversión. La reconstrucción necesita el comando `zip`.

### Añadido
- Las decisiones técnicas que condicionan el trabajo futuro se registran en
  `adr/`, con su contexto, las alternativas descartadas y las consecuencias.


## [0.6.2] - 2026-09-13

### Corregido
- Al importar un `.html`, las fórmulas escritas con `$...$` y `$$...$$` (como
  en las páginas preparadas para MathJax) llegaban al `.elpx` con los dólares,
  que eXeLearning no reconoce como fórmulas. Ahora se convierten en `\(...\)` y
  `\[...\]`, igual que ya ocurría al importar `.md` y `.tex`. Se aplican las
  mismas reglas que en Markdown para no confundir una fórmula con un precio
  («5$ y 10$», «$5 y $10»), `\$` se lee como un dólar literal y no se toca el
  contenido de `<pre>` ni `<code>`.

### Cambiado
- La infografía incluye `.elpx` también entre las entradas, como origen de las
  exportaciones a Word, Markdown y PDF.

## [0.6.1] - 2026-09-13

### Corregido
- Instalar o actualizar eXeConvert con npm mostraba
  `npm warn deprecated @xmldom/xmldom@0.9.10`. Venía de `mathjax-full`, que
  arrastra `speech-rule-engine` con una versión fija y obsoleta de xmldom, para
  una función de accesibilidad que eXeConvert no usa. Las fórmulas de los PDF
  se generan ahora con el paquete `mathjax`, la misma versión 3.2 ya compilada y
  sin dependencias: el aviso desaparece y los PDF salen idénticos, píxel a
  píxel.

### Cambiado
- La infografía de la web une cada formato con el bloque central mediante
  conectores dibujados según la posición real de las tarjetas, en lugar de
  flechas sueltas que, con cinco entradas y tres salidas, apuntaban al vacío.
  Incluye `.elpx` entre las salidas (y deja de repetirlo en el bloque central),
  y la captura PNG sale siempre con la maqueta completa aunque se descargue
  desde un móvil.

## [0.6.0] - 2026-09-13

### Añadido
- Importación de `.html` y `.htm` a `.elpx`, en la web y en la CLI, con las
  mismas opciones de estructura que `.docx` y `.md`:
  - Desenvuelve los contenedores de la página (`div`, `section`, `main`…) para
    que sus encabezados se conviertan en páginas e iDevices, y descarta menús,
    scripts y formularios.
  - Recupera en LaTeX las fórmulas que la página ya mostraba con MathJax 2 o 3,
    KaTeX o MathML, en lugar de quedarse con los glifos dibujados.
  - Incrusta las imágenes locales: las que están junto al `.html` en la CLI, o
    las que van dentro de un `.zip`. Solo se leen imágenes; una página no puede
    meter en el proyecto otro archivo del disco nombrándolo en un `<img>`.
  - Respeta la codificación declarada en `<meta charset>` y toma el título del
    recurso de `<title>` cuando no hay otro.
- Importación de documentos LaTeX (`.tex`) a `.elpx`, en la web y en la CLI,
  con las mismas opciones de estructura:
  - Las fórmulas pasan tal cual, sin traducir, porque eXeLearning las muestra
    con MathJax: `$...$`, `\(...\)`, `\[...\]`, `$$...$$` y los entornos
    `equation`, `align`, `gather`, `multline`, `eqnarray`… siguen siendo
    editables. Las ecuaciones numeradas conservan su número.
  - `\part`, `\chapter`, `\section` y siguientes se convierten en páginas e
    iDevices según su nivel real en el documento; `\title` da nombre al
    recurso.
  - Listas, tablas, figuras y tablas con pie numerado, teoremas declarados con
    `\newtheorem` (con su numeración y título), demostraciones, notas al pie,
    referencias cruzadas (`\ref`, `\eqref`) resueltas con su número, enlaces,
    código literal, citas, acentos al estilo `\'a` y ligaduras tipográficas
    como `---` (raya) o las comillas de LaTeX. Los rótulos «Figura», «Tabla»
    o «Demostración» siguen el idioma de babel.
  - Se expanden las macros propias (`\newcommand`, `\def`,
    `\DeclareMathOperator`), también dentro de las fórmulas.
  - Se leen los archivos de `\input`, `\include` y `\subfile` y las imágenes
    de `\includegraphics` (con `\graphicspath`): desde la carpeta del `.tex`
    en la CLI, o desde un `.zip` con el proyecto completo, como el que descarga
    Overleaf. Solo se leen archivos `.tex` e imágenes.
  - Las presentaciones Beamer se importan con cada diapositiva como iDevice,
    bajo la página de su sección.
  - Lo que no tiene conversión conserva su texto, y se avisa de qué comandos y
    entornos eran (en la CLI, también en la salida `--json`).
  - En la web, el intérprete de LaTeX solo se descarga al importar un `.tex`.
- Un `.zip` se identifica por su contenido: proyecto `.elpx`, proyecto `.elp`,
  proyecto LaTeX o página web con sus imágenes.

## [0.5.7] - 2026-09-13

### Corregido
- Al importar un `.md`, las fórmulas escritas con `\(...\)` y `\[...\]` se
  perdían: Markdown lee `\(`, `\)`, `\[` y `\]` como signos escapados y quita
  la barra, así que llegaban al `.elpx` como texto entre paréntesis o
  corchetes. Ahora se reconocen igual que `$...$` y `$$...$$`, tanto en su
  propia línea como en mitad de un párrafo.
- Una fórmula en bloque escrita en mitad de un párrafo (`$$...$$` o
  `\[...\]`) hacía desaparecer el texto que la seguía en ese párrafo.

## [0.5.6] - 2026-09-05

### Corregido
- La prima de las derivadas se anidaba un nivel en cada conversión de ida y
  vuelta: `f^{'}` se convertía en `f^{^{'}}`, y repitiendo el ciclo seguía
  acumulando capas. La causa es que temml escribe la prima como un superíndice
  sobre una base vacía, que al volver de MathML se traducía literalmente. Solo
  se colapsa esa forma: un superíndice doble real, que sí tiene base, no se
  toca.
- Las dependencias del repositorio estaban ancladas a versiones anteriores a
  las que instalaba cualquier usuario del paquete (`mathml-to-latex` 1.5.0
  frente a 1.8.0), de modo que las pruebas no ejercitaban el mismo código que
  se ejecuta al usarlo. Con ambas al día, un proyecto con 22 fórmulas
  sobrevive tres ciclos `.elpx → .docx → .elpx` sin una sola diferencia.

## [0.5.5] - 2026-09-05

### Añadido
- `execonvert inspect` muestra la versión de eXeLearning con la que se creó el
  proyecto, y la incluye en su salida `--json` como `exeVersion`.
- Aviso al convertir un `.elpx` creado con una versión de eXeLearning más
  reciente que la que incorpora eXeConvert: la conversión sigue adelante, pero
  puede no reconocer los elementos nuevos. Los proyectos de versiones iguales o
  anteriores no muestran nada, porque funcionan.

### Corregido
- Los `.elpx` generados declaraban `exe_version` 3.0, un valor heredado de la
  plantilla, cuando el runtime incorporado es el 4.0.3. Ahora declaran la
  versión real, que es la que escribe eXeLearning en sus propios archivos. El
  campo es informativo: nada en el runtime lo usa para tomar decisiones.

## [0.5.4] - 2026-09-05

### Corregido
- Una opción mal escrita con un solo guion (por ejemplo `-o salida.elpx`) se
  tomaba como si fuera un archivo de entrada y se descartaba sin decir nada,
  mientras la conversión escribía en su destino por defecto. Si allí ya había un
  archivo con ese nombre, se sobrescribía sin aviso. Ahora se rechaza como
  opción desconocida. Para elegir la salida siguen estando
  `execonvert <entrada> <salida>` y `--out-dir`.
- Los archivos de entrada que se descartan por no admitir la conversión pedida
  se anuncian por la salida de errores en lugar de desaparecer en silencio.

## [0.5.3] - 2026-09-05

### Corregido
- Los `.elpx` generados desde `.docx` y `.md` se escribían sin comprimir, de
  modo que ocupaban unas cuatro veces más de lo debido: un proyecto que
  eXeLearning guarda en 2,4 MB salía de 10,3 MB. El empaquetado usa ahora el
  mismo nivel de compresión habitual del formato, sin coste apreciable de
  tiempo. Los archivos anteriores siguen abriéndose con normalidad.

## [0.5.2] - 2026-09-05

### Corregido
- Las fórmulas de los `.docx` se perdían al convertir desde la línea de órdenes:
  el documento se recorría buscando los nodos `m:oMath` por espacio de nombres,
  algo que el navegador resuelve pero linkedom —el DOM que usa la CLI— no, de
  modo que no encontraba ninguna y las fórmulas desaparecían sin aviso. Ahora la
  búsqueda funciona en ambos entornos y el fragmento OMML se reinterpreta con
  `@xmldom/xmldom` antes de convertirlo, que es lo que el conversor entiende.
  La versión web no estaba afectada. Se añade una prueba de regresión
  (`npm run test:docx`) que comprueba que una fórmula llega a `content.xml`
  convertida en LaTeX.

## [0.5.1] - 2026-09-05

### Cambiado
- La conversión de fórmulas OMML de `.docx` ya no depende del paquete
  `omml2mathml`, abandonado desde 2017. Se incorpora una copia en
  `src/vendor/omml2mathml/` (Apache-2.0) cuya única modificación funcional es
  crear el documento de salida con `@xmldom/xmldom` en lugar de `get-dom`.
  Con ello desaparecen del árbol `jsdom@9`, `request`, `har-validator`, `abab`,
  `uuid@3`, `content-type-parser` y `whatwg-encoding`: instalar el paquete pasa
  de mostrar siete avisos de dependencias obsoletas a uno solo, y las alertas de
  seguridad en dependencias de producción bajan de 15 a 7, sin ninguna crítica.
  La conversión se ha comprobado contra los 178 casos de prueba del proyecto
  original.

## [0.5.0] - 2026-09-05

### Añadido
- Comprobación diaria de actualizaciones de eXeConvert en la CLI interactiva,
  desactivable mediante `--no-update-check` o `EXECONVERT_NO_UPDATE_CHECK=1`.
  No interfiere con tuberías, CI, JSON ni conversiones sin conexión.
- `execonvert update --check` y `execonvert update`: consulta de versiones,
  actualización mediante npm o descarga verificada de instaladores nativos.
- Identificación del canal de instalación y de la arquitectura en los paquetes
  nativos, con nombres explícitos de arquitectura para macOS y Windows.
- Comprobación semanal de nuevas versiones de eXeLearning en GitHub Actions:
  prueba las conversiones y genera un parche para revisión, sin publicarlo.
- Pruebas del actualizador y de las conversiones de CLI y navegador con un
  proyecto sintético que incluye páginas, imagen, fórmulas y traducciones.

### Cambiado
- Runtime embebido de eXeLearning actualizado de **v4.0.1** a **v4.0.3**,
  incluidos los importadores, exportadores, temas, iDevices y traducciones
  compartidos por la web y la CLI.

## [0.4.2] - 2026-06-25

### Corregido
- `CLI_VERSION` ya no está hardcodeado: el script de build lo inyecta desde
  `package.json` al compilar, por lo que versión del binario y versión del
  paquete npm siempre coinciden sin intervención manual.

## [0.4.1] - 2026-06-25

### Corregido
- La versión reportada por `execonvert --version` mostraba `0.3.1` en lugar de `0.4.0`
  porque `CLI_VERSION` estaba hardcodeado en el fuente y no se actualizó en el bump anterior.

## [0.4.0] - 2026-06-25

### Añadido
- Script `scripts/sync-exe-bundles.sh` y comando `npm run sync:exe` para
  actualizar el runtime embebido de eXeLearning (`app/public/exelearning/`)
  desde la última release estable, registrando versión, tag y commit en
  `app/public/exelearning/runtime-source.json`. Una sola fuente cubre web y
  escritorio, porque el build de la CLI copia `app/public/` tal cual.
- Este `CHANGELOG.md`, incluido también en el paquete npm distribuible.
- Soporte de traducciones (i18n) en la conversión legacy `.elp → .elpx`: el
  fetcher implementa `fetchI18nFile` y `fetchI18nTranslations` (que el exporter
  4.0.1 exige) y el sync trae los archivos i18n de eXeLearning (plantilla + 11
  idiomas). Las etiquetas de navegación y el `common_i18n.js` del proyecto salen
  en el idioma del contenido.

### Cambiado
- Runtime embebido de eXeLearning actualizado a **v4.0.1**. El paquete de temas
  pasa de incluir solo `base` a incluir los 6 oficiales (`base`, `flux`, `neo`,
  `nova`, `universal`, `zen`), lo que habilita la conversión de proyectos con
  cualquiera de esos temas.

### Corregido
- La conversión `.elp → .elpx` dejaba de funcionar con el runtime 4.0.1
  (`this.fetcher.fetchI18nTranslations is not a function`); ahora el fetcher
  implementa los métodos i18n requeridos.

## [0.3.1] - 2026-05-12

### Corregido
- La CLI expande patrones glob internamente para compatibilidad con Windows.

### Cambiado
- Documentación de la página CLI: explicación de los formatos soportados.

## [0.3.0] - 2026-05-12

### Añadido
- Conversión por lotes en la CLI con `--to` y `--out-dir`.

## [0.2.2] - 2026-04-02

### Añadido
- Analítica de visitas dedicada para la CLI.

## [0.2.1] - 2026-04-02

### Cambiado
- Ajustes en la cabecera y los enlaces de la página de la CLI.

## [0.2.0] - 2026-04-02

### Añadido
- Línea de comandos (`execonvert`) para automatizar conversiones, con paquetes
  nativos (`.deb`, AppImage, `.exe`, `.pkg`) generados por GitHub Actions.

## [0.1.0] - 2026-04-01

### Añadido
- Primera versión estable. Conversor estático en navegador y CLI entre `.elp`,
  `.elpx`, `.docx`, `.md` y `.pdf`, usando los bundles de importación y
  exportación de eXeLearning. Exportación PDF con MathJax en SVG.
- Contador de visitas propio para la versión web.

---

Las versiones beta previas (`v0.1.0-beta.*`) y el detalle fino de cada cambio
están en el historial de git. Las entradas anteriores a *Unreleased* se
reconstruyeron a partir de los tags y mensajes de commit existentes.
