import { basename, dirname, extname, resolve } from 'node:path';
import { globSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { stderr, stdout } from 'node:process';

import { createI18n, type Locale } from '../src/i18n.js';
import {
  buildPrintableHtmlDocument,
  buildPdfBlobFromPrintableHtml,
  convertElpxToDocx,
  convertElpxToHtml,
  type ElpxExportOptions,
  type ElpxPageInfo,
  type LeftOut,
  inspectElpx,
} from '../src/converter.js';
import { convertDocxToElpx, type DocxImportOptions, type InventedTitles } from '../src/docx-import.js';
import { convertElpxToOdt, ODT_MIME } from '../src/odt-export.js';
import { convertOdtToElpx, OdtImportError } from '../src/odt-import.js';
import { convertElpxToMarkdown } from '../src/elpx-markdown.js';
import { convertHtmlToElpxProject } from '../src/html-import.js';
import { convertLatexToElpx } from '../src/latex-import.js';
import { detectZipContentKind, unwrapProject, type AssetResolver } from '../src/import-files.js';
import { convertElpToElpx } from '../src/legacy-elp.js';
import { convertMarkdownToElpx } from '../src/markdown-import.js';
import { convertPdfResultToElpx } from '../src/pdf-markdown.js';
import { convertPdfToMarkdown, OCR_LANGUAGES, PdfCliError } from './pdf-node.js';
import { installCliRuntime } from './runtime.js';
import { EXE_RUNTIME_VERSION, isNewerThanRuntime } from '../src/exe-runtime.js';
import { automaticCheck, autoCheckAllowed, runUpdate, updateText } from './updates.js';

type InspectPage = {
  id: string;
  parentId: string | null;
  title: string;
  depth: number;
  hidden: boolean;
  ref: string;
};

type StructureValue = 'page' | 'subpage' | 'idevice' | 'resource-title';

type FileFormat = 'elp' | 'elpx' | 'docx' | 'markdown' | 'pdf' | 'html' | 'latex' | 'lyx' | 'odt';

type StructureOptions = {
  h1: StructureValue;
  h2: Exclude<StructureValue, 'resource-title'>;
  h3: Exclude<StructureValue, 'resource-title'>;
  h4: Exclude<StructureValue, 'resource-title'>;
};

type ParsedArgs = {
  command: 'convert' | 'batch' | 'inspect' | 'help' | 'version' | 'update';
  inputPath?: string;
  inputPaths?: string[];
  outputPath?: string;
  to?: string;
  outDir?: string;
  locale: Locale;
  json: boolean;
  includeImages: boolean;
  noUpdateCheck: boolean;
  checkUpdate: boolean;
  h1: StructureValue;
  h2: Exclude<StructureValue, 'resource-title'>;
  h3: Exclude<StructureValue, 'resource-title'>;
  h4: Exclude<StructureValue, 'resource-title'>;
  pages: string[];
  pageIds: string[];
  keepHeaders: boolean;
  noImages: boolean;
  includeHidden: boolean;
  ocr: boolean;
  ocrLang?: string;
};

const CLI_VERSION = '__CLI_VERSION__'.startsWith('__')
  ? String(JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version)
  : '__CLI_VERSION__';

type ProgressLike = {
  phase: string;
  message: string;
  messageKey?: string;
};

type CliTranslator = {
  locale: Locale;
  t: (key: string, vars?: Record<string, string | number>) => string;
};

type ConsoleMethod = (...args: unknown[]) => void;

const cliMessages: Record<Locale, Record<string, string>> = {
  es: {
    'help.title': 'CLI de eXeConvert',
    'help.versionLine': 'Versión: {version}',
    'help.usage': 'Uso',
    'help.inputs': 'Entradas compatibles',
    'help.outputs': 'Salidas compatibles',
    'help.options': 'Opciones',
    'help.examples': 'Ejemplos',
    'help.input.elp': '.elp',
    'help.input.elpx': '.elpx',
    'help.input.docx': '.docx',
    'help.input.odt': '.odt',
    'help.input.markdown': '.md, .txt',
    'help.input.html': '.html, .htm',
    'help.input.latex': '.tex',
    'help.input.lyx': '.lyx',
    'help.input.pdf': '.pdf',
    'help.input.zip': '.zip (proyecto de eXeLearning, o página web o documento Markdown, LaTeX o LyX con sus imágenes)',
    'help.output.elp': 'desde .elp: .elpx, .md, .docx, .odt, .pdf',
    'help.output.elpx': 'desde .elpx: .md, .docx, .odt, .pdf',
    'help.output.docx': 'desde .docx: .elpx, .md, .odt, .pdf',
    'help.output.odt': 'desde .odt: .elpx, .md, .docx, .pdf',
    'help.output.markdown': 'desde .md/.txt: .elpx, .docx, .odt, .pdf',
    'help.output.html': 'desde .html/.htm: .elpx, .md, .docx, .odt, .pdf',
    'help.output.latex': 'desde .tex: .elpx, .md, .docx, .odt, .pdf',
    'help.output.lyx': 'desde .lyx: .elpx, .md, .docx, .odt, .pdf',
    'help.output.pdf': 'desde .pdf: .elpx, .md, .docx, .odt',
    'help.output.zip': 'desde .zip: lo que admita su contenido',
    'help.option.to': 'Formato de salida para conversión múltiple (elpx, docx, md, pdf). Los archivos no compatibles se ignoran.',
    'warn.skippedInput': 'Aviso: se ignora {file}: no se puede convertir a {format}.',
    'warn.newerProject': 'Aviso: el proyecto se creó con eXeLearning {version} y esta versión incorpora la {runtime}. La conversión puede no reconocer los elementos nuevos.',
    'help.option.outDir': 'Directorio de salida (por defecto: mismo directorio que cada entrada)',
    'help.option.json': 'Imprime JSON legible por máquina',
    'help.option.pages': 'Exporta solo las referencias de página seleccionadas de un .elpx; en un .pdf, convierte solo esas páginas (1-3,5)',
    'help.option.pageId': 'Exporta solo el identificador interno de página indicado (repetible)',
    'help.option.pageIds': 'Exporta solo los identificadores internos de página indicados',
    'help.option.images': 'Mantiene imágenes embebidas al exportar a Markdown. Para tenerlas en archivos aparte, usa una salida .zip',
    'help.option.includeHidden': 'Exporta también lo oculto y lo reservado al profesorado en un proyecto de eXeLearning',
    'warn.hiddenLeftOut': 'Aviso: {file} tiene contenido oculto o reservado al profesorado, que se ha dejado fuera. Para incluirlo, añade --include-hidden.',
    'warn.activitiesLeftOut': 'Aviso: actividades de {file} que no se pueden pasar a un documento, enteras o en parte: {list}',
    'inspect.hidden': '(oculta)',
    'help.option.keepHeaders': 'Al importar un .pdf, conserva los encabezados y pies que se repiten en las páginas',
    'help.option.noImages': 'Al importar un .pdf, deja fuera las imágenes y las fórmulas detectadas como imagen',
    'help.option.ocr': 'Al importar un .pdf, aplica OCR a las páginas escaneadas (la primera vez descarga los datos del idioma)',
    'help.option.ocrLang': 'Idioma del OCR: spa | cat | eng | glg | eus (de partida, el de --lang)',
    'help.option.h1': 'page | resource-title',
    'help.option.h2': 'idevice | subpage',
    'help.option.h3': 'idevice | subpage',
    'help.option.h4': 'idevice | subpage',
    'help.option.lang': 'es | ca | en',
    'help.option.help': 'Muestra esta ayuda',
    'help.option.version': 'Muestra la versión',
    'error.inspectArity': 'inspect espera exactamente un archivo de entrada.',
    'error.convertArity': 'convert espera exactamente un archivo de entrada y uno de salida.',
    'error.unknownOption': 'Opción desconocida: {value}',
    'error.missingValue': 'Falta un valor para {flag}.',
    'error.invalidValue': 'Valor no válido "{value}". Valores permitidos: {allowed}.',
    'error.h3RequiresH2': '--h3 subpage requiere --h2 subpage.',
    'error.h4RequiresH3': '--h4 subpage requiere --h3 subpage.',
    'error.unsupportedExtension': 'Extensión de archivo no compatible: {extension}.',
    'error.unrecognizedZip': 'El .zip no contiene un proyecto de eXeLearning, una página .html ni un documento .md, .tex o .lyx: {file}',
    'warn.latexUnrecognized': 'Aviso: comandos de LaTeX sin conversión en {file} (se ha conservado su texto): {list}',
    'warn.missingImages': 'Aviso: imágenes que no se han incluido de {file} (no se encuentran o su formato no se admite): {list}',
    'warn.otherDocuments': 'Aviso: {file} tiene varios .md y solo se convierte uno. Se quedan fuera: {list}',
    'error.unknownPageRef': 'Referencia de página desconocida: {ref}',
    'error.sameFormat': 'El archivo de salida tiene el mismo formato que el de entrada ({input}). Elige otro: .elpx, .docx, .odt, .pdf o .md.',
    'error.samePath': 'La salida es el mismo archivo que la entrada ({file}). Ponle otro nombre o usa --out-dir.',
    'error.unsupportedConversion': 'Conversión no compatible: {input} -> {output}',
    'error.pdfLibraries': 'No se puede abrir el navegador que crea los PDF: a este equipo le faltan bibliotecas del sistema. En Debian o Ubuntu, instala eXeConvert con el paquete .deb, que las añade solo; si no, pide ayuda a quien administre el equipo. Las demás conversiones funcionan igual.',
    'error.prefix': 'Error: {message}',
    'error.batchArity': 'El modo --to requiere al menos un archivo de entrada.',
    'error.batchNoTo': 'Se esperaban exactamente dos archivos (entrada y salida). Usa --to <formato> para convertir múltiples archivos.',
    'result.written': 'Escrito {output}',
    'result.batchDone': '{count} archivo(s) convertido(s).',
    'progress.generatePdf': 'Generando el documento .pdf...',
    'progress.composePdf': 'Componiendo el documento .pdf...',
    'progress.pdfLoading': 'Cargando el conversor de PDF...',
    'progress.pdfHeaders': 'Analizando encabezados y pies: página {done} de {total}',
    'progress.pdfAnalysing': 'Analizando el documento: página {done} de {total}',
    'progress.pdfConverting': 'Convirtiendo el PDF: página {done} de {total}',
    'progress.pdfOcr': 'Reconociendo texto (OCR): página {done} de {total}',
    'warn.pdfScanned': 'Aviso: {count} página(s) de {file} no tienen texto extraíble y salen como imagen. Con --ocr se reconoce su texto.',
    'error.pdfPassword': 'El PDF está protegido con contraseña. Usa una copia sin contraseña.',
    'error.pdfPages': 'Intervalo de páginas no válido o fuera del documento. Ejemplo: --pages 1-3,5',
    'error.pdfEmpty': 'No se ha recuperado contenido del PDF. Si es escaneado, prueba con --ocr.',
    'error.pdfOcr': 'No se pudo completar el OCR: {message}. Para descargar los datos del idioma la primera vez hace falta conexión.',
  },
  ca: {
    'help.title': 'CLI d’eXeConvert',
    'help.versionLine': 'Versió: {version}',
    'help.usage': 'Ús',
    'help.inputs': 'Entrades compatibles',
    'help.outputs': 'Sortides compatibles',
    'help.options': 'Opcions',
    'help.examples': 'Exemples',
    'help.input.elp': '.elp',
    'help.input.elpx': '.elpx',
    'help.input.docx': '.docx',
    'help.input.odt': '.odt',
    'help.input.markdown': '.md, .txt',
    'help.input.html': '.html, .htm',
    'help.input.latex': '.tex',
    'help.input.lyx': '.lyx',
    'help.input.pdf': '.pdf',
    'help.input.zip': '.zip (projecte d’eXeLearning, o pàgina web o document Markdown, LaTeX o LyX amb les seves imatges)',
    'help.output.elp': 'des de .elp: .elpx, .md, .docx, .odt, .pdf',
    'help.output.elpx': 'des de .elpx: .md, .docx, .odt, .pdf',
    'help.output.docx': 'des de .docx: .elpx, .md, .odt, .pdf',
    'help.output.odt': 'des de .odt: .elpx, .md, .docx, .pdf',
    'help.output.markdown': 'des de .md/.txt: .elpx, .docx, .odt, .pdf',
    'help.output.html': 'des de .html/.htm: .elpx, .md, .docx, .odt, .pdf',
    'help.output.latex': 'des de .tex: .elpx, .md, .docx, .odt, .pdf',
    'help.output.lyx': 'des de .lyx: .elpx, .md, .docx, .odt, .pdf',
    'help.output.pdf': 'des de .pdf: .elpx, .md, .docx, .odt',
    'help.output.zip': 'des de .zip: el que admeti el seu contingut',
    'help.option.to': 'Format de sortida per a conversió múltiple (elpx, docx, md, pdf). Els fitxers no compatibles s’ignoren.',
    'warn.skippedInput': 'Avís: s’ignora {file}: no es pot convertir a {format}.',
    'warn.newerProject': 'Avís: el projecte s’ha creat amb eXeLearning {version} i aquesta versió incorpora la {runtime}. La conversió pot no reconèixer els elements nous.',
    'help.option.outDir': 'Directori de sortida (per defecte: mateix directori que cada entrada)',
    'help.option.json': 'Imprimeix JSON llegible per màquines',
    'help.option.pages': 'Exporta només les referències de pàgina seleccionades d’un .elpx; en un .pdf, converteix només aquestes pàgines (1-3,5)',
    'help.option.pageId': 'Exporta només l’identificador intern de pàgina indicat (repetible)',
    'help.option.pageIds': 'Exporta només els identificadors interns de pàgina indicats',
    'help.option.images': 'Manté les imatges incrustades en exportar a Markdown. Per tenir-les en fitxers a part, fes servir una sortida .zip',
    'help.option.includeHidden': 'Exporta també el que està ocult i el que està reservat al professorat en un projecte d’eXeLearning',
    'warn.hiddenLeftOut': 'Avís: {file} té contingut ocult o reservat al professorat, que s’ha deixat fora. Per incloure’l, afegeix --include-hidden.',
    'warn.activitiesLeftOut': 'Avís: activitats de {file} que no es poden passar a un document, senceres o en part: {list}',
    'inspect.hidden': '(oculta)',
    'help.option.keepHeaders': 'En importar un .pdf, conserva els encapçalaments i peus que es repeteixen a les pàgines',
    'help.option.noImages': 'En importar un .pdf, deixa fora les imatges i les fórmules detectades com a imatge',
    'help.option.ocr': 'En importar un .pdf, aplica OCR a les pàgines escanejades (la primera vegada baixa les dades de l’idioma)',
    'help.option.ocrLang': 'Idioma de l’OCR: spa | cat | eng | glg | eus (d’entrada, el de --lang)',
    'help.option.h1': 'page | resource-title',
    'help.option.h2': 'idevice | subpage',
    'help.option.h3': 'idevice | subpage',
    'help.option.h4': 'idevice | subpage',
    'help.option.lang': 'es | ca | en',
    'help.option.help': 'Mostra aquesta ajuda',
    'help.option.version': 'Mostra la versió',
    'error.inspectArity': 'inspect espera exactament un fitxer d’entrada.',
    'error.convertArity': 'convert espera exactament un fitxer d’entrada i un de sortida.',
    'error.unknownOption': 'Opció desconeguda: {value}',
    'error.missingValue': 'Falta un valor per a {flag}.',
    'error.invalidValue': 'Valor no vàlid "{value}". Valors permesos: {allowed}.',
    'error.h3RequiresH2': '--h3 subpage requereix --h2 subpage.',
    'error.h4RequiresH3': '--h4 subpage requereix --h3 subpage.',
    'error.unsupportedExtension': 'Extensió de fitxer no compatible: {extension}.',
    'error.unrecognizedZip': 'El .zip no conté cap projecte d’eXeLearning, cap pàgina .html ni cap document .md, .tex o .lyx: {file}',
    'warn.latexUnrecognized': 'Avís: ordres de LaTeX sense conversió a {file} (se n’ha conservat el text): {list}',
    'warn.missingImages': 'Avís: imatges que no s’han inclòs de {file} (no es troben o el format no s’admet): {list}',
    'warn.otherDocuments': 'Avís: {file} té diversos .md i només se’n converteix un. En queden fora: {list}',
    'error.unknownPageRef': 'Referència de pàgina desconeguda: {ref}',
    'error.sameFormat': 'El fitxer de sortida té el mateix format que el d’entrada ({input}). Tria’n un altre: .elpx, .docx, .odt, .pdf o .md.',
    'error.samePath': 'La sortida és el mateix fitxer que l’entrada ({file}). Posa-li un altre nom o fes servir --out-dir.',
    'error.unsupportedConversion': 'Conversió no compatible: {input} -> {output}',
    'error.pdfLibraries': 'No es pot obrir el navegador que crea els PDF: a aquest equip li falten biblioteques del sistema. A Debian o Ubuntu, instal·la eXeConvert amb el paquet .deb, que les afegeix tot sol; si no, demana ajuda a qui administri l’equip. La resta de conversions funcionen igual.',
    'error.prefix': 'Error: {message}',
    'error.batchArity': 'El mode --to requereix almenys un fitxer d’entrada.',
    'error.batchNoTo': 'S’esperaven exactament dos fitxers (entrada i sortida). Usa --to <format> per convertir múltiples fitxers.',
    'result.written': 'S’ha escrit {output}',
    'result.batchDone': '{count} fitxer(s) convertit(s).',
    'progress.generatePdf': 'S’està generant el document .pdf...',
    'progress.composePdf': 'S’està component el document .pdf...',
    'progress.pdfLoading': 'S’està carregant el convertidor de PDF...',
    'progress.pdfHeaders': 'S’analitzen encapçalaments i peus: pàgina {done} de {total}',
    'progress.pdfAnalysing': 'S’analitza el document: pàgina {done} de {total}',
    'progress.pdfConverting': 'Es converteix el PDF: pàgina {done} de {total}',
    'progress.pdfOcr': 'Es reconeix el text (OCR): pàgina {done} de {total}',
    'warn.pdfScanned': 'Avís: {count} pàgina(es) de {file} no tenen text extraïble i surten com a imatge. Amb --ocr se’n reconeix el text.',
    'error.pdfPassword': 'El PDF està protegit amb contrasenya. Fes servir una còpia sense contrasenya.',
    'error.pdfPages': 'Interval de pàgines no vàlid o fora del document. Exemple: --pages 1-3,5',
    'error.pdfEmpty': 'No s’ha recuperat contingut del PDF. Si és escanejat, prova amb --ocr.',
    'error.pdfOcr': 'No s’ha pogut completar l’OCR: {message}. Per baixar les dades de l’idioma la primera vegada cal connexió.',
  },
  en: {
    'help.title': 'eXeConvert CLI',
    'help.versionLine': 'Version: {version}',
    'help.usage': 'Usage',
    'help.inputs': 'Supported inputs',
    'help.outputs': 'Supported outputs',
    'help.options': 'Options',
    'help.examples': 'Examples',
    'help.input.elp': '.elp',
    'help.input.elpx': '.elpx',
    'help.input.docx': '.docx',
    'help.input.odt': '.odt',
    'help.input.markdown': '.md, .txt',
    'help.input.html': '.html, .htm',
    'help.input.latex': '.tex',
    'help.input.lyx': '.lyx',
    'help.input.pdf': '.pdf',
    'help.input.zip': '.zip (eXeLearning project, or web page or Markdown, LaTeX or LyX document with its images)',
    'help.output.elp': 'from .elp: .elpx, .md, .docx, .odt, .pdf',
    'help.output.elpx': 'from .elpx: .md, .docx, .odt, .pdf',
    'help.output.docx': 'from .docx: .elpx, .md, .odt, .pdf',
    'help.output.odt': 'from .odt: .elpx, .md, .docx, .pdf',
    'help.output.markdown': 'from .md/.txt: .elpx, .docx, .odt, .pdf',
    'help.output.html': 'from .html/.htm: .elpx, .md, .docx, .odt, .pdf',
    'help.output.latex': 'from .tex: .elpx, .md, .docx, .odt, .pdf',
    'help.output.lyx': 'from .lyx: .elpx, .md, .docx, .odt, .pdf',
    'help.output.pdf': 'from .pdf: .elpx, .md, .docx, .odt',
    'help.output.zip': 'from .zip: whatever its contents allow',
    'help.option.to': 'Output format for batch conversion (elpx, docx, md, pdf). Incompatible files are skipped.',
    'warn.skippedInput': 'Warning: skipping {file}: it cannot be converted to {format}.',
    'warn.newerProject': 'Warning: this project was created with eXeLearning {version} and this build carries {runtime}. The conversion may not recognise its newer elements.',
    'help.option.outDir': 'Output directory (default: same directory as each input)',
    'help.option.json': 'Print machine-readable JSON',
    'help.option.pages': 'Export only selected page refs from an .elpx input; for a .pdf, convert only those pages (1-3,5)',
    'help.option.pageId': 'Export only the given internal page id (repeatable)',
    'help.option.pageIds': 'Export only the given internal page ids',
    'help.option.images': 'Keep embedded images when exporting to Markdown. To have them as separate files, use a .zip output',
    'help.option.includeHidden': 'Also export what is hidden or kept for teachers in an eXeLearning project',
    'warn.hiddenLeftOut': 'Warning: {file} has content that is hidden or kept for teachers, which was left out. To include it, add --include-hidden.',
    'warn.activitiesLeftOut': 'Warning: activities of {file} that cannot go in a document, in whole or in part: {list}',
    'inspect.hidden': '(hidden)',
    'help.option.keepHeaders': 'When importing a .pdf, keep the headers and footers repeated on its pages',
    'help.option.noImages': 'When importing a .pdf, leave out images and formulas detected as images',
    'help.option.ocr': 'When importing a .pdf, apply OCR to scanned pages (downloads the language data the first time)',
    'help.option.ocrLang': 'OCR language: spa | cat | eng | glg | eus (by default, the one from --lang)',
    'help.option.h1': 'page | resource-title',
    'help.option.h2': 'idevice | subpage',
    'help.option.h3': 'idevice | subpage',
    'help.option.h4': 'idevice | subpage',
    'help.option.lang': 'es | ca | en',
    'help.option.help': 'Show this help',
    'help.option.version': 'Show the version',
    'error.inspectArity': 'inspect expects exactly one input file.',
    'error.convertArity': 'convert expects exactly one input file and one output file.',
    'error.unknownOption': 'Unknown option: {value}',
    'error.missingValue': 'Missing value for {flag}.',
    'error.invalidValue': 'Invalid value "{value}". Allowed values: {allowed}.',
    'error.h3RequiresH2': '--h3 subpage requires --h2 subpage.',
    'error.h4RequiresH3': '--h4 subpage requires --h3 subpage.',
    'error.unsupportedExtension': 'Unsupported file extension: {extension}.',
    'error.unrecognizedZip': 'The .zip holds no eXeLearning project, .html page, or .md, .tex or .lyx document: {file}',
    'warn.latexUnrecognized': 'Warning: LaTeX commands with no conversion in {file} (their text was kept): {list}',
    'warn.missingImages': 'Warning: images left out of {file} (not found, or in an unsupported format): {list}',
    'warn.otherDocuments': 'Warning: {file} has several .md files and only one is converted. Left out: {list}',
    'error.unknownPageRef': 'Unknown page ref: {ref}',
    'error.sameFormat': 'The output file has the same format as the input ({input}). Choose another: .elpx, .docx, .odt, .pdf or .md.',
    'error.samePath': 'The output is the same file as the input ({file}). Give it another name or use --out-dir.',
    'error.unsupportedConversion': 'Unsupported conversion: {input} -> {output}',
    'error.pdfLibraries': 'The browser that makes the PDFs cannot start: this computer is missing some system libraries. On Debian or Ubuntu, install eXeConvert with the .deb package, which adds them; otherwise, ask whoever manages the computer. All other conversions work as usual.',
    'error.prefix': 'Error: {message}',
    'error.batchArity': '--to mode requires at least one input file.',
    'error.batchNoTo': 'Expected exactly two files (input and output). Use --to <format> to convert multiple files.',
    'result.written': 'Written {output}',
    'result.batchDone': '{count} file(s) converted.',
    'progress.generatePdf': 'Generating the .pdf document...',
    'progress.composePdf': 'Composing the .pdf document...',
    'progress.pdfLoading': 'Loading the PDF converter...',
    'progress.pdfHeaders': 'Analysing headers and footers: page {done} of {total}',
    'progress.pdfAnalysing': 'Analysing the document: page {done} of {total}',
    'progress.pdfConverting': 'Converting the PDF: page {done} of {total}',
    'progress.pdfOcr': 'Recognising text (OCR): page {done} of {total}',
    'warn.pdfScanned': 'Warning: {count} page(s) of {file} have no extractable text and come out as images. With --ocr their text is recognised.',
    'error.pdfPassword': 'The PDF is password-protected. Use a copy without a password.',
    'error.pdfPages': 'Invalid page range or outside the document. Example: --pages 1-3,5',
    'error.pdfEmpty': 'No content was recovered from the PDF. If it is scanned, try --ocr.',
    'error.pdfOcr': 'OCR could not be completed: {message}. Downloading the language data the first time needs a connection.',
  },
};

function createCliTranslator(locale: Locale): CliTranslator {
  const { t: baseT } = createI18n(locale);
  const dictionary = cliMessages[locale] ?? cliMessages.en;
  const fallback = cliMessages.en;

  return {
    locale,
    t(key, vars) {
      const template = dictionary[key] ?? fallback[key];
      if (!template) {
        return baseT(key, vars);
      }
      if (!vars) {
        return template;
      }
      return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, name: string) => {
        const value = vars[name];
        return value === undefined ? '' : String(value);
      });
    },
  };
}

