# eXeConvert

Conversor estático en navegador para transformar proyectos de eXeLearning y convertir entre `.elp`, `.elpx`, `.docx`, `.odt`, `.md` y `.pdf`, e importar `.html`, `.tex` y `.lyx`, sin salir del navegador.

## Qué hace ahora

- Lee directamente en el navegador archivos `.elp`, `.elpx`, `.docx`, `.odt`, `.md`, `.html`, `.tex`, `.lyx`, `.pdf` y `.zip` (página web, documento Markdown, o proyecto LaTeX o LyX, con sus imágenes).
- Convierte proyectos legacy `.elp` a `.elpx` usando el pipeline de importación/exportación de eXeLearning.
- Analiza `content.xml` de proyectos `.elpx` modernos y permite seleccionar páginas antes de exportar.
- Reconstruye una versión HTML estable del contenido para previsualización y exportación.
- Exporta `.elpx` a `.docx`, `.odt`, `.md` o `.pdf`. El `.md` puede ir sin imágenes, con ellas dentro o en un `.zip` con el `.md` y las imágenes en `img/`.
- Convierte directamente cualquier formato de entrada a cualquiera de esos cuatro, sin guardar antes el `.elpx` ([ADR 0012](adr/0012-de-cualquier-formato-a-cualquier-otro.md)).
- En los `.odt`, las fórmulas son fórmulas de LibreOffice, que se pueden editar, tanto al exportar como al importar ([ADR 0013](adr/0013-odt-con-las-formulas-en-starmath.md)).
- Las preguntas de los juegos, los cuestionarios y demás actividades salen como ejercicios para hacer en papel, sin las respuestas; se avisa de las que solo funcionan en pantalla ([ADR 0016](adr/0016-actividades-como-ejercicios-en-papel.md)).
- Lo oculto y lo reservado al profesorado se queda fuera si no se pide ([ADR 0017](adr/0017-lo-oculto-fuera-salvo-que-se-pida.md)).
- En CLI y paquetes nativos, la exportación `.pdf` usa Puppeteer con navegador embebido y MathJax en SVG para mantener fórmulas vectoriales.
- Importa `.docx`, `.odt`, `.md`, `.html`, `.tex`, `.lyx` y `.pdf` a `.elpx`.
- Al importar un PDF en la web se abre el conversor de [EdiMarkdown](https://edimarkdown.github.io/): se eligen las páginas, se quitan los encabezados y pies repetidos, se conservan las imágenes y, si hay páginas escaneadas, se puede aplicar OCR; una vista previa enseña el resultado antes de crear el proyecto. Se recupera el contenido (texto, títulos, listas, tablas con líneas, imágenes y notas al pie), no el diseño. Las notas quedan al final de la sección que las cita. El conversor (unos 34 MB) solo se descarga al abrir un PDF ([ADR 0007](adr/0007-importar-pdf-con-el-conversor-de-edimarkdown.md)). La versión de terminal usa el mismo conversor, con las opciones como parámetros: `--pages 1-3,5`, `--keep-headers`, `--no-images`, `--ocr` y `--ocr-lang spa|cat|eng|glg|eus`; los datos del idioma del OCR se descargan la primera vez ([ADR 0008](adr/0008-importar-pdf-tambien-en-la-version-de-terminal.md)).
- Al importar HTML, desenvuelve los contenedores de la página (`div`, `section`, `main`…), descarta menús y scripts, y recoge las imágenes locales: las que están junto al `.html` en la CLI, o las que van dentro del `.zip`. La página que reúne el contenido anterior al primer encabezado toma el título de la página web. Los enlaces que no llevan a una dirección completa (otras páginas del sitio, anclas) se quitan y queda su texto. Recupera en LaTeX las fórmulas ya mostradas con MathJax 2 o 3, KaTeX o MathML.
- Al importar LaTeX, las fórmulas pasan tal cual, porque eXeLearning las muestra con MathJax: `$...$`, `\[...\]` y los entornos `equation`, `align`, `gather`… se conservan editables. Se convierten secciones y capítulos en páginas e iDevices, listas, tablas, figuras con pie, teoremas declarados con `\newtheorem`, notas al pie, referencias cruzadas con su numeración, enlaces, código literal, acentos al estilo `\'a` y diapositivas de Beamer. Las macros propias (`\newcommand`, `\def`, `\DeclareMathOperator`) se expanden, y se leen los archivos de `\input`/`\include` y las imágenes de `\includegraphics`: desde la carpeta del `.tex` en la CLI, o desde un `.zip` con el proyecto completo (como el que descarga Overleaf). Lo que no tiene conversión conserva su texto y se avisa. Los recuadros pasan a bloque destacado de eXeLearning ([ADR 0009](adr/0009-recuadros-de-latex-como-bloque-destacado.md)).
- Al importar LyX se lee el propio `.lyx`, sin tener LyX instalado ni exportar antes, con el mismo resultado que un `.tex` ([ADR 0010](adr/0010-leer-lyx-pasandolo-a-latex.md)): fórmulas, listas, tablas, figuras, teoremas con su nombre, recuadros, notas al pie y referencias cruzadas. Las notas de LyX y las ramas desactivadas no se importan. Las imágenes y los documentos hijos se leen desde la carpeta del `.lyx` en la CLI, o desde un `.zip` con el `.lyx` y sus carpetas, como el que hace LyX en Windows con Archivo → Exportar → Archivo LyX (zip). En Linux y en Mac esa opción crea un `.tar.gz`, que hay que descomprimir y volver a comprimir en `.zip`.
- Al importar Markdown, incluye las imágenes locales: las que están junto al `.md` en la CLI, o las que van dentro del `.zip`. De un `.zip` con varios `.md` se convierte uno, y se avisa de los demás.
- La web mira el archivo al abrirlo y avisa de lo que le falta antes de convertirlo ([ADR 0014](adr/0014-avisar-al-abrir-de-lo-que-le-falta-al-archivo.md)).
- Un `.zip` se identifica por su contenido: proyecto `.elpx`, proyecto `.elp`, proyecto LaTeX o LyX, página web o documento Markdown.
- Un `.zip` con varias páginas enlazadas entre sí, como el que exporta Google Takeout de un Google Sites, se importa como un sitio entero: una página de eXeLearning por cada una, con el orden y la jerarquía del menú y los enlaces entre ellas ([ADR 0003](adr/0003-importar-un-sitio-entero.md)).
- En todas las importaciones, las imágenes pasan a ser archivos de `content/resources`, como los guarda eXeLearning, y las JPEG, PNG y WebP de más de 1920 px de lado se reducen a esa medida ([ADR 0002](adr/0002-imagenes-importadas-como-recursos.md)).

## Qué no hace todavía

- No intenta reproducir toda la lógica visual de `singlepage`; genera una versión estable orientada a exportación y previsualización.
- La exportación a `.docx` genera un documento nativo simplificado, priorizando compatibilidad con LibreOffice y Word frente a la fidelidad visual absoluta.
- La conversión depende de la estructura semántica disponible en el proyecto o documento de origen; algunos iDevices, estilos complejos o comportamientos interactivos pueden degradarse a una representación más simple.

## Desarrollo

```bash
npm install
npm run dev
```

La aplicación queda disponible en `http://localhost:3007`.

## CLI

También hay una interfaz de línea de comandos para automatizar conversiones desde terminal o desde otros programas.

En desarrollo:

```bash
npm run cli -- archivo-entrada archivo-salida
npm run cli -- inspect archivo.elpx
```

Para generar la CLI distribuible:

```bash
npm run build:cli
```

Instalación para usuarios técnicos:

```bash
npm install -g execonvert
```

o sin instalar globalmente:

```bash
npx execonvert archivo-entrada archivo-salida
```

El comando instalado siempre es `execonvert`.

Distribución para usuarios normales:

- Linux Debian/Ubuntu/MX: paquete `.deb`
- Linux genérico: `AppImage`
- Windows: instalador `.exe`
- macOS: instalador `.pkg`

Esos paquetes se generan en GitHub Actions y se adjuntan a cada release de GitHub.

Ejemplos:

```bash
npm run cli -- apuntes.md apuntes.elpx --h1 resource-title --h2 subpage --h3 idevice
npm run cli -- proyecto.elpx proyecto.docx
npm run cli -- legacy.elp legacy.elpx
npm run cli -- legacy.elp legacy.pdf
npm run cli -- proyecto.elpx resumen.md --pages 1,2.1
npm run cli -- pagina.html pagina.elpx --h1 resource-title --h2 subpage
npm run cli -- apuntes.tex apuntes.elpx
npm run cli -- apuntes.lyx apuntes.elpx
npm run cli -- apuntes.lyx apuntes.pdf
npm run cli -- apuntes.docx apuntes.zip   # .md con sus imágenes
npm run cli -- examen.odt examen.elpx
npm run cli -- proyecto-overleaf.zip apuntes.elpx
npm run cli -- informe.pdf informe.elpx --pages 1-10 --ocr
npm run cli -- inspect proyecto.elpx --json
```

Opciones principales:

- `inspect <archivo.elpx>`: muestra la estructura de páginas de un `.elpx` o un `.elp`, con las ocultas marcadas.
- `--json`: salida pensada para scripts.
- `--pages 1,2.1`: exporta solo esas páginas de un `.elpx`.
- `--page-id <id>` / `--page-ids a,b,c`: selección por IDs internos.
- `--include-hidden`: exporta también lo oculto y lo reservado al profesorado.
- `--h1`, `--h2`, `--h3`, `--h4`: controlan cómo se interpreta la estructura al importar `.docx`, `.odt`, `.md`, `.html`, `.tex`, `.lyx` o `.pdf`. Si el resultado no es un `.elpx`, solo cambia el nivel de los títulos.
- `--pages 1-3,5` (en un `.pdf`), `--keep-headers`, `--no-images`, `--ocr`, `--ocr-lang <código>`: opciones de la importación de PDF.

Valores admitidos para la estructura de importación:

- `--h1`: `page` | `resource-title`
- `--h2`, `--h3`, `--h4`: `idevice` | `subpage`

Estado actual de la CLI:

- entradas: `.elp`, `.elpx`, `.docx`, `.odt`, `.md`/`.txt`, `.html`/`.htm`, `.tex`, `.lyx`, `.pdf` y `.zip` (página web, documento Markdown, proyecto LaTeX o LyX, o proyecto de eXeLearning)
- salidas: `.elpx`, `.docx`, `.odt`, `.md`, `.pdf` y `.zip` (el `.md` con sus imágenes)
- cualquier entrada se convierte a cualquier salida, salvo a su mismo formato

## Actualizaciones de la CLI

La CLI comprueba nuevas versiones estables de **eXeConvert** en GitHub como
máximo una vez al día cuando se usa en una terminal interactiva. El aviso sale
por `stderr`. No comprueba automáticamente en tuberías, CI, con `--json`, ni al
pedir ayuda o la versión. Los errores de red no afectan a las conversiones y
la consulta se cancela cuando termina la operación.

```bash
execonvert update --check                 # Consultar sin descargar
execonvert update --check --json          # Resultado estructurado
execonvert update                        # Actualizar npm o descargar el instalador
execonvert update --out-dir ./descargas   # Elegir carpeta para instaladores
```

- **npm:** instala la versión estable anunciada en GitHub usando npm, en el
  ámbito global o en el proyecto local donde está instalada esta copia. En un
  proyecto local, npm puede actualizar `package.json` y el archivo de bloqueo.
  Si npm todavía no tiene esa versión o faltan permisos, muestra el error.
- **Debian, Windows y macOS:** descarga el instalador de su canal y arquitectura
  y muestra dónde está para instalarlo mediante el sistema. No pide privilegios
  ni ejecuta automáticamente el instalador.
- **AppImage:** descarga la nueva versión, le da permiso de ejecución y conserva
  la anterior. Hay que usar el nuevo archivo o actualizar el enlace habitual.
- **Repositorio de desarrollo:** muestra la versión disponible; la actualización
  del código se hace mediante Git y una nueva compilación.

Las descargas de instaladores comprueban tamaño y SHA-256 antes de guardarse con
su nombre definitivo. Si la publicación aún no tiene un instalador compatible,
se muestra un aviso. Las nuevas publicaciones identifican la arquitectura en
los paquetes de macOS y Windows. Los antiguos `.pkg` sin arquitectura explícita
se descargan manualmente desde la página de versiones.

Por defecto, los instaladores se guardan en la caché del usuario, bajo
`execonvert/downloads/<versión>`. El estado de la consulta diaria se guarda en
`execonvert/update-check.json` dentro de `$XDG_CACHE_HOME` o `~/.cache` en Linux,
`~/Library/Caches` en macOS y `%LOCALAPPDATA%` en Windows.

Para desactivar las consultas automáticas en una ejecución:

```bash
execonvert proyecto.elpx proyecto.md --no-update-check
```

Para desactivarlas de forma persistente, configura la variable de entorno
`EXECONVERT_NO_UPDATE_CHECK=1`. La consulta explícita `update --check` sigue
funcionando. La consulta solo solicita metadatos públicos de versiones;
no envía los documentos del usuario.

## Compatibilidad con nuevas versiones de eXeLearning

El comando `update` conserva la combinación de eXeConvert y eXeLearning probada
en cada publicación. Los componentes de eXeLearning se actualizan en el
repositorio mediante `npm run sync:exe`.

Los proyectos hechos con versiones anteriores se siguen convirtiendo: eXeConvert
usa el motor oficial de eXeLearning, que mantiene la compatibilidad hacia atrás,
tanto con los `.elp` de la rama 2.x como con los `.elpx` de cualquier 4.0.x. El
aviso sobre versiones aparece en el caso contrario, cuando un proyecto procede de
una versión más reciente que el motor incorporado y puede traer elementos que
este código todavía no conoce.

Desde la 4.0.5, el paquete estático oficial ya no publica los bundles como
archivos `.zip`, solo su `bundles/manifest.json`. El porqué de esta decisión,
con las alternativas que se descartaron, está en
[`adr/0001-bundles-desde-el-manifest.md`](./adr/0001-bundles-desde-el-manifest.md). `npm run sync:exe` admite los
dos formatos: cuando faltan los `.zip`, los reconstruye desde ese manifest con
`scripts/build-bundles-from-manifest.mjs`, con la misma estructura interna que
antes, de modo que también puede sincronizarse una versión anterior. La
reconstrucción necesita el comando `zip`.

El workflow **Check eXeLearning compatibility** comprueba cada lunes a las
06:25 UTC si hay una versión estable nueva; también se puede lanzar manualmente.
Cuando la encuentra, sincroniza los componentes, comprueba los tipos, ejecuta
las pruebas del actualizador, compila web y CLI y prueba las conversiones.
Si todo pasa, adjunta un artefacto `tested-exelearning-update` con un parche
binario y la procedencia del runtime. El parche se revisa y aplica con
`git apply exelearning-update.patch` sobre la revisión usada por el workflow.
No hace push, no crea releases y no publica cambios automáticamente.

Las pruebas usan un `.elp` sintético con dos páginas, una imagen, fórmulas LaTeX
y contenido en español. Comprueban `.elp → .elpx`, las exportaciones a Markdown,
DOCX y PDF, la reimportación de Markdown/DOCX, la importación de HTML y LaTeX y la
vista previa web en Chromium, incluida la importación de `.zip` con una página web
o un proyecto LaTeX.
Para ejecutarlas localmente:

```bash
npm run test:updates
npm run build:all
npm run test:cli
npm run test:runtime
```

El workflow **Test CLI and conversions** ejecuta las pruebas del actualizador
en Linux, Windows y macOS; las conversiones y el navegador se comprueban en Linux.

Hay dos pruebas más, explicadas en el [ADR 0015](adr/0015-corpus-de-elpx-y-pruebas-de-mutacion.md):

```bash
npm run test:corpus     # convierte los proyectos de ../elpx-test-corpus (o ELPX_CORPUS)
npm run test:mutation   # pruebas de mutación; el informe queda en reports/mutation/mutation.html
```

La primera necesita `npm run build:cli` y una copia de
[elpx-test-corpus](https://github.com/ateeducacion/elpx-test-corpus) junto al
repositorio; sin ella se salta. La segunda tarda unos minutos y solo se lanza
a mano.

## Organización del código

La web y la CLI están separadas como dos frontends distintos sobre el mismo núcleo de conversión:

- `app/`: entrada y configuración de la aplicación web.
- `src/`: lógica compartida de conversión.
- `cli/`: entrada y runtime específico de la CLI.
- `bin/`: lanzador ejecutable de la CLI.

Comprobaciones:

```bash
npm run check:web
npm run check:cli
npm run build
npm run build:cli
```

La separación no exige cambios en GitHub Pages. El despliegue web sigue dependiendo de `vite.config.ts` y del contenido generado en `docs/`.

## Publicación en GitHub Pages

- La app compilada se genera en `docs/`.
- El despliegue en `https://execonvert.github.io/` se hace con GitHub Actions.
- Cada `push` a `main` recompila la app y publica el contenido de `docs/` como sitio de GitHub Pages.
- En local puedes seguir usando `npm run build` para comprobar el resultado antes de subir cambios.

## Publicación de la CLI

- La CLI distribuible se compila en `dist/cli/`.
- El ejecutable expuesto al usuario es siempre `execonvert`.
- `npm pack` genera un paquete instalable que conserva ese comando.
- El workflow de releases puede adjuntar ese `.tgz` a una release de GitHub para que otros usuarios lo descarguen e instalen con:

```bash
npm install -g ./execonvert-<version>.tgz
```

## Paquetes nativos

Además del paquete npm, el repositorio incluye workflows para generar instaladores autocontenidos:

- `.deb` para Debian/Ubuntu/MX Linux
- `AppImage` para Linux
- `.exe` instalador para Windows
- `.pkg` instalador para macOS

La base de esos paquetes está en:

- `scripts/package-cli/prepare-bundle.mjs`
- `scripts/package-cli/build-deb.sh`
- `scripts/package-cli/build-appimage.sh`
- `scripts/package-cli/build-windows-installer.ps1`
- `scripts/package-cli/build-macos-pkg.sh`
- `.github/workflows/build-native-packages.yml`

La idea es siempre la misma:

- construir la CLI
- empaquetarla con un runtime de Node incluido
- descargar Chrome for Testing dentro de `runtime/puppeteer`
- instalar un comando final llamado `execonvert`

## Arquitectura

- `src/converter.ts`: parser del `.elpx`, selección de páginas, normalización HTML y exportación a `.docx` y `.pdf`.
  La ruta PDF principal en Node/CLI usa HTML imprimible + MathJax SVG + Puppeteer; `pdfmake` queda como fallback del navegador web.
- `src/legacy-elp.ts`: conversión de `.elp` legacy a `.elpx` mediante bundles de eXeLearning.
- `src/docx-import.ts`: importación de `.docx` a `.elpx`.
- `src/odt-import.ts` y `src/odt-export.ts`: importación y exportación de `.odt`.
- `src/starmath.ts` y `src/mathml-latex.ts`: las fórmulas de LibreOffice, de MathML a StarMath y de MathML a LaTeX.
- `src/markdown-import.ts` y `src/elpx-markdown.ts`: conversiones entre `.md` y `.elpx`.
- `src/html-import.ts`: importación de `.html` (o `.zip` con una página web) a `.elpx`.
- `src/latex-import.ts`: importación de `.tex` (o `.zip` con un proyecto LaTeX) a `.elpx`, sobre el parser de unified-latex.
- `src/lyx-import.ts`: pasa un `.lyx` al LaTeX que lee `latex-import.ts`.
- `src/import-files.ts`: lectura de `.zip`, rutas relativas e imágenes, común a los importadores.
- `src/import-images.ts`: paso común que lleva las imágenes importadas a `content/resources` y reduce las grandes, con los códecs de jSquash.
- `src/main.ts`: interfaz web estática.

La siguiente iteración razonable es sustituir el parser simplificado por una integración más directa con la lógica de exportación de eXeLearning.