function normalizeLocaleToken(value: string | undefined): Locale | null {
  const normalized = (value || '').trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  if (normalized.startsWith('ca')) return 'ca';
  if (normalized.startsWith('es')) return 'es';
  if (normalized.startsWith('en')) return 'en';
  return null;
}

function resolveCliLocale(argv: string[]): Locale {
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if ((value === '--lang' || value === '--locale') && index + 1 < argv.length) {
      return normalizeLocaleToken(argv[index + 1]) ?? 'en';
    }
    if (value.startsWith('--lang=')) {
      return normalizeLocaleToken(value.slice('--lang='.length)) ?? 'en';
    }
    if (value.startsWith('--locale=')) {
      return normalizeLocaleToken(value.slice('--locale='.length)) ?? 'en';
    }
  }

  return (
    normalizeLocaleToken(process.env.LC_ALL) ??
    normalizeLocaleToken(process.env.LC_MESSAGES) ??
    normalizeLocaleToken(process.env.LANG) ??
    // Windows has no LANG: ask the system for its language instead.
    normalizeLocaleToken(Intl.DateTimeFormat().resolvedOptions().locale) ??
    'en'
  );
}

function printHelp(t: CliTranslator['t']): void {
  stdout.write(`${t('help.title')}
${t('help.versionLine', { version: CLI_VERSION })}

${t('help.usage')}:
  execonvert <input> <output> [options]
  execonvert <input1> [input2 ...] --to <format> [--out-dir <dir>] [options]
  execonvert inspect <input> [--json]
  execonvert update [--check] [--json] [--out-dir <dir>]

${t('help.inputs')}:
  ${t('help.input.elp')}
  ${t('help.input.elpx')}
  ${t('help.input.docx')}
  ${t('help.input.odt')}
  ${t('help.input.markdown')}
  ${t('help.input.html')}
  ${t('help.input.latex')}
  ${t('help.input.lyx')}
  ${t('help.input.pdf')}
  ${t('help.input.zip')}

${t('help.outputs')}:
  ${t('help.output.elp')}
  ${t('help.output.elpx')}
  ${t('help.output.docx')}
  ${t('help.output.odt')}
  ${t('help.output.markdown')}
  ${t('help.output.html')}
  ${t('help.output.latex')}
  ${t('help.output.lyx')}
  ${t('help.output.pdf')}
  ${t('help.output.zip')}

${t('help.options')}:
  --to <format>           ${t('help.option.to')}
  --out-dir <dir>         ${t('help.option.outDir')}
  --json                  ${t('help.option.json')}
  --pages 1,2.1           ${t('help.option.pages')}
  --page-id <id>          ${t('help.option.pageId')}
  --page-ids a,b,c        ${t('help.option.pageIds')}
  --images                ${t('help.option.images')}
  --include-hidden        ${t('help.option.includeHidden')}
  --keep-headers          ${t('help.option.keepHeaders')}
  --no-images             ${t('help.option.noImages')}
  --ocr                   ${t('help.option.ocr')}
  --ocr-lang <code>       ${t('help.option.ocrLang')}
  --h1 <mode>             ${t('help.option.h1')}
  --h2 <mode>             ${t('help.option.h2')}
  --h3 <mode>             ${t('help.option.h3')}
  --h4 <mode>             ${t('help.option.h4')}
  --lang <code>           ${t('help.option.lang')}
  --help                  ${t('help.option.help')}
  --version               ${t('help.option.version')}
  update [--check]         ${updateText(currentCliTranslator.locale, 'help')}
  --no-update-check       ${updateText(currentCliTranslator.locale, 'disable')}

${t('help.examples')}:
  execonvert notes.md notes.elpx --h1 resource-title --h2 subpage --h3 idevice
  execonvert project.elpx project.docx --pages 1,2.1
  execonvert project.elpx project.pdf --pages 1,2.1
  execonvert project.elpx teacher.docx --include-hidden
  execonvert page.html page.elpx --h1 resource-title --h2 subpage
  execonvert notes.tex notes.elpx
  execonvert notes.lyx notes.elpx
  execonvert overleaf-project.zip notes.elpx
  execonvert notes.lyx notes.pdf
  execonvert notes.docx notes.md --images
  execonvert notes.docx notes.zip
  execonvert notes.odt notes.elpx
  execonvert report.pdf report.elpx --pages 1-10 --ocr
  execonvert *.elpx --to docx
  execonvert *.elpx --to pdf --out-dir ./output
  execonvert inspect project.elpx --json
`);
}

function parseArgs(argv: string[], t: CliTranslator['t'], locale: Locale): ParsedArgs {
  const defaults: ParsedArgs = {
    command: 'convert',
    locale,
    json: false,
    includeImages: false,
    noUpdateCheck: false,
    checkUpdate: false,
    h1: 'page',
    h2: 'idevice',
    h3: 'idevice',
    h4: 'idevice',
    pages: [],
    pageIds: [],
    keepHeaders: false,
    noImages: false,
    includeHidden: false,
    ocr: false,
  };

  const args = [...argv];
  if (args.includes('--version') || args.includes('-V')) {
    return { ...defaults, command: 'version' };
  }

  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    return { ...defaults, command: 'help' };
  }

  if (args[0] === 'update') {
    args.shift();
    const updateDefaults = { ...defaults, command: 'update' as const };
    const parsed = parseOptionFlags(args, updateDefaults, t);
    if (parsed.positionals.length) throw new Error('Usage: execonvert update [--check] [--json] [--out-dir <dir>]');
    return { ...updateDefaults, ...parsed.options };
  }

  if (args[0] === 'inspect') {
    args.shift();
    const parsed = parseOptionFlags(args, defaults, t);
    if (parsed.positionals.length !== 1) {
      throw new Error(t('error.inspectArity'));
    }
    return {
      ...defaults,
      ...parsed.options,
      command: 'inspect',
      inputPath: parsed.positionals[0],
    };
  }

  const parsed = parseOptionFlags(args, defaults, t);

  if (parsed.options.to !== undefined) {
    if (parsed.positionals.length === 0) {
      throw new Error(t('error.batchArity'));
    }
    return {
      ...defaults,
      ...parsed.options,
      command: 'batch',
      inputPaths: parsed.positionals,
    };
  }

  if (parsed.positionals.length !== 2) {
    throw new Error(t('error.batchNoTo'));
  }

  return {
    ...defaults,
    ...parsed.options,
    command: 'convert',
    inputPath: parsed.positionals[0],
    outputPath: parsed.positionals[1],
  };
}

function parseOptionFlags(args: string[], defaults: ParsedArgs, t: CliTranslator['t']): {
  options: Partial<ParsedArgs>;
  positionals: string[];
} {
  const positionals: string[] = [];
  const options: Partial<ParsedArgs> = {
    json: defaults.json,
    includeImages: defaults.includeImages,
    h1: defaults.h1,
    h2: defaults.h2,
    h3: defaults.h3,
    h4: defaults.h4,
    pages: [],
    pageIds: [],
    to: defaults.to,
    outDir: defaults.outDir,
  };

  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];
    if (!value.startsWith('--')) {
      // A single dash is a mistyped option, not a file: taking it as one made
      // "-o out.elpx" silently convert to the default destination instead,
      // which can overwrite an existing file next to the input.
      if (value.length > 1 && value.startsWith('-')) {
        throw new Error(t('error.unknownOption', { value }));
      }
      positionals.push(value);
      continue;
    }

    if (defaults.command === 'update' && !['--check', '--json', '--out-dir', '--lang', '--locale'].includes(value)) {
      throw new Error(t('error.unknownOption', { value }));
    }
    const nextValue = args[index + 1];
    switch (value) {
      case '--no-update-check':
        options.noUpdateCheck = true;
        break;
      case '--check':
        if (defaults.command !== 'update') throw new Error(t('error.unknownOption', { value }));
        options.checkUpdate = true;
        break;
      case '--lang':
      case '--locale':
        ensureOptionValue(value, nextValue, t);
        options.locale = normalizeLocaleToken(nextValue) ?? 'en';
        index += 1;
        break;
      case '--to':
        ensureOptionValue(value, nextValue, t);
        options.to = nextValue.toLowerCase().replace(/^\./, '');
        index += 1;
        break;
      case '--out-dir':
        ensureOptionValue(value, nextValue, t);
        options.outDir = nextValue;
        index += 1;
        break;
      case '--json':
        options.json = true;
        break;
      case '--images':
        options.includeImages = true;
        break;
      case '--keep-headers':
        options.keepHeaders = true;
        break;
      case '--no-images':
        options.noImages = true;
        break;
      case '--include-hidden':
        options.includeHidden = true;
        break;
      case '--ocr':
        options.ocr = true;
        break;
      case '--ocr-lang':
        ensureOptionValue(value, nextValue, t);
        if (!(OCR_LANGUAGES as readonly string[]).includes(nextValue.trim().toLowerCase())) {
          throw new Error(t('error.invalidValue', { value: nextValue, allowed: OCR_LANGUAGES.join(', ') }));
        }
        options.ocrLang = nextValue.trim().toLowerCase();
        options.ocr = true;
        index += 1;
        break;
      case '--pages':
        ensureOptionValue(value, nextValue, t);
        options.pages = mergeCsvValues(options.pages ?? [], nextValue);
        index += 1;
        break;
      case '--page-id':
        ensureOptionValue(value, nextValue, t);
        options.pageIds = [...(options.pageIds ?? []), nextValue];
        index += 1;
        break;
      case '--page-ids':
        ensureOptionValue(value, nextValue, t);
        options.pageIds = mergeCsvValues(options.pageIds ?? [], nextValue);
        index += 1;
        break;
      case '--h1':
        ensureOptionValue(value, nextValue, t);
        options.h1 = parseStructureValue(nextValue, ['page', 'resource-title'], t);
        index += 1;
        break;
      case '--h2':
        ensureOptionValue(value, nextValue, t);
        options.h2 = parseStructureValue(nextValue, ['idevice', 'subpage'], t);
        index += 1;
        break;
      case '--h3':
        ensureOptionValue(value, nextValue, t);
        options.h3 = parseStructureValue(nextValue, ['idevice', 'subpage'], t);
        index += 1;
        break;
      case '--h4':
        ensureOptionValue(value, nextValue, t);
        options.h4 = parseStructureValue(nextValue, ['idevice', 'subpage'], t);
        index += 1;
        break;
      default:
        throw new Error(t('error.unknownOption', { value }));
    }
  }

  return { options, positionals };
}

function ensureOptionValue(flag: string, value: string | undefined, t: CliTranslator['t']): asserts value is string {
  if (!value || value.startsWith('--')) {
    throw new Error(t('error.missingValue', { flag }));
  }
}

function mergeCsvValues(current: string[], raw: string): string[] {
  return [...current, ...raw.split(',').map(part => part.trim()).filter(Boolean)];
}

function parseStructureValue<T extends StructureValue>(value: string, allowed: T[], t: CliTranslator['t']): T {
  const normalized = value.trim().toLowerCase() as T;
  if (!allowed.includes(normalized)) {
    throw new Error(t('error.invalidValue', { value, allowed: allowed.join(', ') }));
  }
  return normalized;
}

function validateStructure(structure: StructureOptions, t: CliTranslator['t']): void {
  if (structure.h3 === 'subpage' && structure.h2 !== 'subpage') {
    throw new Error(t('error.h3RequiresH2'));
  }
  if (structure.h4 === 'subpage' && structure.h3 !== 'subpage') {
    throw new Error(t('error.h4RequiresH3'));
  }
}

function detectFormat(filePath: string, t: CliTranslator['t']): FileFormat | 'zip' {
  const extension = extname(filePath).toLowerCase();
  switch (extension) {
    case '.zip':
      return 'zip';
    case '.html':
    case '.htm':
      return 'html';
    case '.tex':
      return 'latex';
    case '.lyx':
      return 'lyx';
    case '.elp':
      return 'elp';
    case '.elpx':
      return 'elpx';
    case '.docx':
      return 'docx';
    case '.odt':
      return 'odt';
    case '.pdf':
      return 'pdf';
    case '.md':
    case '.markdown':
    case '.mdown':
    case '.txt':
      return 'markdown';
    default:
      throw new Error(t('error.unsupportedExtension', { extension: extension || '(none)' }));
  }
}

// A .zip can be an eXeLearning project or a web page with its images, and only
// its contents tell which.
async function detectInputFormat(filePath: string, t: CliTranslator['t']): Promise<FileFormat> {
  const format = detectFormat(filePath, t);
  if (format !== 'zip') {
    return format;
  }
  const data = new Uint8Array(await readFile(resolve(filePath)));
  const kind = unwrapProject(data)?.kind ?? detectZipContentKind(data);
  if (!kind) {
    throw new Error(t('error.unrecognizedZip', { file: basename(filePath) }));
  }
  return kind;
}

function detectOutputFormat(filePath: string, t: CliTranslator['t']): FileFormat {
  const format = detectFormat(filePath, t);
  // As an output, a .zip is a Markdown document with its images.
  return format === 'zip' ? 'markdown' : format;
}

// Images next to an .html file are read from disk; the importer asks only for images.
function diskAssetResolver(inputPath: string): AssetResolver {
  const baseDir = dirname(resolve(inputPath));
  return async path => {
    try {
      return new Uint8Array(await readFile(resolve(baseDir, path)));
    } catch {
      return null;
    }
  };
}

async function readInputFile(path: string, format: FileFormat): Promise<File> {
  const resolved = resolve(path);
  const data = await readFile(resolved);
  const project = format === 'elpx' || format === 'elp' ? unwrapProject(data)?.data : undefined;
  return new File([(project ?? data) as Uint8Array<ArrayBuffer>], basename(resolved), { type: buildMime(format) });
}

async function writeBlob(path: string, blob: Blob): Promise<void> {
  const resolved = resolve(path);
  await mkdir(dirname(resolved), { recursive: true });
  await writeFile(resolved, Buffer.from(await blob.arrayBuffer()));
}

function buildMime(format: FileFormat): string {
  switch (format) {
    case 'elp':
    case 'elpx':
      return 'application/zip';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'odt':
      return ODT_MIME;
    case 'markdown':
      return 'text/markdown;charset=utf-8';
    case 'html':
      return 'text/html;charset=utf-8';
    case 'lyx':
      return 'application/x-lyx';
    case 'latex':
      return 'text/x-tex;charset=utf-8';
    case 'pdf':
      return 'application/pdf';
  }
}

function progressLogger(progress: ProgressLike, i18n: CliTranslator): void {
  const phaseMessages: Record<string, string> = {
    'Generando el documento .pdf...': i18n.t('progress.generatePdf'),
    'Componiendo el documento .pdf...': i18n.t('progress.composePdf'),
  };
  const localizedMessage = progress.messageKey ? i18n.t(progress.messageKey) : (phaseMessages[progress.message] || progress.message);
  const signature = `${progress.phase}:${localizedMessage}`;
  if (signature === lastProgressSignature) {
    return;
  }
  lastProgressSignature = signature;
  stderr.write(`[${progress.phase}] ${localizedMessage}\n`);
}

function buildPageRefs(pages: ElpxPageInfo[]): InspectPage[] {
  const baseDepth = pages.length > 0 ? Math.min(...pages.map(page => page.depth)) : 0;
  const counters: number[] = [];
  return pages.map(page => {
    const normalizedDepth = Math.max(0, page.depth - baseDepth);
    counters[normalizedDepth] = (counters[normalizedDepth] ?? 0) + 1;
    counters.length = normalizedDepth + 1;
    return {
      ...page,
      ref: counters.slice(0, normalizedDepth + 1).join('.'),
    };
  });
}

function resolveSelectedPageIds(pages: InspectPage[], refs: string[], ids: string[]): string[] {
  const selected = new Set(ids);
  if (refs.length === 0) {
    return [...selected];
  }

  const refMap = new Map(pages.map(page => [page.ref, page.id]));
  for (const ref of refs) {
    const pageId = refMap.get(ref);
    if (!pageId) {
      throw new Error(currentCliTranslator.t('error.unknownPageRef', { ref }));
    }
    selected.add(pageId);
  }
  return [...selected];
}

function printInspectText(pages: InspectPage[]): void {
  const baseDepth = pages.length > 0 ? Math.min(...pages.map(page => page.depth)) : 0;
  for (const page of pages) {
    const indent = '  '.repeat(Math.max(0, page.depth - baseDepth));
    const mark = page.hidden ? ` ${currentCliTranslator.t('inspect.hidden')}` : '';
    stdout.write(`${page.ref} ${indent}${page.title}${mark}\n`);
  }
}

async function runInspect(inputPath: string, json: boolean): Promise<void> {
  installCliRuntime();
  const format = await detectInputFormat(inputPath, currentCliTranslator.t);
  let inputFile = await readInputFile(inputPath, format);
  if (format === 'elp') {
    const { blob, filename } = await convertElpToElpx(inputFile);
    inputFile = new File([blob], filename, { type: buildMime('elpx') });
  }
  const inspection = await inspectElpx(inputFile);
  if (format === 'elp') {
    // It would be the release that has just converted it, not the one that wrote it.
    inspection.exeVersion = null;
  }
  const pages = buildPageRefs(inspection.pages);

  if (json) {
    stdout.write(`${JSON.stringify(
      { input: resolve(inputPath), exeVersion: inspection.exeVersion, pages },
      null,
      2,
    )}\n`);
    return;
  }

  if (inspection.exeVersion) {
    stdout.write(`eXeLearning: ${inspection.exeVersion}\n`);
  }
  printInspectText(pages);
}

const OCR_LANGUAGE_BY_LOCALE: Record<Locale, string> = { es: 'spa', ca: 'cat', en: 'eng' };
const PDF_PROGRESS_KEYS: Record<string, string> = {
  headers: 'progress.pdfHeaders',
  analysing: 'progress.pdfAnalysing',
  converting: 'progress.pdfConverting',
  ocr: 'progress.pdfOcr',
};

type ImportedElpx = {
  blob: Blob;
  filename: string;
  pageCount: number;
  blockCount: number;
  /** Titles the importer made up; a converted .elp has none (ADR 0012). */
  invented?: InventedTitles;
  /** What the --json output says about this import, besides the counts. */
  details?: Record<string, unknown>;
};

function headingOptions(args: ParsedArgs): DocxImportOptions {
  return {
    heading1Mode: args.h1 === 'resource-title' ? 'resource' : 'page',
    heading2Mode: args.h2 === 'subpage' ? 'page' : 'block',
    heading3Mode: args.h3 === 'subpage' ? 'page' : 'block',
    heading4Mode: args.h4 === 'subpage' ? 'page' : 'block',
  };
}

// PDF → .elpx with EdiMarkdown's converter running in Node (ADR 0008).
async function importPdf(args: ParsedArgs, inputPath: string, inputFile: File, i18n: CliTranslator): Promise<ImportedElpx> {
  // A long document reports every page: show the first, every tenth and the last.
  const onProgress = (stage: string, done: number, total: number) => {
    if (stage === 'loading') {
      progressLogger({ phase: 'pdf', message: i18n.t('progress.pdfLoading') }, i18n);
      return;
    }
    const key = PDF_PROGRESS_KEYS[stage];
    if (!key || !done || (done !== 1 && done !== total && done % 10 !== 0)) return;
    progressLogger({ phase: 'pdf', message: i18n.t(key, { done, total }) }, i18n);
  };
  let pdf;
  try {
    pdf = await convertPdfToMarkdown(
      new Uint8Array(await inputFile.arrayBuffer()),
      {
        pages: args.pages.join(','),
        removeHeaders: !args.keepHeaders,
        keepImages: !args.noImages,
        ocr: args.ocr,
        ocrLanguage: args.ocrLang ?? OCR_LANGUAGE_BY_LOCALE[args.locale] ?? 'spa',
      },
      onProgress,
    );
  } catch (error) {
    if (error instanceof PdfCliError) {
      const key = { pdf_password: 'error.pdfPassword', pdf_pages_invalid: 'error.pdfPages', pdf_empty: 'error.pdfEmpty' }[error.key];
      if (key) throw new Error(i18n.t(key));
    }
    if (args.ocr && /tesseract|traineddata|fetch|network|ENOTFOUND|ECONN/i.test(String(error))) {
      throw new Error(i18n.t('error.pdfOcr', { message: error instanceof Error ? error.message : String(error) }));
    }
    throw error;
  }
  const result = await convertPdfResultToElpx(
    pdf,
    basename(inputPath),
    headingOptions(args),
    progress => progressLogger(progress, i18n),
  );
  const scanned = pdf.pages - pdf.textPages;
  if (scanned > 0 && !args.ocr && !args.json) {
    stderr.write(`${i18n.t('warn.pdfScanned', { count: scanned, file: basename(inputPath) })}\n`);
  }
  return { ...result, details: { pdfPages: pdf.pages, ocrPages: pdf.ocrPages } };
}

async function importLatex(args: ParsedArgs, inputPath: string, inputFile: File, i18n: CliTranslator): Promise<ImportedElpx> {
  const result = await convertLatexToElpx(
    inputFile,
    headingOptions(args),
    progress => progressLogger(progress, i18n),
    diskAssetResolver(inputPath),
  );
  const { unrecognized, missingImages } = result;
  if (unrecognized.length > 0 && !args.json) {
    stderr.write(`${i18n.t('warn.latexUnrecognized', { file: basename(inputPath), list: unrecognized.join(', ') })}\n`);
  }
  warnMissingImages(args, inputPath, missingImages, i18n);
  return { ...result, details: { unrecognized, missingImages } };
}

async function importHtml(args: ParsedArgs, inputPath: string, inputFile: File, i18n: CliTranslator): Promise<ImportedElpx> {
  const result = await convertHtmlToElpxProject(
    inputFile,
    headingOptions(args),
    progress => progressLogger(progress, i18n),
    diskAssetResolver(inputPath),
  );
  warnMissingImages(args, inputPath, result.missingImages, i18n);
  return { ...result, details: { missingImages: result.missingImages } };
}

async function importMarkdown(args: ParsedArgs, inputPath: string, inputFile: File, i18n: CliTranslator): Promise<ImportedElpx> {
  const { otherDocuments, ...result } = await convertMarkdownToElpx(
    inputFile,
    headingOptions(args),
    progress => progressLogger(progress, i18n),
    diskAssetResolver(inputPath),
  );
  warnMissingImages(args, inputPath, result.missingImages, i18n);
  if (otherDocuments.length > 0 && !args.json) {
    stderr.write(`${i18n.t('warn.otherDocuments', { file: basename(inputPath), list: otherDocuments.join(', ') })}\n`);
  }
  return { ...result, details: { missingImages: result.missingImages, otherDocuments } };
}

function warnMissingImages(args: ParsedArgs, inputPath: string, missingImages: string[], i18n: CliTranslator): void {
  if (missingImages.length > 0 && !args.json) {
    stderr.write(`${i18n.t('warn.missingImages', { file: basename(inputPath), list: missingImages.join(', ') })}\n`);
  }
}

/** Any input that is not an .elpx goes through one, whatever the output (ADR 0012). */
async function importToElpx(
  args: ParsedArgs,
  inputFormat: Exclude<FileFormat, 'elpx'>,
  inputPath: string,
  inputFile: File,
  i18n: CliTranslator,
): Promise<ImportedElpx> {
  const onProgress = (progress: ProgressLike) => progressLogger(progress, i18n);
  switch (inputFormat) {
    case 'elp':
      return convertElpToElpx(inputFile, onProgress);
    case 'docx':
      return convertDocxToElpx(inputFile, headingOptions(args), onProgress);
    case 'odt':
      return convertOdtToElpx(inputFile, headingOptions(args), onProgress);
    case 'markdown':
      return importMarkdown(args, inputPath, inputFile, i18n);
    case 'html':
      return importHtml(args, inputPath, inputFile, i18n);
    case 'latex':
    case 'lyx':
      return importLatex(args, inputPath, inputFile, i18n);
    case 'pdf':
      return importPdf(args, inputPath, inputFile, i18n);
  }
}

async function exportElpx(
  elpx: File,
  outputFormat: FileFormat,
  outputPath: string,
  { includeImages, ...options }: ElpxExportOptions & { includeImages: boolean },
  i18n: CliTranslator,
): Promise<{ blob: Blob; pageCount: number }> {
  const onProgress = (progress: ProgressLike) => progressLogger(progress, i18n);
  if (outputFormat === 'docx') {
    return convertElpxToDocx(elpx, options, onProgress);
  }
  if (outputFormat === 'odt') {
    return convertElpxToOdt(elpx, options, onProgress);
  }
  if (outputFormat === 'markdown') {
    const zipped = extname(outputPath).toLowerCase() === '.zip';
    const images = zipped ? 'zip' : includeImages ? 'embedded' : 'none';
    return convertElpxToMarkdown(elpx, { images, ...options }, onProgress);
  }
  const html = await convertElpxToHtml(elpx, { ...options, useRenderedPages: false }, onProgress);
  const title = basename(outputPath);
  const blob = await buildPdfBlobFromPrintableHtml(buildPrintableHtmlDocument(html.html, { title }), { title }, onProgress);
  return { blob, pageCount: html.pageCount };
}

async function runConvert(args: ParsedArgs): Promise<void> {
  installCliRuntime();
  const i18n = createCliTranslator(args.locale);
  const inputPath = args.inputPath!;
  const outputPath = args.outputPath!;
  const inputFormat = await detectInputFormat(inputPath, i18n.t);
  const outputFormat = detectOutputFormat(outputPath, i18n.t);
  if (resolve(inputPath) === resolve(outputPath)) {
    throw new Error(i18n.t('error.samePath', { file: basename(inputPath) }));
  }
  if (!isSupportedConversion(inputFormat, outputFormat)) {
    const key = inputFormat === outputFormat ? 'error.sameFormat' : 'error.unsupportedConversion';
    throw new Error(i18n.t(key, { input: inputFormat, output: outputFormat }));
  }
  validateStructure({ h1: args.h1, h2: args.h2, h3: args.h3, h4: args.h4 }, i18n.t);

  const inputFile = await readInputFile(inputPath, inputFormat);
  const summary = { input: resolve(inputPath), output: resolve(outputPath), inputFormat, outputFormat };
  let elpx = inputFile;
  let imported: ImportedElpx | undefined;
  if (inputFormat !== 'elpx') {
    imported = await importToElpx(args, inputFormat, inputPath, inputFile, i18n);
    if (outputFormat === 'elpx') {
      await writeBlob(outputPath, imported.blob);
      const { pageCount, blockCount, details } = imported;
      printConvertResult(args.json, { ...summary, pageCount, blockCount, ...details }, i18n.t);
      return;
    }
    elpx = new File([imported.blob], imported.filename, { type: buildMime('elpx') });
  } else if (!args.json) {
    await warnIfNewerThanRuntime(inputFile, i18n.t);
  }

  // In a .pdf, --pages has already chosen among the pages of the PDF itself.
  const pageRefs = inputFormat === 'pdf' ? [] : args.pages;
  const selectedPageIds = await loadSelectedPageIds(elpx, pageRefs, args.pageIds);
  let leftOut: LeftOut = { activities: [], hidden: false };
  const { blob, pageCount } = await exportElpx(elpx, outputFormat, outputPath, {
    selectedPageIds: selectedPageIds.length > 0 ? selectedPageIds : undefined,
    includeImages: args.includeImages,
    includeHidden: args.includeHidden,
    invented: imported?.invented,
    onLeftOut: found => {
      leftOut = found;
    },
  }, i18n);
  await writeBlob(outputPath, blob);
  // Only a project of eXeLearning has activities, or anything hidden.
  const isProject = inputFormat === 'elpx' || inputFormat === 'elp';
  if (isProject && !args.json) {
    const file = basename(inputPath);
    if (leftOut.hidden) {
      stderr.write(`${i18n.t('warn.hiddenLeftOut', { file })}\n`);
    }
    if (leftOut.activities.length > 0) {
      stderr.write(`${i18n.t('warn.activitiesLeftOut', { file, list: leftOut.activities.join(', ') })}\n`);
    }
  }
  printConvertResult(args.json, { ...summary, pageCount, ...imported?.details, ...(isProject ? { leftOut } : {}) }, i18n.t);
}

// Only newer projects are worth a warning: older ones convert fine, as every
// release from 4.0.0 on has shown. A project from a release this build does not
// know may carry elements the conversion drops without saying anything.
async function warnIfNewerThanRuntime(inputFile: File, t: CliTranslator['t']): Promise<void> {
  try {
    const { exeVersion } = await inspectElpx(inputFile);
    if (isNewerThanRuntime(exeVersion)) {
      stderr.write(`${t('warn.newerProject', { version: exeVersion!, runtime: EXE_RUNTIME_VERSION })}\n`);
    }
  } catch {
    // Inspecting is only for the warning: a project that cannot be read here
    // will fail with its own message further down.
  }
}

async function loadSelectedPageIds(inputFile: File, pageRefs: string[], pageIds: string[]): Promise<string[]> {
  if (pageRefs.length === 0 && pageIds.length === 0) {
    return [];
  }

  const pages = buildPageRefs((await inspectElpx(inputFile)).pages);
  return resolveSelectedPageIds(pages, pageRefs, pageIds);
}

function printConvertResult(json: boolean, payload: Record<string, unknown>, t: CliTranslator['t']): void {
  if (json) {
    stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }

  stdout.write(`${t('result.written', { output: String(payload.output) })}\n`);
}

function expandGlobs(paths: string[]): string[] {
  const result: string[] = [];
  for (const p of paths) {
    if (/[*?[\]{]/.test(p)) {
      const expanded = globSync(p);
      result.push(...expanded);
    } else {
      result.push(p);
    }
  }
  return result;
}

function isSupportedConversion(inputFormat: FileFormat, outputFormat: FileFormat): boolean {
  const outputs: FileFormat[] = ['elpx', 'docx', 'odt', 'markdown', 'pdf'];
  return inputFormat !== outputFormat && outputs.includes(outputFormat);
}

function deriveOutputPath(inputPath: string, toFormat: string, outDir?: string): string {
  const base = basename(inputPath, extname(inputPath));
  const ext = toFormat === 'markdown' ? 'md' : toFormat;
  const filename = `${base}.${ext}`;
  if (outDir) {
    return resolve(outDir, filename);
  }
  return resolve(dirname(inputPath), filename);
}

async function runBatch(args: ParsedArgs): Promise<void> {
  const i18n = createCliTranslator(args.locale);
  const inputPaths = expandGlobs(args.inputPaths!);
  const toRaw = args.to!;

  const toFormat = detectOutputFormat(`output.${toRaw}`, i18n.t);

  const eligible: string[] = [];
  for (const inputPath of inputPaths) {
    try {
      if (isSupportedConversion(await detectInputFormat(inputPath, i18n.t), toFormat)) {
        eligible.push(inputPath);
      }
    } catch {
      // Not convertible: reported as skipped below.
    }
  }

  // Skipping is deliberate for globs like "*.docx --to pdf", but doing it in
  // silence hides typos: an unknown option taken as a filename disappeared
  // without a word while the conversion wrote to its default destination.
  if (!args.json) {
    for (const inputPath of inputPaths) {
      if (!eligible.includes(inputPath)) {
        stderr.write(i18n.t('warn.skippedInput', { file: basename(inputPath), format: toRaw }) + '\n');
      }
    }
  }

  let count = 0;
  for (const inputPath of eligible) {
    if (!args.json) {
      stderr.write(`[${count + 1}/${eligible.length}] ${basename(inputPath)}\n`);
    }
    const outputPath = deriveOutputPath(inputPath, toRaw, args.outDir);
    await runConvert({ ...args, command: 'convert', inputPath, outputPath });
    count += 1;
  }

  if (!args.json) {
    stdout.write(`${i18n.t('result.batchDone', { count })}\n`);
  }
}

let currentCliTranslator = createCliTranslator('en');
let lastProgressSignature = '';

function formatConsoleArgs(args: unknown[]): string {
  return args.map(value => (typeof value === 'string' ? value : String(value))).join(' ');
}

function shouldSuppressCliConsoleMessage(message: string): boolean {
  const normalized = message.trim();
  return (
    normalized.startsWith('[SharedImporters]') ||
    normalized.startsWith('[SharedExporters]') ||
    normalized.startsWith('[BrowserAssetProvider]') ||
    normalized.startsWith('[BaseExporter] Internal link target not found:')
  );
}

function installCliConsoleFilter(): void {
  const wrap = (original: ConsoleMethod): ConsoleMethod =>
    (...args: unknown[]) => {
      const message = formatConsoleArgs(args);
      if (shouldSuppressCliConsoleMessage(message)) {
        return;
      }
      original(...args);
    };

  console.log = wrap(console.log.bind(console));
  console.warn = wrap(console.warn.bind(console));
}

async function main(): Promise<void> {
  const locale = resolveCliLocale(process.argv.slice(2));
  currentCliTranslator = createCliTranslator(locale);
  installCliConsoleFilter();
  const args = parseArgs(process.argv.slice(2), currentCliTranslator.t, locale);
  lastProgressSignature = '';
  if (args.command === 'help') {
    printHelp(currentCliTranslator.t);
    return;
  }
  if (args.command === 'version') {
    stdout.write(`${CLI_VERSION}\n`);
    return;
  }
  if (args.command === 'update') {
    await runUpdate({ current: CLI_VERSION, locale, check: args.checkUpdate, json: args.json, outDir: args.outDir });
    return;
  }
  const updateController = new AbortController();
  if (autoCheckAllowed({ ...args, disabled: args.noUpdateCheck })) {
    void automaticCheck(CLI_VERSION, locale, updateController.signal);
  }
  try {
    if (args.command === 'inspect') {
      await runInspect(args.inputPath!, args.json);
      return;
    }
    if (args.command === 'batch') {
      await runBatch(args);
      return;
    }
    await runConvert(args);
  } finally {
    updateController.abort();
  }
}

await main().catch(error => {
  // A known failure is told in plain words; the technical detail, only on request.
  const known = (error as { code?: string } | null)?.code === 'EXECONVERT_PDF_LIBRARIES';
  const message = known ? currentCliTranslator.t('error.pdfLibraries') : error instanceof OdtImportError ? currentCliTranslator.t(error.key) : error instanceof Error ? error.message : String(error);
  stderr.write(`${currentCliTranslator.t('error.prefix', { message })}\n`);
  const cause = (error as { cause?: unknown } | null)?.cause;
  if (known && process.env.EXECONVERT_DEBUG && cause) {
    stderr.write(`${cause instanceof Error ? cause.message : String(cause)}\n`);
  }
  process.exit(1);
});
