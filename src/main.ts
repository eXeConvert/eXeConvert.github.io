import './style.css';
import { version as PKG_VERSION } from '../package.json';
import {
  buildPdfBlobFromPrintableHtml,
  buildPrintableHtmlDocument,
  convertHtmlToDocxResult,
  convertElpxToHtml,
  inspectElpx,
  type ConvertProgress,
  type ElpxExportOptions,
  type ElpxHtmlResult,
  type ElpxPageInfo,
  type LeftOut,
} from './converter';
import { convertDocxToElpx, type DocxImportProgress, type Heading1Mode, type HeadingMode } from './docx-import';
import { convertElpxToMarkdown, type MarkdownImages } from './elpx-markdown';
import { convertHtmlToElpxProject, countSitePages } from './html-import';
import { inspectFileNeeds, type FileNeeds, type InspectedKind } from './file-needs';
import { FORMAT_HELP, type HelpTopic } from './format-help';
import { detectZipContentKind, unwrapProject } from './import-files';
import { convertElpToElpx } from './legacy-elp';
import { convertMarkdownToElpx } from './markdown-import';
import { convertPdfResultToElpx, openPdfDialog, type PdfImportResult } from './pdf-import';
import { createI18n, persistLocale, resolveInitialLocale, type Locale } from './i18n';
import MarkdownIt from 'markdown-it';
// @ts-expect-error markdown-it-texmath does not ship TypeScript declarations.
import texmath from 'markdown-it-texmath';
import temml from 'temml';

interface FilePickerWindow extends Window {
  showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: Array<{
    description?: string;
    accept: Record<string, string[]>;
  }>;
}

interface FileSystemFileHandle {
  createWritable(): Promise<FileSystemWritableFileStream>;
}

interface FileSystemWritableFileStream {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}

interface PendingSaveTarget {
  handle: FileSystemFileHandle;
  filename: string;
}

type InputKind = 'docx' | 'odt' | 'markdown' | 'html' | 'latex' | 'lyx' | 'pdf' | 'elpx' | 'elp';
type ConversionKind = 'docx' | 'odt' | 'markdown' | 'elpx' | 'pdf';
type OutputKind = ConversionKind;
type MarkdownPreviewMode = 'formatted' | 'source';

interface IntermediateElpxSave {
  blob: Blob;
  filename: string;
  pageCount: number;
  blockCount?: number;
  previewHtml?: string;
  previewPages?: Record<string, string>;
  previewStartPath?: string;
}

interface PreparedConversion {
  signature: string;
  kind: ConversionKind;
  blob: Blob | null;
  filename: string;
  pageCount: number;
  blockCount?: number;
  previewType: 'html' | 'markdown' | 'pdf';
  previewContent: string;
  /** Images a zipped Markdown document names, as data: URLs by path. */
  previewImages?: ReadonlyMap<string, string>;
  previewPages?: Record<string, string>;
  previewStartPath?: string;
  intermediateElpx?: IntermediateElpxSave;
  /** What the conversion left out, as notices already in HTML. */
  notices?: string[];
}

interface CachedElpxHtml {
  signature: string;
  mode: 'rendered' | 'static';
  html: string;
  pageCount: number;
  title: string;
  language: string;
  leftOut: LeftOut;
}

const app = document.querySelector<HTMLDivElement>('#app');

if (!app) {
  throw new Error('No se ha encontrado el contenedor principal.');
}

const APP_VERSION = `v${PKG_VERSION}`;
const locale = resolveInitialLocale();
const { t } = createI18n(locale);

const materialSymbolsHref =
  'https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,500,0,0';
if (!document.querySelector(`link[href="${materialSymbolsHref}"]`)) {
  const materialSymbolsLink = document.createElement('link');
  materialSymbolsLink.rel = 'stylesheet';
  materialSymbolsLink.href = materialSymbolsHref;
  document.head.append(materialSymbolsLink);
}

// On a phone nothing can be dropped.
const emptyDropTitle = t(window.matchMedia('(hover: none)').matches ? 'drop.titleTouch' : 'drop.title');

const INPUT_EXTENSIONS = ['.elpx', '.elp', '.docx', '.odt', '.pdf', '.md', '.html', '.tex', '.lyx'];

app.innerHTML = `
  <main class="shell">
    <section class="hero" aria-label="${escapeAttribute(t('app.heroAria'))}">
      <div class="hero-top">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">
            <img src="./favicon.svg" alt="" />
          </span>
          <div class="brand-copy">
            <h1>eXeConvert</h1>
            <p class="subtitle">${t('app.subtitle')}</p>
          </div>
        </div>
        <div class="locale-picker">
          <select id="language-select" aria-label="${escapeAttribute(t('lang.label'))}">
            <option value="es" ${locale === 'es' ? 'selected' : ''}>${t('lang.es')}</option>
            <option value="ca" ${locale === 'ca' ? 'selected' : ''}>${t('lang.ca')}</option>
            <option value="en" ${locale === 'en' ? 'selected' : ''}>${t('lang.en')}</option>
          </select>
          <button type="button" class="theme-toggle" data-theme-toggle title="${escapeAttribute(t('theme.toggle'))}" aria-label="${escapeAttribute(t('theme.toggle'))}">
            <svg viewBox="0 0 24 24" aria-hidden="true"></svg>
          </button>
        </div>
      </div>
    </section>

    <section class="panel">
      <form id="conversion-form" class="form">
        <div id="drop-field" class="dropzone" tabindex="0" role="button" aria-describedby="drop-help">
          <input id="file-input" type="file" accept=".elp,.elpx,.zip,.docx,.odt,.md,.markdown,.mdown,.txt,.html,.htm,.tex,.lyx,.pdf" hidden />
          <span class="material-symbols-rounded dropzone-icon" aria-hidden="true">upload_file</span>
          <p id="file-name" class="dropzone-title">${emptyDropTitle}</p>
          <button id="pick-button" type="button">
            <span class="btn-label">${t('button.openFile')}</span>
          </button>
          <div id="drop-help" class="drop-help">
            <p class="format-list">${INPUT_EXTENSIONS.map(extension => `<code>${extension}</code>`).join(' ')}</p>
            <p>${t('drop.help')}</p>
            <button type="button" class="ghost-button help-button" data-help="">
              <span class="material-symbols-rounded" aria-hidden="true">help</span>
              <span class="btn-label">${t('app.helpLink')}</span>
            </button>
            <p class="drop-private">${t('drop.private')}</p>
          </div>
        </div>

        <div id="file-needs" class="notices" role="status" hidden></div>

        <div id="output-field" class="field" hidden>
          <span>${t('output.title')}</span>
          <div class="format-tiles" role="radiogroup" aria-label="${escapeAttribute(t('output.aria'))}">
            <label id="output-option-elpx" class="format-tile" hidden>
              <input type="radio" name="output-kind" value="elpx" />
              <img src="./info/elpx-icon.png" alt="" />
              <span class="format-tile-name">${t('output.elpx')}</span>
              <span class="format-tile-extension">.elpx</span>
            </label>
            <label id="output-option-docx" class="format-tile">
              <input type="radio" name="output-kind" value="docx" checked />
              <img src="./info/docx.svg" alt="" />
              <span class="format-tile-name">${t('output.docx')}</span>
              <span class="format-tile-extension">.docx</span>
            </label>
            <label id="output-option-odt" class="format-tile">
              <input type="radio" name="output-kind" value="odt" />
              <img src="./info/odt.svg" alt="" />
              <span class="format-tile-name">${t('output.odt')}</span>
              <span class="format-tile-extension">.odt</span>
            </label>
            <label id="output-option-pdf" class="format-tile">
              <input type="radio" name="output-kind" value="pdf" />
              <img src="./info/pdf.svg" alt="" />
              <span class="format-tile-name">${t('output.pdf')}</span>
              <span class="format-tile-extension">.pdf</span>
            </label>
            <label id="output-option-markdown" class="format-tile">
              <input type="radio" name="output-kind" value="markdown" />
              <img src="./info/markdown.svg" alt="" />
              <span class="format-tile-name">${t('output.md')}</span>
              <span class="format-tile-extension">.md</span>
            </label>
          </div>
        </div>

        <p id="detected-help" class="field-help" hidden></p>

        <div id="legacy-save-field" class="field" hidden>
          <span>${t('legacySave.title')}</span>
          <label class="checkbox-row">
            <input id="legacy-save-elpx" type="checkbox" />
            <span>${t('legacySave.include')}</span>
          </label>
          <p class="field-help">${t('legacySave.help')}</p>
        </div>

        <details id="page-selection-field" class="field" hidden>
          <summary>${t('pages.title')}</summary>
          <div class="page-selection-actions">
            <button id="pages-all" type="button" class="ghost-button">
              <span class="material-symbols-rounded" aria-hidden="true">done_all</span>
              <span class="btn-label">${t('pages.all')}</span>
            </button>
            <button id="pages-none" type="button" class="ghost-button">
              <span class="material-symbols-rounded" aria-hidden="true">remove_done</span>
              <span class="btn-label">${t('pages.none')}</span>
            </button>
          </div>
          <div id="page-selection-list" class="page-selection-list"></div>
          <p id="page-selection-help" class="field-help">
            ${t('pages.help')}
          </p>
        </details>

        <details id="structure-field" class="field" hidden>
          <summary>${t('structure.title')}</summary>
          <table class="mapping-table">
            <thead>
              <tr>
                <th>${t('structure.level')}</th>
                <th>${t('structure.target')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row"><code>${t('structure.heading1')}</code></th>
                <td>
                  <select id="heading1-mode">
                    <option value="page" selected>${t('structure.h1.page')}</option>
                    <option value="resource">${t('structure.h1.resource')}</option>
                  </select>
                </td>
              </tr>
              <tr>
                <th scope="row"><code>${t('structure.heading2')}</code></th>
                <td>
                  <select id="heading2-mode">
                    <option value="block" selected>${t('structure.block')}</option>
                    <option value="page">${t('structure.subpage')}</option>
                  </select>
                </td>
              </tr>
              <tr>
                <th scope="row"><code>${t('structure.heading3')}</code></th>
                <td>
                  <select id="heading3-mode">
                    <option value="block" selected>${t('structure.block')}</option>
                    <option value="page">${t('structure.subpage')}</option>
                  </select>
                </td>
              </tr>
              <tr>
                <th scope="row"><code>${t('structure.heading4')}</code></th>
                <td>
                  <select id="heading4-mode">
                    <option value="block" selected>${t('structure.block')}</option>
                    <option value="page">${t('structure.subpage')}</option>
                  </select>
                </td>
              </tr>
            </tbody>
          </table>
          <p class="field-help">
            ${t('structure.help.chain')}
          </p>
          <p class="field-help">
            ${t('structure.help.shift')}
          </p>
        </details>

        <div id="hidden-content-field" class="field" hidden>
          <span>${t('hidden.title')}</span>
          <label class="checkbox-row">
            <input id="include-hidden" type="checkbox" />
            <span>${t('hidden.include')}</span>
          </label>
        </div>

        <div id="markdown-images-field" class="field" hidden>
          <span>${t('mdImages.title')}</span>
          ${(['none', 'zip', 'embedded'] as const)
            .map(
              mode => `
          <label class="checkbox-row">
            <input type="radio" name="markdown-images" value="${mode}" ${mode === 'none' ? 'checked' : ''} />
            <span>${t(`mdImages.${mode}`)}</span>
          </label>`,
            )
            .join('')}
        </div>

        <div class="actions">
          <button id="preview-button" type="button" disabled hidden>
            <span class="material-symbols-rounded" aria-hidden="true">sync_alt</span>
            <span class="btn-label">${t('button.preview')}</span>
          </button>
          <button id="save-intermediate-button" type="button" hidden>
            <span class="material-symbols-rounded" aria-hidden="true">save</span>
            <span class="btn-label">${t('button.saveElpx')}</span>
          </button>
          <button id="submit-button" type="submit" disabled hidden>
            <span class="material-symbols-rounded" aria-hidden="true">save</span>
            <span class="btn-label">${t('button.save')}</span>
          </button>
        </div>
      </form>

      <div id="progress-shell" class="progress-shell" hidden aria-hidden="true">
        <div class="progress-track">
          <div id="progress-bar" class="progress-bar"></div>
        </div>
      </div>
      <div class="status-shell">
        <span id="status-spinner" class="status-spinner" hidden aria-hidden="true"></span>
        <p id="status" class="status" aria-live="polite" hidden></p>
      </div>

      <div id="conversion-notices" class="notices" role="status" hidden></div>

      <div id="preview-field" class="field preview-field" hidden>
        <div class="preview-heading">
          <span>${t('preview.title')}</span>
          <button id="preview-popout-button" type="button" class="ghost-button" hidden>
            <span class="material-symbols-rounded" aria-hidden="true">open_in_new</span>
            <span class="btn-label">${t('preview.openWindow')}</span>
          </button>
        </div>
        <p class="field-help">${t('preview.help')}</p>
        <div id="preview-markdown-mode-field" class="preview-mode" hidden>
          <span class="preview-mode-label">${t('preview.markdownMode')}</span>
          <div class="preview-mode-actions" role="group" aria-label="${escapeAttribute(t('preview.markdownMode'))}">
            <button id="preview-markdown-formatted" type="button" class="ghost-button preview-mode-button">
              ${t('preview.markdownFormatted')}
            </button>
            <button id="preview-markdown-source" type="button" class="ghost-button preview-mode-button">
              ${t('preview.markdownSource')}
            </button>
          </div>
        </div>
        <iframe id="preview-frame" class="preview-frame" title="${escapeAttribute(t('preview.iframeTitle'))}"></iframe>
        <pre id="preview-markdown" class="preview-markdown" hidden></pre>
      </div>
    </section>

    <p class="more-links">
      <a href="./info/index.html?lang=${locale}" target="_blank" rel="noopener">
        <span class="material-symbols-rounded" aria-hidden="true">image</span>
        <span>${t('app.infographicLink')}</span>
      </a>
      <a href="./info/cli.html?lang=${locale}" target="_blank" rel="noopener">
        <span class="material-symbols-rounded" aria-hidden="true">terminal</span>
        <span>${t('app.cliLink')}</span>
      </a>
    </p>

    <footer class="app-footer">
      <p class="app-footer-meta">
        ${t('footer.version', { version: APP_VERSION })}
        <a href="https://jjdeharo.github.io/" target="_blank" rel="noopener noreferrer">Juan José de Haro</a>
        ·
        <a href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noopener noreferrer">${t('footer.license')}</a>
        ·
        <a href="https://github.com/eXeConvert/eXeConvert.github.io" target="_blank" rel="noopener noreferrer">${t('footer.repo')}</a>
        ·
        <a href="https://github.com/eXeConvert/eXeConvert.github.io/issues" target="_blank" rel="noopener noreferrer">${t('footer.issues')}</a>
      </p>
      <p class="app-footer-note">
        ${t('footer.note.independent')}
      </p>
      <p class="app-footer-note app-footer-note--privacy">
        ${t('footer.note.thirdParty')}
        <a href="./THIRD_PARTY_NOTICES.md" target="_blank" rel="noopener noreferrer">THIRD_PARTY_NOTICES</a>
        ·
        <a id="privacy-button" href="#">${t('footer.note.privacyLink')}</a>.
        <span id="privacy-popover" class="footer-popover" hidden>${t('footer.note.privacy')}</span>
      </p>
    </footer>
  </main>

  <dialog id="format-help" class="format-help" aria-labelledby="format-help-title">
    <div class="format-help-heading">
      <h2 id="format-help-title">${t('help.title')}</h2>
      <button type="button" class="ghost-button" data-help-close>
        <span class="material-symbols-rounded" aria-hidden="true">close</span>
        <span class="btn-label">${t('help.close')}</span>
      </button>
    </div>
    <p>${t('help.intro')}</p>
    ${FORMAT_HELP[locale]
      .map(
        entry => `
    <details name="format-help" data-topic="${entry.topic}">
      <summary><strong>${entry.title}</strong> <span>${entry.summary}</span></summary>
      <ul>${entry.points.map(point => `<li>${point}</li>`).join('')}</ul>
    </details>`,
      )
      .join('')}
  </dialog>
`;

const form = document.querySelector<HTMLFormElement>('#conversion-form')!;
const dropField = document.querySelector<HTMLDivElement>('#drop-field')!;
const pickButton = document.querySelector<HTMLButtonElement>('#pick-button')!;
const languageSelect = document.querySelector<HTMLSelectElement>('#language-select')!;
const fileInput = document.querySelector<HTMLInputElement>('#file-input')!;
const fileNameElement = document.querySelector<HTMLParagraphElement>('#file-name')!;
const detectedHelp = document.querySelector<HTMLParagraphElement>('#detected-help')!;
const fileNeedsBox = document.querySelector<HTMLDivElement>('#file-needs')!;
const conversionNoticesBox = document.querySelector<HTMLDivElement>('#conversion-notices')!;
const formatHelp = document.querySelector<HTMLDialogElement>('#format-help')!;
const outputField = document.querySelector<HTMLDivElement>('#output-field')!;
const outputOptionElpx = document.querySelector<HTMLLabelElement>('#output-option-elpx')!;
const outputOptionDocx = document.querySelector<HTMLLabelElement>('#output-option-docx')!;
const outputOptionOdt = document.querySelector<HTMLLabelElement>('#output-option-odt')!;
const outputOptionMarkdown = document.querySelector<HTMLLabelElement>('#output-option-markdown')!;
const outputOptionPdf = document.querySelector<HTMLLabelElement>('#output-option-pdf')!;
const pageSelectionField = document.querySelector<HTMLDetailsElement>('#page-selection-field')!;
const pageSelectionList = document.querySelector<HTMLDivElement>('#page-selection-list')!;
const pageSelectionHelp = document.querySelector<HTMLParagraphElement>('#page-selection-help')!;
const pagesAllButton = document.querySelector<HTMLButtonElement>('#pages-all')!;
const pagesNoneButton = document.querySelector<HTMLButtonElement>('#pages-none')!;
const outputRadioElements = document.querySelectorAll<HTMLInputElement>('input[name="output-kind"]');
const structureField = document.querySelector<HTMLDetailsElement>('#structure-field')!;
const hiddenContentField = document.querySelector<HTMLDivElement>('#hidden-content-field')!;
const includeHidden = document.querySelector<HTMLInputElement>('#include-hidden')!;
const markdownImagesField = document.querySelector<HTMLDivElement>('#markdown-images-field')!;
const legacySaveField = document.querySelector<HTMLDivElement>('#legacy-save-field')!;
const previewField = document.querySelector<HTMLDivElement>('#preview-field')!;
const previewMarkdownModeField = document.querySelector<HTMLDivElement>('#preview-markdown-mode-field')!;
const previewMarkdownFormattedButton = document.querySelector<HTMLButtonElement>('#preview-markdown-formatted')!;
const previewMarkdownSourceButton = document.querySelector<HTMLButtonElement>('#preview-markdown-source')!;
const previewPopoutButton = document.querySelector<HTMLButtonElement>('#preview-popout-button')!;
const previewFrame = document.querySelector<HTMLIFrameElement>('#preview-frame')!;
const previewMarkdown = document.querySelector<HTMLPreElement>('#preview-markdown')!;
const heading1Mode = document.querySelector<HTMLSelectElement>('#heading1-mode')!;
const heading2Mode = document.querySelector<HTMLSelectElement>('#heading2-mode')!;
const heading3Mode = document.querySelector<HTMLSelectElement>('#heading3-mode')!;
const heading4Mode = document.querySelector<HTMLSelectElement>('#heading4-mode')!;
const previewButton = document.querySelector<HTMLButtonElement>('#preview-button')!;
const saveIntermediateButton = document.querySelector<HTMLButtonElement>('#save-intermediate-button')!;
const submitButton = document.querySelector<HTMLButtonElement>('#submit-button')!;
const progressShell = document.querySelector<HTMLDivElement>('#progress-shell')!;
const progressBar = document.querySelector<HTMLDivElement>('#progress-bar')!;
const statusSpinner = document.querySelector<HTMLSpanElement>('#status-spinner')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
const privacyButton = document.querySelector<HTMLAnchorElement>('#privacy-button');
const privacyPopover = document.querySelector<HTMLSpanElement>('#privacy-popover');
previewField.dataset.staleMessage = t('preview.stale');
previewField.dataset.busyMessage = t('preview.generating');

if (outputRadioElements.length === 0) {
  throw new Error('No se ha podido inicializar la interfaz.');
}

privacyButton?.addEventListener('click', event => {
  event.preventDefault();
  if (!privacyPopover) return;
  privacyPopover.hidden = !privacyPopover.hidden;
});

document.addEventListener('click', event => {
  if (!privacyPopover || privacyPopover.hidden) return;
  const target = event.target;
  if (
    target instanceof Node &&
    !privacyPopover.contains(target) &&
    !privacyButton?.contains(target)
  ) {
    privacyPopover.hidden = true;
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && privacyPopover && !privacyPopover.hidden) {
    privacyPopover.hidden = true;
  }
});

let selectedFile: File | null = null;
let selectedKind: InputKind | null = null;
// Pages of the site in a .zip, to say so before converting; 1 for a single page.
let detectedSitePages = 1;
let fileNeeds: FileNeeds | null = null;
let selectedElpxPages = new Set<string>();
let availableElpxPages: ElpxPageInfo[] = [];
let projectHasHidden = false;
let pageInspectionSequence = 0;
let autoPreviewSequence = 0;
let preparedConversion: PreparedConversion | null = null;
let legacyIntermediateElpx: IntermediateElpxSave | null = null;
// What the PDF dialog returned for the selected file (ADR 0007).
let pdfResult: PdfImportResult | null = null;

class PdfCancelledError extends Error {}

const IMPORT_KINDS: ReadonlySet<InputKind> = new Set(['docx', 'odt', 'markdown', 'html', 'latex', 'lyx', 'pdf']);

function isImportKind(kind: InputKind | null): kind is 'docx' | 'odt' | 'markdown' | 'html' | 'latex' | 'lyx' | 'pdf' {
  return kind !== null && IMPORT_KINDS.has(kind);
}
let cachedElpxHtml: CachedElpxHtml | null = null;
let previewVirtualPages: Record<string, string> | null = null;
let previewCurrentPath = 'index.html';
let markdownPreviewMode: MarkdownPreviewMode = 'formatted';
const idlePreviewLabel = t('button.preview');
const idleSaveLabel = t('button.save');
const markdownPreview = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: false,
  breaks: false,
});

markdownPreview.use(texmath, {
  engine: {
    renderToString(content: string, options?: { displayMode?: boolean }) {
      return temml.renderToString(content.trim(), {
        displayMode: options?.displayMode,
        throwOnError: false,
      });
    },
  },
  delimiters: ['dollars', 'beg_end'],
});

function fallbackIntermediateElpx(conversion: PreparedConversion): IntermediateElpxSave | null {
  if (!conversion.blob) {
    return null;
  }

  return {
    blob: conversion.blob,
    filename: conversion.filename,
    pageCount: conversion.pageCount,
    blockCount: conversion.blockCount,
    previewHtml: conversion.previewType === 'html' ? conversion.previewContent : undefined,
    previewPages: conversion.previewPages,
    previewStartPath: conversion.previewStartPath,
  };
}

function revokePreparedPreviewUrl(conversion: PreparedConversion | null): void {
  if (conversion?.previewType === 'pdf' && conversion.previewContent) {
    URL.revokeObjectURL(conversion.previewContent);
  }
}

languageSelect.addEventListener('change', () => {
  const value = languageSelect.value;
  if (value === locale || (value !== 'es' && value !== 'ca' && value !== 'en')) {
    return;
  }
  persistLocale(value as Locale);
  window.location.reload();
});

pickButton.addEventListener('click', () => {
  fileInput.click();
});

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0] || null;
  handleSelectedFile(file);
});

dropField.addEventListener('click', event => {
  const target = event.target as HTMLElement;
  if (target.closest('button')) {
    return;
  }
  fileInput.click();
});

dropField.addEventListener('keydown', event => {
  // The buttons inside answer to the keyboard by themselves.
  if (event.target !== dropField) {
    return;
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    fileInput.click();
  }
});

dropField.addEventListener('dragover', event => {
  event.preventDefault();
  dropField.classList.add('drop-active');
});

dropField.addEventListener('dragleave', () => {
  dropField.classList.remove('drop-active');
});

dropField.addEventListener('drop', event => {
  event.preventDefault();
  dropField.classList.remove('drop-active');
  const file = event.dataTransfer?.files?.[0] || null;
  handleSelectedFile(file);
});

heading1Mode.addEventListener('change', () => {
  syncStructureControls();
  invalidatePreparedConversion();
});

heading2Mode.addEventListener('change', () => {
  syncStructureControls();
  invalidatePreparedConversion();
});

heading3Mode.addEventListener('change', () => {
  syncStructureControls();
  invalidatePreparedConversion();
});

heading4Mode.addEventListener('change', () => {
  invalidatePreparedConversion();
});

includeHidden.addEventListener('change', () => {
  // The hidden pages come and go from the list; the rest keep their mark.
  for (const page of availableElpxPages.filter(page => page.hidden)) {
    if (includeHidden.checked) {
      selectedElpxPages.add(page.id);
    } else {
      selectedElpxPages.delete(page.id);
    }
  }
  renderPageSelectionList();
  invalidatePreparedConversion();
});

markdownImagesField.addEventListener('change', () => {
  invalidatePreparedConversion();
});

for (const radio of outputRadioElements) {
  radio.addEventListener('change', () => {
    syncOutputControls();
    syncDetectedMessage();
    showFileNeeds();
    invalidatePreparedConversion();
  });
}

pagesAllButton.addEventListener('click', () => {
  selectedElpxPages = new Set(listedElpxPages().map(page => page.id));
  renderPageSelectionList();
});

pagesNoneButton.addEventListener('click', () => {
  selectedElpxPages.clear();
  renderPageSelectionList();
});

pageSelectionList.addEventListener('change', event => {
  const target = event.target as HTMLInputElement;
  if (!target || target.type !== 'checkbox') {
    return;
  }

  const pageId = target.dataset.pageId;
  if (!pageId) {
    return;
  }

  if (target.checked) {
    selectedElpxPages.add(pageId);
  } else {
    selectedElpxPages.delete(pageId);
  }

  invalidatePreparedConversion();
  refreshPageSelectionHelp();
});

previewPopoutButton.addEventListener('click', () => {
  if (!preparedConversion) {
    return;
  }
  openPreviewInWindow(preparedConversion);
});

previewFrame.addEventListener('load', () => {
  bindPreviewFrameNavigation();
});

previewMarkdownFormattedButton.addEventListener('click', () => {
  markdownPreviewMode = 'formatted';
  syncMarkdownPreviewModeButtons();
  if (preparedConversion?.previewType === 'markdown') {
    renderPreview(preparedConversion);
  }
});

previewMarkdownSourceButton.addEventListener('click', () => {
  markdownPreviewMode = 'source';
  syncMarkdownPreviewModeButtons();
  if (preparedConversion?.previewType === 'markdown') {
    renderPreview(preparedConversion);
  }
});

previewButton.addEventListener('click', async () => {
  if (!selectedFile || !selectedKind) {
    setStatus(t('status.selectFileFirst'));
    return;
  }

  setBusyState(true);
  try {
    const nextConversion = await prepareCurrentConversion(selectedFile, selectedKind);
    revokePreparedPreviewUrl(preparedConversion);
    preparedConversion = nextConversion;
    if (selectedKind === 'elp') {
      legacyIntermediateElpx = preparedConversion.intermediateElpx || fallbackIntermediateElpx(preparedConversion);
    }
    renderPreview(preparedConversion);
    syncDetectedMessage();
    showNotices(conversionNoticesBox, preparedConversion.notices ?? []);
    setStatus(t('status.previewReady'));
  } catch (error) {
    if (error instanceof PdfCancelledError) {
      setStatus(t('status.pdfCancelled'));
      return;
    }
    const message = errorMessage(error);
    setStatus(t('status.errorPrefix', { message }), true);
  } finally {
    setBusyState(false);
    syncActionButtons();
  }
});

saveIntermediateButton.addEventListener('click', async () => {
  if (!selectedFile || !legacyIntermediateElpx) {
    return;
  }

  try {
    const saveTarget = await prepareSaveTargetForKind(selectedFile.name, 'elpx');
    const savedWithDialog = await saveBlobToTarget(
      legacyIntermediateElpx.blob,
      legacyIntermediateElpx.filename,
      saveTarget,
    );
    setStatus(savedWithDialog ? t('done.savedIntermediateElpxDialog') : t('done.savedIntermediateElpxDownload'));
  } catch (error) {
    const message = errorMessage(error);
    setStatus(t('status.errorPrefix', { message }), true);
  }
});

form.addEventListener('submit', async event => {
  event.preventDefault();

  if (!selectedFile || !selectedKind) {
    setStatus(t('status.selectFileFirst'));
    return;
  }

  const currentSignature = computeConversionSignature();
  if (!preparedConversion || preparedConversion.signature !== currentSignature) {
    setStatus(t('status.previewFirst'), true);
    syncActionButtons();
    return;
  }

  try {
    if (preparedConversion.kind === 'pdf' && !preparedConversion.blob) {
      openPrintWindowForPdf(preparedConversion);
      setStatus(t('done.export.withDialog', {
        format: t('format.pdf'),
        pages: preparedConversion.pageCount,
      }));
      return;
    }

    const saveTarget = await prepareSaveTargetForKind(selectedFile.name, preparedConversion.kind, preparedConversion.filename.endsWith('.zip'));
    const savedWithDialog = await saveBlobToTarget(preparedConversion.blob!, preparedConversion.filename, saveTarget);

    if (preparedConversion.kind === 'elpx') {
      const sourceName =
        selectedKind === 'docx'
          ? t('source.docxImport')
          : selectedKind === 'odt'
            ? t('source.odtImport')
            : selectedKind === 'markdown'
              ? t('source.mdImport')
              : selectedKind === 'html'
                ? t('source.htmlImport')
                : selectedKind === 'latex'
                  ? t('source.latexImport')
                  : selectedKind === 'lyx'
                    ? t('source.lyxImport')
                    : selectedKind === 'pdf'
                      ? t('source.pdfImport')
                      : t('source.elpImport');
      setStatus(
        savedWithDialog
          ? t('done.import.withDialog', {
              source: sourceName,
              pages: preparedConversion.pageCount,
              blocks: preparedConversion.blockCount || 0,
            })
          : t('done.import.download', {
              source: sourceName,
              pages: preparedConversion.pageCount,
              blocks: preparedConversion.blockCount || 0,
            }),
      );
      return;
    }

    const formatLabel =
      preparedConversion.kind === 'markdown'
        ? t('format.markdown')
        : preparedConversion.kind === 'pdf'
          ? t('format.pdf')
          : preparedConversion.kind === 'odt'
            ? t('format.odt')
            : t('format.docx');
    setStatus(
      savedWithDialog
        ? t('done.export.withDialog', {
            format: formatLabel,
            pages: preparedConversion.pageCount,
          })
        : t('done.export.download', {
            format: formatLabel,
            pages: preparedConversion.pageCount,
          }),
    );
  } catch (error) {
    const message = errorMessage(error);
    setStatus(t('status.errorPrefix', { message }), true);
  }
});

function handleSelectedFile(file: File | null): void {
  autoPreviewSequence += 1;
  selectedFile = file;
  legacyIntermediateElpx = null;
  pdfResult = null;
  fileNeeds = null;
  showNotices(fileNeedsBox, []);

  if (!file) {
    selectedKind = null;
    fileInput.value = '';
    showFileName(null);
    resetDetectedOptions();
    clearPageSelectionState();
    clearPreview();
    setStatus(t('status.idle'));
    return;
  }

  const kind = detectInputKind(file.name);
  showFileName(file.name);

  if (!kind) {
    rejectSelectedFile(t('status.unsupported'));
    const advice = unsupportedAdvice(file.name);
    if (advice) {
      setStatus('');
      showNotices(fileNeedsBox, [advice]);
    }
    return;
  }

  // A .zip is either an eXeLearning project or a web page with its images, and
  // only its contents tell which. A project may also come wrapped in a folder.
  if (/\.(?:zip|elpx?)$/i.test(file.name)) {
    const sequence = autoPreviewSequence;
    selectedKind = null;
    resetDetectedOptions();
    clearPageSelectionState();
    clearPreview();
    void file.arrayBuffer().then(
      buffer => {
        if (sequence !== autoPreviewSequence || selectedFile !== file) {
          return;
        }
        const project = unwrapForReading(new Uint8Array(buffer));
        if (project) {
          const { name, type, lastModified } = file;
          selectedFile = new File([project.data as Uint8Array<ArrayBuffer>], name, { type, lastModified });
          applySelectedKind(selectedFile, project.kind);
          return;
        }
        if (!isZipName(file.name)) {
          applySelectedKind(file, kind);
          return;
        }
        const zipKind = detectZipContentKind(new Uint8Array(buffer));
        detectedSitePages = zipKind === 'html' ? countSitePages(new Uint8Array(buffer)) : 1;
        if (zipKind) {
          applySelectedKind(file, zipKind);
        } else {
          rejectSelectedFile(t('status.unrecognizedZip'));
        }
      },
      error => {
        if (sequence === autoPreviewSequence && selectedFile === file) {
          const message = errorMessage(error);
          rejectSelectedFile(t('status.errorPrefix', { message }));
        }
      },
    );
    return;
  }

  detectedSitePages = 1;
  applySelectedKind(file, kind);
}

function unwrapForReading(data: Uint8Array): ReturnType<typeof unwrapProject> {
  try {
    return unwrapProject(data);
  } catch {
    // A damaged file is explained when it is read as it is.
    return null;
  }
}

// With a file open, the drop zone shrinks to a bar with its name.
function showFileName(name: string | null): void {
  fileNameElement.textContent = name ?? emptyDropTitle;
  dropField.classList.toggle('has-file', name !== null);
  setButtonLabel(pickButton, t(name === null ? 'button.openFile' : 'file.change'));
}

function rejectSelectedFile(message: string): void {
  selectedKind = null;
  resetDetectedOptions();
  clearPageSelectionState();
  clearPreview();
  setStatus(message, true);
}

function applySelectedKind(file: File, kind: InputKind): void {
  selectedKind = kind;
  applyDetectedOptions(kind);
  syncActionButtons();

  if (kind === 'elp') {
    const sequence = autoPreviewSequence;
    void autoPreviewLegacyElp(file, sequence);
  } else if (kind !== 'elpx' && kind !== 'pdf') {
    void findFileNeeds(file, kind);
  }
}

// What the person has to know before converting is told on opening the file:
// nobody looks for help about a step they do not know is needed (ADR 0014).
async function findFileNeeds(file: File, kind: InspectedKind): Promise<void> {
  const sequence = autoPreviewSequence;
  let needs: FileNeeds;
  try {
    needs = await inspectFileNeeds(new Uint8Array(await file.arrayBuffer()), kind, isZipName(file.name));
  } catch {
    // An unreadable file is explained when it is converted.
    return;
  }
  if (sequence === autoPreviewSequence && selectedFile === file) {
    fileNeeds = needs;
    showFileNeeds();
  }
}

function showFileNeeds(): void {
  if (!fileNeeds || !selectedFile || !selectedKind) {
    return;
  }
  const { images, documents, onlyDocument, unsupportedImages, charts, noHeadings, encrypted } = fileNeeds;
  const word = selectedKind === 'odt' ? 'Odt' : 'Docx';
  const isWord = selectedKind === 'docx' || selectedKind === 'odt';
  const ext = `.${selectedFile.name.split('.').pop()?.toLowerCase()}`;
  const notices: string[] = [];

  if (encrypted) {
    notices.push(noticeHtml('', escapeHtml(t('error.docxEncrypted'))));
  }
  if (images.length > 0 || documents.length > 0) {
    const why = [
      images.length > 0 ? t('needs.imagesWhy', { ext, list: shortList(images) }) : '',
      documents.length > 0 ? t('needs.documentsWhy', { list: shortList(documents) }) : '',
    ].filter(Boolean);
    const how = `<p>${t('needs.imagesHow')}</p>
      <ol><li>${t(`needs.zip.${selectedKind}`)}</li><li>${t('needs.zip.open', { ext })}</li></ol>
      <button type="button" data-open-zip>${t('needs.openZip')}</button>`;
    const title =
      images.length === 0
        ? t('needs.documents')
        : images.length === 1
          ? t('needs.imagesOne')
          : t('needs.imagesMany', { count: images.length });
    notices.push(noticeHtml(title, `${why.map(line => `<p>${line}</p>`).join('')}${how}`));
  }
  if (onlyDocument) {
    const { main, others } = onlyDocument;
    const body = t('needs.onlyDocument', { main: shortList([main]), list: shortList(others) });
    notices.push(noticeHtml(t('needs.onlyDocumentTitle'), `<p>${body}</p>`));
  }
  if (unsupportedImages.length > 0) {
    const key = isWord ? `needs.unsupported${word}` : 'needs.unsupported';
    notices.push(noticeHtml(t('needs.unsupportedTitle'), `<p>${t(key, { list: shortList(unsupportedImages) })}</p>`));
  }
  if (charts > 0) {
    notices.push(noticeHtml(t('needs.chartsTitle'), `<p>${t(`needs.charts${word}`, { count: charts })}</p>`));
  }
  // Pages only exist in an .elpx.
  if (noHeadings && getSelectedOutputKind() === 'elpx') {
    notices.push(noticeHtml(t('needs.headingsTitle'), `<p>${t(`needs.headings${word}`)}</p>`));
  }
  showNotices(fileNeedsBox, notices);
}

function noticeHtml(title: string, body: string): string {
  return `
    <div class="notice">
      <span class="material-symbols-rounded" aria-hidden="true">warning</span>
      <div>${title ? `<strong>${title}</strong>` : ''}${body}</div>
    </div>`;
}

function showNotices(box: HTMLElement, notices: string[]): void {
  box.innerHTML = notices.join('');
  box.hidden = notices.length === 0;
}

function shortList(names: string[]): string {
  const shown = names.slice(0, 4).map(name => `<code>${escapeHtml(name)}</code>`).join(', ');
  return names.length > 4 ? `${shown}… (${names.length})` : shown;
}

function isZipName(name: string): boolean {
  return name.toLowerCase().endsWith('.zip');
}

// Formats that are not read, but are one step away from one that is.
function unsupportedAdvice(filename: string): string | null {
  const ext = /\.(?:tar\.\w+|\w+)$/.exec(filename.toLowerCase())?.[0] ?? '';
  const key = /^\.(?:doc|dot|docm|rtf|pages|wps|gdoc|ott|fodt)$/.test(ext)
    ? 'unsupported.word'
    : /^\.(?:tar(?:\.\w+)?|tgz|gz|rar|7z)$/.test(ext)
      ? 'unsupported.archive'
      : null;
  return key && noticeHtml('', `<p>${t(key, { ext })}</p>`);
}

function openFormatHelp(topic: string): void {
  for (const entry of formatHelp.querySelectorAll('details')) {
    entry.open = entry.dataset.topic === topic;
  }
  formatHelp.showModal();
  if (topic) {
    formatHelp.querySelector('details[open]')?.scrollIntoView({ block: 'nearest' });
  }
}

document.addEventListener('click', event => {
  const target = event.target as HTMLElement;
  const helpButton = target.closest<HTMLElement>('[data-help]');
  if (helpButton) {
    openFormatHelp(helpButton.dataset.help ?? '');
  } else if (target.closest('[data-open-zip]')) {
    fileInput.click();
  } else if (target === formatHelp || target.closest('[data-help-close]')) {
    // A click on the dialog itself, not on its contents, is on the backdrop.
    formatHelp.close();
  }
});

function detectInputKind(filename: string): InputKind | null {
  const lowerName = filename.toLowerCase();

  if (lowerName.endsWith('.elp')) {
    return 'elp';
  }

  if (lowerName.endsWith('.docx')) {
    return 'docx';
  }

  if (lowerName.endsWith('.odt')) {
    return 'odt';
  }

  if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown') || lowerName.endsWith('.mdown') || lowerName.endsWith('.txt')) {
    return 'markdown';
  }

  if (lowerName.endsWith('.html') || lowerName.endsWith('.htm')) {
    return 'html';
  }

  if (lowerName.endsWith('.tex')) {
    return 'latex';
  }

  if (lowerName.endsWith('.lyx')) {
    return 'lyx';
  }

  if (lowerName.endsWith('.pdf')) {
    return 'pdf';
  }

  if (lowerName.endsWith('.elpx') || lowerName.endsWith('.zip')) {
    return 'elpx';
  }

  return null;
}

function applyDetectedOptions(kind: InputKind): void {
  outputField.hidden = false;
  pageSelectionField.hidden = kind !== 'elpx';
  structureField.hidden = kind === 'elpx' || kind === 'elp';
  legacySaveField.hidden = true;

  // An .elpx is what an import is for; the other formats are there to be chosen.
  if (kind !== 'elpx') {
    const elpxRadio = Array.from(outputRadioElements).find(radio => radio.value === 'elpx');
    if (elpxRadio) {
      elpxRadio.checked = true;
    }
  }

  if (kind !== 'elpx') {
    clearPageSelectionState();
    syncStructureControls();
  } else if (selectedFile) {
    void inspectSelectedElpxPages(selectedFile);
  }

  syncOutputControls();
  syncDetectedMessage();
  syncActionButtons();
}

function resetDetectedOptions(): void {
  detectedHelp.hidden = true;
  outputField.hidden = true;
  pageSelectionField.hidden = true;
  structureField.hidden = true;
  legacySaveField.hidden = true;
  hiddenContentField.hidden = true;
  markdownImagesField.hidden = true;
  previewButton.disabled = true;
  saveIntermediateButton.hidden = true;
  saveIntermediateButton.disabled = true;
  submitButton.disabled = true;
}

// Only what the person cannot see for themselves about the file just opened.
function syncDetectedMessage(): void {
  const hint =
    selectedKind === 'latex'
      ? t('hint.latex')
      : selectedKind === 'lyx'
        ? t('hint.lyx')
        : selectedKind === 'pdf'
          ? t(hasCurrentPreparedConversion() ? 'hint.pdfDone' : 'hint.pdf')
          : selectedKind === 'html' && detectedSitePages > 1
            ? t('hint.site', { count: detectedSitePages })
            : '';
  const pdfOutput = selectedKind && getSelectedOutputKind() === 'pdf' ? t('hint.pdfOutput') : '';
  const topic: HelpTopic | null = selectedKind === 'elp' ? 'elpx' : selectedKind;
  const format = FORMAT_HELP[locale].find(entry => entry.topic === topic)?.title ?? '';
  const helpLink = topic
    ? `<button type="button" class="link-button" data-help="${topic}">${t('help.more', { format })}</button>`
    : '';
  detectedHelp.innerHTML = [hint, pdfOutput, helpLink].filter(Boolean).join(' ');
  detectedHelp.hidden = !detectedHelp.innerHTML;
  setStatus('');
}

function hasCurrentPreparedConversion(): boolean {
  return Boolean(
    selectedFile &&
      selectedKind &&
      preparedConversion &&
      preparedConversion.signature === computeConversionSignature(),
  );
}

function syncStructureControls(): void {
  if (!isImportKind(selectedKind)) {
    structureField.hidden = true;
    return;
  }

  const heading1UsesResourceTitle = heading1Mode.value === 'resource';
  if (heading1UsesResourceTitle) {
    setForcedPageSelectState(heading2Mode, t('structure.h1.forcedPage'));
  } else {
    setDependentSelectState(heading2Mode, true, t('structure.block'));
  }

  const heading2UsesPages = heading1UsesResourceTitle || heading2Mode.value === 'page';
  setDependentSelectState(heading3Mode, heading2UsesPages, t('structure.disabledNested'));

  const heading3UsesPages = heading2UsesPages && heading3Mode.value === 'page';
  setDependentSelectState(heading4Mode, heading3UsesPages, t('structure.disabledNested'));
}

function syncOutputControls(): void {
  // The format of the input is not among the outputs.
  outputOptionElpx.hidden = selectedKind === 'elpx';
  outputOptionDocx.hidden = selectedKind === 'docx';
  outputOptionOdt.hidden = selectedKind === 'odt';
  outputOptionMarkdown.hidden = selectedKind === 'markdown';
  outputOptionPdf.hidden = selectedKind === 'pdf';
  if (selectedKind === 'elpx' && getSelectedOutputKind() === 'elpx') {
    const docxRadio = Array.from(outputRadioElements).find(radio => radio.value === 'docx');
    if (docxRadio) {
      docxRadio.checked = true;
    }
  }

  const outputKind = getSelectedOutputKind();
  legacySaveField.hidden = true;
  pageSelectionField.hidden = !(
    selectedKind === 'elpx' ||
    (selectedKind === 'elp' && outputKind !== 'elpx')
  );

  hiddenContentField.hidden = pageSelectionField.hidden || !projectHasHidden;
  markdownImagesField.hidden = outputKind !== 'markdown';
}

function getSelectedElpxOutputKind(): 'docx' | 'odt' | 'markdown' | 'pdf' {
  const checked = Array.from(outputRadioElements).find(radio => radio.checked);
  if (checked?.value === 'markdown') {
    return 'markdown';
  }
  if (checked?.value === 'pdf') {
    return 'pdf';
  }
  if (checked?.value === 'odt') {
    return 'odt';
  }
  return 'docx';
}

function getSelectedOutputKind(): OutputKind {
  const checked = Array.from(outputRadioElements).find(radio => radio.checked);
  if (checked?.value === 'markdown') {
    return 'markdown';
  }
  if (checked?.value === 'pdf') {
    return 'pdf';
  }
  if (checked?.value === 'elpx') {
    return 'elpx';
  }
  if (checked?.value === 'odt') {
    return 'odt';
  }
  return 'docx';
}

function getHeadingOptions(): {
  heading1Mode: Heading1Mode;
  heading2Mode: HeadingMode;
  heading3Mode: HeadingMode;
  heading4Mode: HeadingMode;
} {
  return {
    heading1Mode: heading1Mode.value as Heading1Mode,
    heading2Mode: heading2Mode.value as HeadingMode,
    heading3Mode: heading3Mode.value as HeadingMode,
    heading4Mode: heading4Mode.value as HeadingMode,
  };
}

function setDependentSelectState(
  selectElement: HTMLSelectElement,
  enabled: boolean,
  disabledLabel: string,
): void {
  if (!enabled) {
    selectElement.innerHTML = `<option value="block">${disabledLabel}</option>`;
    selectElement.value = 'block';
    selectElement.disabled = true;
    return;
  }

  const currentValue = selectElement.value === 'page' ? 'page' : 'block';
  selectElement.innerHTML = `
    <option value="block">${t('structure.block')}</option>
    <option value="page">${t('structure.subpage')}</option>
  `;
  selectElement.value = currentValue;
  selectElement.disabled = false;
}

function setForcedPageSelectState(selectElement: HTMLSelectElement, label: string): void {
  selectElement.innerHTML = `<option value="page">${label}</option>`;
  selectElement.value = 'page';
  selectElement.disabled = true;
}

function setStatus(message: string, isError = false): void {
  status.textContent = message;
  status.hidden = !message;
  status.dataset.state = isError ? 'error' : 'idle';
}

function setBusyState(isBusy: boolean): void {
  previewButton.classList.toggle('is-loading', isBusy);
  setButtonLabel(previewButton, isBusy ? t('button.working') : idlePreviewLabel);
  // Asked again after a conversion, the button is hidden: it says it is working.
  if (isBusy) {
    previewButton.hidden = false;
    submitButton.hidden = true;
  }
  setButtonLabel(submitButton, getSaveButtonLabel());
  previewButton.disabled = isBusy;
  submitButton.disabled = isBusy;
  statusSpinner.hidden = !isBusy;
  progressShell.hidden = !isBusy;
  previewField.classList.toggle('preview-busy', isBusy && !previewField.hidden);

  if (isBusy) {
    setProgress(8);
  } else {
    setProgress(0);
  }
}

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  // Every release renames the parts of the app loaded on demand, so a page left
  // open since before it asks for one that is gone. Each browser words it its way.
  return /dynamically imported module|importing a module script failed/i.test(message) ? t('error.outdatedPage') : message;
}

function setButtonLabel(button: HTMLButtonElement, label: string): void {
  const labelNode = button.querySelector<HTMLElement>('.btn-label');
  if (labelNode) {
    labelNode.textContent = label;
    return;
  }
  button.textContent = label;
}

function updateProgress(progress: ConvertProgress | DocxImportProgress): void {
  const phasePercent: Record<ConvertProgress['phase'] | DocxImportProgress['phase'], number> = {
    read: 14,
    parse: 32,
    filter: 48,
    template: 58,
    render: 72,
    pdf: 88,
    docx: 88,
    pack: 94,
  };

  setProgress(phasePercent[progress.phase] || 10);
}

function toLocalizedProgressMessage(progress: ConvertProgress | DocxImportProgress): string {
  if (progress.messageKey) {
    return t(progress.messageKey);
  }
  return progress.message;
}

function setProgress(percent: number): void {
  progressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
}

async function prepareSaveTarget(options: {
  inputFilename: string;
  description: string;
  mime: string;
  extension: '.docx' | '.elpx' | '.md' | '.odt' | '.pdf' | '.zip';
}): Promise<PendingSaveTarget | null> {
  const filePickerWindow = window as FilePickerWindow;

  if (!filePickerWindow.showSaveFilePicker) {
    return null;
  }

  const suggestedName = toOutputFilename(options.inputFilename, options.extension);

  try {
    const handle = await filePickerWindow.showSaveFilePicker({
      suggestedName,
      types: [
        {
          description: options.description,
          accept: {
            [options.mime]: [options.extension],
          },
        },
      ],
    });

    return { handle, filename: suggestedName };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error(t('error.saveCancelled'));
    }
  }

  return null;
}

async function saveBlobToTarget(blob: Blob, filename: string, saveTarget: PendingSaveTarget | null): Promise<boolean> {
  if (saveTarget) {
    const writable = await saveTarget.handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return true;
  }

  downloadBlob(blob, filename);
  return false;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function toOutputFilename(inputFilename: string, extension: '.docx' | '.elpx' | '.md' | '.odt' | '.pdf' | '.zip'): string {
  const stem = inputFilename.replace(/\.[^.]+$/, '') || 'document';
  return `${stem}${extension}`;
}

function syncActionButtons(): void {
  const hasFile = selectedFile !== null && selectedKind !== null;
  const currentSignature = computeConversionSignature();
  const hasCurrentPreparedConversion = Boolean(hasFile && preparedConversion && preparedConversion.signature === currentSignature);
  const showIntermediateSave =
    selectedKind === 'elp' &&
    legacyIntermediateElpx !== null &&
    getSelectedOutputKind() !== 'elpx' &&
    (!hasCurrentPreparedConversion || preparedConversion?.kind !== 'elpx');
  // One step at a time: convert, and once there is a result, save it.
  const canSave = hasCurrentPreparedConversion;
  previewButton.hidden = !hasFile || canSave;
  previewButton.disabled = !hasFile;
  saveIntermediateButton.hidden = !showIntermediateSave;
  saveIntermediateButton.disabled = !legacyIntermediateElpx;
  submitButton.hidden = !canSave;
  submitButton.disabled = !canSave;
  setButtonLabel(saveIntermediateButton, t('button.saveElpx'));
  setButtonLabel(submitButton, getSaveButtonLabel());
  previewPopoutButton.hidden = !canSave;
}

function getSaveButtonLabel(): string {
  if (preparedConversion) {
    if (preparedConversion.kind === 'elpx') {
      return t('button.saveElpx');
    }
    if (preparedConversion.kind === 'markdown') {
      return t(preparedConversion.filename.endsWith('.zip') ? 'button.saveZip' : 'button.saveMd');
    }
    if (preparedConversion.kind === 'pdf') {
      return t('button.savePdf');
    }
    return t(preparedConversion.kind === 'odt' ? 'button.saveOdt' : 'button.saveDocx');
  }

  const outputKind = getSelectedOutputKind();
  if (outputKind === 'elpx') {
    return t('button.saveElpx');
  }
  if (outputKind === 'markdown') {
    return t(getMarkdownImages() === 'zip' ? 'button.saveZip' : 'button.saveMd');
  }
  if (outputKind === 'pdf') {
    return t('button.savePdf');
  }
  if (outputKind === 'odt') {
    return t('button.saveOdt');
  }
  if (outputKind === 'docx') {
    return t('button.saveDocx');
  }
  return idleSaveLabel;
}

function invalidatePreparedConversion(): void {
  revokePreparedPreviewUrl(preparedConversion);
  preparedConversion = null;
  showNotices(conversionNoticesBox, []);
  markPreviewAsStale();
  syncActionButtons();
  syncDetectedMessage();
}

function clearPreview(): void {
  previewField.hidden = true;
  previewMarkdownModeField.hidden = true;
  previewPopoutButton.hidden = true;
  previewVirtualPages = null;
  previewCurrentPath = 'index.html';
  previewFrame.removeAttribute('srcdoc');
  previewFrame.removeAttribute('src');
  previewMarkdown.hidden = true;
  previewMarkdown.textContent = '';
  previewField.classList.remove('preview-stale');
  previewField.classList.remove('preview-busy');
  invalidatePreparedConversion();
}

async function autoPreviewLegacyElp(file: File, sequence: number): Promise<void> {
  setBusyState(true);
  try {
    preparedConversion = await prepareCurrentConversion(file, 'elp');
    if (sequence !== autoPreviewSequence || selectedFile !== file || selectedKind !== 'elp') {
      return;
    }
    legacyIntermediateElpx = preparedConversion.intermediateElpx || fallbackIntermediateElpx(preparedConversion);
    if (!legacyIntermediateElpx) {
      throw new Error('No se ha podido preparar el archivo .elpx intermedio.');
    }
    const intermediateFile = new File([legacyIntermediateElpx.blob], legacyIntermediateElpx.filename, {
      type: 'application/zip',
    });
    await inspectSelectedElpxPages(intermediateFile, true);
    renderPreview(preparedConversion);
    syncDetectedMessage();
    setStatus(t('status.previewReady'));
  } catch (error) {
    if (sequence !== autoPreviewSequence || selectedFile !== file || selectedKind !== 'elp') {
      return;
    }
    const message = errorMessage(error);
    setStatus(t('status.errorPrefix', { message }), true);
  } finally {
    if (sequence === autoPreviewSequence && selectedFile === file && selectedKind === 'elp') {
      setBusyState(false);
      syncActionButtons();
    }
  }
}

async function inspectSelectedElpxPages(file: File, preservePreparedConversion = false): Promise<void> {
  const inspectionId = ++pageInspectionSequence;
  setStatus(t('status.readingPages'));
  pageSelectionList.innerHTML = '';
  pageSelectionHelp.textContent = t('pages.help.loading');

  try {
    const { pages, hasHidden } = await inspectElpx(file);
    if (inspectionId !== pageInspectionSequence) {
      return;
    }

    availableElpxPages = pages;
    projectHasHidden = hasHidden;
    selectedElpxPages = new Set(listedElpxPages().map(page => page.id));
    renderPageSelectionList();
    if (!preservePreparedConversion) {
      invalidatePreparedConversion();
    } else {
      syncOutputControls();
      syncActionButtons();
    }
  } catch {
    if (inspectionId !== pageInspectionSequence) {
      return;
    }

    availableElpxPages = [];
    selectedElpxPages.clear();
    pageSelectionList.innerHTML = '';
    pageSelectionHelp.textContent = t('pages.help.readError');
  } finally {
    if (inspectionId === pageInspectionSequence) {
      syncOutputControls();
      syncDetectedMessage();
    }
  }
}

function listedElpxPages(): ElpxPageInfo[] {
  return includeHidden.checked ? availableElpxPages : availableElpxPages.filter(page => !page.hidden);
}

function renderPageSelectionList(): void {
  if (availableElpxPages.length === 0) {
    pageSelectionList.innerHTML = '';
    pageSelectionHelp.textContent = t('pages.help.noneDetected');
    return;
  }

  pageSelectionList.innerHTML = listedElpxPages()
    .map(page => {
      const checked = selectedElpxPages.has(page.id) ? 'checked' : '';
      const indent = Math.max(0, page.depth - 1) * 18;
      return `<label class="page-selection-row" style="--depth-indent: ${indent}px;">
  <input type="checkbox" data-page-id="${escapeAttribute(page.id)}" ${checked} />
  <span>${escapeHtml(page.title)}</span>
</label>`;
    })
    .join('');

  refreshPageSelectionHelp();
}

function refreshPageSelectionHelp(): void {
  if (availableElpxPages.length === 0) {
    return;
  }

  const selectedCount = selectedElpxPages.size;
  pageSelectionHelp.innerHTML = t('pages.help.summary', { selected: selectedCount, total: listedElpxPages().length });
}

function getSelectedElpxPageIds(): string[] | undefined {
  if (availableElpxPages.length === 0) {
    return undefined;
  }

  return availableElpxPages.map(page => page.id).filter(id => selectedElpxPages.has(id));
}

function clearPageSelectionState(): void {
  availableElpxPages = [];
  projectHasHidden = false;
  includeHidden.checked = false;
  selectedElpxPages.clear();
  pageSelectionList.innerHTML = '';
  pageSelectionHelp.textContent = t('pages.help');
  invalidatePreparedConversion();
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function decodeHtmlEntities(value: string): string {
  const textarea = document.createElement('textarea');
  textarea.innerHTML = value;
  return textarea.value;
}

function escapeAttribute(value: string): string {
  return escapeHtml(value);
}

function getMarkdownImages(): MarkdownImages {
  return (markdownImagesField.querySelector<HTMLInputElement>('input:checked')?.value ?? 'none') as MarkdownImages;
}

function computeConversionSignature(): string {
  const filePart = selectedFile ? `${selectedFile.name}:${selectedFile.size}:${selectedFile.lastModified}` : 'none';
  const kindPart = selectedKind || 'none';
  const outputPart = getSelectedOutputKind();
  const headingsPart = `${heading1Mode.value}|${heading2Mode.value}|${heading3Mode.value}|${heading4Mode.value}`;
  const markdownPart = `img:${getMarkdownImages()}`;
  const selectedPages = getSelectedElpxPageIds();
  const pagesPart =
    !selectedPages || selectedPages.length === availableElpxPages.length
      ? 'all'
      : selectedPages.slice().sort().join(',');
  return [filePart, kindPart, outputPart, headingsPart, markdownPart, pagesPart, includeHidden.checked].join('::');
}

function computeElpxHtmlSignature(file: File, kind: InputKind, mode: 'rendered' | 'static'): string {
  const filePart = `${file.name}:${file.size}:${file.lastModified}`;
  const selectedPages = getSelectedElpxPageIds();
  const pagesPart =
    !selectedPages || selectedPages.length === availableElpxPages.length
      ? 'all'
      : selectedPages.slice().sort().join(',');
  return [filePart, kind, 'html-base', mode, pagesPart, includeHidden.checked].join('::');
}

function readElpxHtml(file: File, options: ElpxExportOptions): Promise<ElpxHtmlResult> {
  return convertElpxToHtml(file, options, progress => {
    updateProgress(progress);
    setStatus(toLocalizedProgressMessage(progress));
  });
}

async function getCachedElpxHtml(
  file: File,
  kind: 'elpx' | 'elp',
  selectedPageIds: string[] | undefined,
  mode: 'rendered' | 'static' = 'rendered',
  intermediateElpx?: IntermediateElpxSave,
): Promise<CachedElpxHtml> {
  const signature = computeElpxHtmlSignature(file, kind, mode);
  if (cachedElpxHtml?.signature === signature) {
    return cachedElpxHtml;
  }

  const sourceFile =
    intermediateElpx
      ? new File([intermediateElpx.blob], intermediateElpx.filename, { type: 'application/zip' })
      : file;

  let leftOut: LeftOut = { activities: [], hidden: false };
  const result = await readElpxHtml(sourceFile, {
    selectedPageIds,
    includeHidden: includeHidden.checked,
    useRenderedPages: mode === 'rendered',
    onLeftOut: found => {
      leftOut = found;
    },
  });

  cachedElpxHtml = {
    signature,
    mode,
    html: result.html,
    pageCount: result.pageCount,
    title: result.title,
    language: result.language,
    leftOut,
  };
  return cachedElpxHtml;
}

async function prepareCurrentConversion(file: File, kind: InputKind): Promise<PreparedConversion> {
  const signature = computeConversionSignature();
  const selectedPageIds = getSelectedElpxPageIds();
  const selectedPageCount = selectedPageIds?.length ?? availableElpxPages.length;
  const requiresPageSelection =
    availableElpxPages.length > 0 &&
    ((kind === 'elpx') || (kind === 'elp' && getSelectedOutputKind() !== 'elpx'));
  if (requiresPageSelection && selectedPageCount === 0) {
    throw new Error(t('error.selectAtLeastOnePage'));
  }

  if (isImportKind(kind)) {
    const onImportProgress = (progress: DocxImportProgress) => {
      updateProgress(progress);
      setStatus(toLocalizedProgressMessage(progress));
    };
    const notices: string[] = [];
    const reportMissing = (missing: string[]) => {
      if (missing.length > 0) {
        notices.push(noticeHtml(t('needs.afterTitle'), `<p>${t('status.missingImages', { list: shortList(missing) })}</p>`));
      }
    };
    let importResult;
    if (kind === 'docx') {
      importResult = await convertDocxToElpx(file, getHeadingOptions(), onImportProgress);
    } else if (kind === 'odt') {
      const { convertOdtToElpx, OdtImportError } = await import('./odt-import');
      try {
        importResult = await convertOdtToElpx(file, getHeadingOptions(), onImportProgress);
      } catch (error) {
        throw error instanceof OdtImportError ? new Error(t(error.key)) : error;
      }
    } else if (kind === 'html') {
      importResult = await convertHtmlToElpxProject(file, getHeadingOptions(), onImportProgress);
      reportMissing(importResult.missingImages);
    } else if (kind === 'latex' || kind === 'lyx') {
      // The LaTeX parser is only downloaded when a .tex or .lyx document is imported.
      const { convertLatexToElpx } = await import('./latex-import');
      importResult = await convertLatexToElpx(file, getHeadingOptions(), onImportProgress);
      reportMissing(importResult.missingImages);
      if (importResult.unrecognized.length > 0) {
        const list = escapeHtml(importResult.unrecognized.join(', '));
        notices.push(noticeHtml(t('needs.latexTitle'), `<p>${t('status.latexUnrecognized', { list })}</p>`));
      }
    } else if (kind === 'pdf') {
      // The dialog decides pages, images and OCR once per file; changing the
      // page structure afterwards reuses its result instead of asking again.
      pdfResult ||= await openPdfDialog(file, locale, t);
      if (!pdfResult) {
        throw new PdfCancelledError();
      }
      importResult = await convertPdfResultToElpx(pdfResult, file.name, getHeadingOptions(), onImportProgress);
    } else {
      importResult = await convertMarkdownToElpx(file, getHeadingOptions(), onImportProgress);
      reportMissing(importResult.missingImages);
    }

    const outputKind = getSelectedOutputKind();
    if (outputKind !== 'elpx') {
      const elpxFile = new File([importResult.blob], importResult.filename, { type: 'application/zip' });
      const { invented } = importResult;
      const exported = await exportElpxFile(file, elpxFile, outputKind, signature, { invented }, mode =>
        readElpxHtml(elpxFile, { invented, useRenderedPages: mode === 'rendered' }),
      );
      return { ...exported, notices };
    }

    setStatus(t('status.generatingElpxPreview'));
    const previewHtml = importResult.previewHtml;

    return {
      signature,
      kind: 'elpx',
      blob: importResult.blob,
      filename: importResult.filename,
      pageCount: importResult.pageCount,
      blockCount: importResult.blockCount,
      previewType: 'html',
      previewContent: previewHtml,
      previewPages: importResult.previewPages,
      previewStartPath: 'index.html',
      notices,
    };
  }

  if (kind === 'elp') {
    const cachedIntermediate = legacyIntermediateElpx;
    const elpxResult =
      cachedIntermediate ||
      (await convertElpToElpx(file, progress => {
        updateProgress(progress);
        setStatus(toLocalizedProgressMessage(progress));
      }));

    const intermediateElpx: IntermediateElpxSave =
      'previewHtml' in elpxResult
        ? {
            blob: elpxResult.blob,
            filename: elpxResult.filename,
            pageCount: elpxResult.pageCount,
            blockCount: elpxResult.blockCount,
            previewHtml: elpxResult.previewHtml,
            previewPages: elpxResult.previewPages,
            previewStartPath: 'index.html',
          }
        : {
            blob: elpxResult.blob,
            filename: elpxResult.filename,
            pageCount: elpxResult.pageCount,
            blockCount: elpxResult.blockCount,
            previewHtml: elpxResult.previewHtml,
            previewPages: elpxResult.previewPages,
            previewStartPath: elpxResult.previewStartPath,
          };

    const outputKind = getSelectedOutputKind();
    if (outputKind === 'elpx') {
      setStatus(t('status.generatingElpxPreview'));
      return {
        signature,
        kind: 'elpx',
        blob: intermediateElpx.blob,
        filename: intermediateElpx.filename,
        pageCount: intermediateElpx.pageCount,
        blockCount: intermediateElpx.blockCount,
        previewType: 'html',
        previewContent: intermediateElpx.previewHtml || '',
        previewPages: intermediateElpx.previewPages,
        previewStartPath: intermediateElpx.previewStartPath || 'index.html',
        intermediateElpx,
      };
    }

    const elpxFile = new File([intermediateElpx.blob], intermediateElpx.filename, { type: 'application/zip' });
    const exported = await exportProject(file, elpxFile, outputKind, signature, selectedPageIds, mode =>
      getCachedElpxHtml(file, 'elp', selectedPageIds, mode, intermediateElpx),
    );
    return { ...exported, intermediateElpx };
  }

  return exportProject(file, file, getSelectedElpxOutputKind(), signature, selectedPageIds, mode =>
    getCachedElpxHtml(file, 'elpx', selectedPageIds, mode),
  );
}

/** A project of eXeLearning, with what it may have and a document may not: activities and hidden content. */
async function exportProject(
  file: File,
  elpxFile: File,
  outputKind: 'docx' | 'odt' | 'markdown' | 'pdf',
  signature: string,
  selectedPageIds: string[] | undefined,
  readHtml: (mode: 'rendered' | 'static') => Promise<CachedElpxHtml>,
): Promise<PreparedConversion> {
  let activities: string[] = [];
  const onLeftOut = (leftOut: LeftOut) => {
    activities = leftOut.activities;
  };
  const options = { selectedPageIds, includeHidden: includeHidden.checked, onLeftOut };
  const exported = await exportElpxFile(file, elpxFile, outputKind, signature, options, async mode => {
    const html = await readHtml(mode);
    onLeftOut(html.leftOut);
    return html;
  });
  const notices = activities.length > 0
    ? [noticeHtml(t('needs.activitiesTitle'), `<p>${t('needs.activities', { list: shortList(activities) })}</p>`)]
    : [];
  return { ...exported, notices };
}

/** From an .elpx, the user's own or the one made on the way from another format, to a document. */
async function exportElpxFile(
  file: File,
  elpxFile: File,
  outputKind: 'docx' | 'odt' | 'markdown' | 'pdf',
  signature: string,
  options: Omit<ElpxExportOptions, 'useRenderedPages'>,
  readHtml: (mode: 'rendered' | 'static') => Promise<ElpxHtmlResult>,
): Promise<PreparedConversion> {
  if (outputKind === 'markdown') {
    const result = await convertElpxToMarkdown(
      elpxFile,
      { images: getMarkdownImages(), ...options },
      progress => {
        updateProgress(progress);
        setStatus(toLocalizedProgressMessage(progress));
      },
    );

    return {
      signature,
      kind: 'markdown',
      blob: result.blob,
      filename: result.filename,
      pageCount: result.pageCount,
      previewType: 'markdown',
      previewContent: result.markdown,
      previewImages: result.images,
    };
  }

  if (outputKind === 'pdf') {
    const result = await readHtml('static');
    const printableHtml = buildPrintableHtmlDocument(result.html, {
      title: toOutputFilename(file.name, '.pdf'),
    });

    return {
      signature,
      kind: 'pdf',
      blob: null,
      filename: toOutputFilename(file.name, '.pdf'),
      pageCount: result.pageCount,
      previewType: 'html',
      previewContent: printableHtml,
    };
  }

  if (outputKind === 'odt') {
    // The formulas have to arrive as LaTeX, not drawn by the exported pages.
    const source = await readHtml('static');
    const { convertHtmlToOdtResult } = await import('./odt-export');
    const result = convertHtmlToOdtResult(source, file.name, progress => {
      updateProgress(progress);
      setStatus(toLocalizedProgressMessage(progress));
    });

    return {
      signature,
      kind: 'odt',
      blob: result.blob,
      filename: result.filename,
      pageCount: result.pageCount,
      previewType: 'html',
      previewContent: result.previewHtml,
    };
  }

  const htmlResult = await readHtml('rendered');
  const result = await convertHtmlToDocxResult(
    htmlResult.html,
    {
      inputName: file.name,
      title: htmlResult.title,
      language: htmlResult.language,
      pageCount: htmlResult.pageCount,
    },
    progress => {
      updateProgress(progress);
      setStatus(toLocalizedProgressMessage(progress));
    },
  );

  return {
    signature,
    kind: 'docx',
    blob: result.blob,
    filename: result.filename,
    pageCount: result.pageCount,
    previewType: 'html',
    previewContent: result.previewHtml,
  };
}

function renderPreview(conversion: PreparedConversion): void {
  previewField.hidden = false;
  previewField.classList.remove('preview-stale');
  previewField.classList.remove('preview-busy');
  previewPopoutButton.hidden = false;
  if (conversion.previewType === 'pdf') {
    previewMarkdownModeField.hidden = true;
    previewMarkdown.hidden = true;
    previewMarkdown.textContent = '';
    previewVirtualPages = null;
    previewCurrentPath = 'index.html';
    previewFrame.hidden = false;
    if (!conversion.previewContent && conversion.blob) {
      conversion.previewContent = URL.createObjectURL(conversion.blob);
    }
    previewFrame.removeAttribute('srcdoc');
    previewFrame.src = conversion.previewContent;
    return;
  }

  if (conversion.previewType === 'markdown') {
    previewMarkdownModeField.hidden = false;
    syncMarkdownPreviewModeButtons();
    previewVirtualPages = null;
    previewCurrentPath = 'index.html';
    if (markdownPreviewMode === 'source') {
      previewFrame.removeAttribute('srcdoc');
      previewFrame.removeAttribute('src');
      previewFrame.hidden = true;
      previewMarkdown.hidden = false;
      previewMarkdown.textContent = conversion.previewContent;
    } else {
      previewMarkdown.hidden = true;
      previewMarkdown.textContent = '';
      previewFrame.hidden = false;
      previewFrame.srcdoc = buildMarkdownPreviewDocument(markdownWithImages(conversion), conversion.filename, 'formatted');
      previewFrame.removeAttribute('src');
    }
    return;
  }

  previewMarkdownModeField.hidden = true;
  previewMarkdown.hidden = true;
  previewMarkdown.textContent = '';
  previewFrame.hidden = false;
  previewVirtualPages = conversion.previewPages ?? null;
  previewCurrentPath = conversion.previewStartPath || 'index.html';

  if (previewVirtualPages && previewVirtualPages[previewCurrentPath]) {
    previewFrame.srcdoc = previewVirtualPages[previewCurrentPath];
    previewFrame.removeAttribute('src');
    return;
  }

  previewFrame.srcdoc = conversion.previewContent;
  previewFrame.removeAttribute('src');
}

function markPreviewAsStale(): void {
  if (previewField.hidden) {
    return;
  }
  previewField.classList.remove('preview-busy');
  previewField.classList.add('preview-stale');
}

function openPreviewInWindow(conversion: PreparedConversion): void {
  const previewWindow = window.open('', '_blank', 'popup=yes,width=1100,height=760,resizable=yes,scrollbars=yes');
  if (!previewWindow) {
    setStatus(t('status.popupBlocked'), true);
    return;
  }

  const htmlContent = (() => {
    if (conversion.previewType === 'pdf') {
      return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(conversion.filename)}</title><style>html,body,iframe{margin:0;height:100%;width:100%;background:#525252}iframe{border:0;display:block}</style></head><body><iframe src="${escapeAttribute(conversion.previewContent)}" title="${escapeAttribute(conversion.filename)}"></iframe></body></html>`;
    }

    if (conversion.previewType === 'markdown') {
      const markdown = markdownPreviewMode === 'formatted' ? markdownWithImages(conversion) : conversion.previewContent;
      return buildMarkdownPreviewDocument(markdown, conversion.filename, markdownPreviewMode);
    }

    if (conversion.previewPages) {
      return buildPagedPreviewDocument(
        conversion.previewPages,
        conversion.previewStartPath || 'index.html',
        conversion.filename,
      );
    }

    return conversion.previewContent;
  })();

  previewWindow.document.open();
  previewWindow.document.write(htmlContent);
  previewWindow.document.close();
}

function openPrintWindowForPdf(conversion: PreparedConversion): void {
  const printWindow = window.open('', '_blank', 'popup=yes,width=1100,height=760,resizable=yes,scrollbars=yes');
  if (!printWindow) {
    setStatus(t('status.popupBlocked'), true);
    return;
  }

  const title = escapeHtml(conversion.filename);
  const printableHtml = conversion.previewContent;
  const shell = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
</head>
<body>
${printableHtml}
<script>
  window.addEventListener('load', () => {
    window.setTimeout(() => {
      window.focus();
      window.print();
    }, 500);
  }, { once: true });
</script>
</body>
</html>`;

  printWindow.document.open();
  printWindow.document.write(shell);
  printWindow.document.close();
}

function bindPreviewFrameNavigation(): void {
  if (!previewVirtualPages) {
    return;
  }

  const frameDocument = previewFrame.contentDocument;
  if (!frameDocument) {
    return;
  }

  frameDocument.addEventListener('click', event => {
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
    if (!anchor) {
      return;
    }

    const href = (anchor.getAttribute('href') || '').trim();
    const resolved = resolveVirtualPreviewPath(previewCurrentPath, href);
    if (!resolved || !previewVirtualPages?.[resolved]) {
      return;
    }

    event.preventDefault();
    previewCurrentPath = resolved;
    previewFrame.srcdoc = previewVirtualPages[resolved];
    previewFrame.removeAttribute('src');
  });
}

function buildPagedPreviewDocument(pages: Record<string, string>, startPath: string, title: string): string {
  const safeStartPath = pages[startPath] ? startPath : Object.keys(pages)[0] || 'index.html';
  const serializedPages = JSON.stringify(pages)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');

  return `<!doctype html>
<html lang="${escapeAttribute(locale)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    html, body { margin: 0; padding: 0; height: 100%; }
    iframe { display: block; width: 100%; height: 100%; border: 0; }
  </style>
</head>
<body>
  <iframe id="preview-frame" title="${escapeAttribute(t('preview.pagedFrameTitle'))}"></iframe>
  <script>
    const pages = ${serializedPages};
    let currentPath = ${JSON.stringify(safeStartPath)};
    const frame = document.getElementById('preview-frame');

    const normalizePath = value => {
      const parts = value.replaceAll('\\\\', '/').split('/');
      const normalized = [];
      for (const part of parts) {
        if (!part || part === '.') continue;
        if (part === '..') {
          normalized.pop();
          continue;
        }
        normalized.push(part);
      }
      return normalized.join('/');
    };

    const resolvePath = (basePath, href) => {
      const isExternalHref = value => /^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('//');
      if (!href || href.startsWith('#') || isExternalHref(href)) return null;
      const plainHref = href.split('#')[0].split('?')[0];
      if (!plainHref) return null;
      const baseDir = basePath.includes('/') ? basePath.slice(0, basePath.lastIndexOf('/') + 1) : '';
      const combined = plainHref.startsWith('/') ? plainHref.slice(1) : baseDir + plainHref;
      return normalizePath(combined);
    };

    const render = path => {
      if (!pages[path]) return;
      currentPath = path;
      frame.srcdoc = pages[path];
    };

    frame.addEventListener('load', () => {
      const doc = frame.contentDocument;
      if (!doc) return;
      doc.addEventListener('click', event => {
        const anchor = event.target && event.target.closest ? event.target.closest('a[href]') : null;
        if (!anchor) return;
        const href = (anchor.getAttribute('href') || '').trim();
        const resolved = resolvePath(currentPath, href);
        if (!resolved || !pages[resolved]) return;
        event.preventDefault();
        render(resolved);
      });
    });

    render(currentPath);
  </script>
</body>
</html>`;
}

function resolveVirtualPreviewPath(basePath: string, href: string): string | null {
  if (!href || href.startsWith('#') || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) {
    return null;
  }

  const plainHref = href.split('#')[0].split('?')[0];
  if (!plainHref) {
    return null;
  }

  const baseDir = basePath.includes('/') ? basePath.slice(0, basePath.lastIndexOf('/') + 1) : '';
  const combined = plainHref.startsWith('/') ? plainHref.slice(1) : `${baseDir}${plainHref}`;
  return normalizeVirtualPreviewPath(combined);
}

function normalizeVirtualPreviewPath(path: string): string {
  const parts = path.replaceAll('\\', '/').split('/');
  const normalized: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') {
      continue;
    }
    if (part === '..') {
      normalized.pop();
      continue;
    }
    normalized.push(part);
  }
  return normalized.join('/');
}

function syncMarkdownPreviewModeButtons(): void {
  previewMarkdownFormattedButton.dataset.state = markdownPreviewMode === 'formatted' ? 'active' : 'idle';
  previewMarkdownSourceButton.dataset.state = markdownPreviewMode === 'source' ? 'active' : 'idle';
}

function markdownWithImages(conversion: PreparedConversion): string {
  let markdown = conversion.previewContent;
  for (const [path, dataUrl] of conversion.previewImages ?? []) {
    markdown = markdown.replaceAll(`](${path})`, () => `](${dataUrl})`);
  }
  return markdown;
}

function buildMarkdownPreviewDocument(markdown: string, title: string, mode: MarkdownPreviewMode): string {
  if (mode === 'source') {
  return `<!doctype html>
<html lang="${escapeAttribute(locale)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin: 16px; font-family: Consolas, "Liberation Mono", monospace; line-height: 1.45; color: #1f2a1f; background: #fff; }
    pre { white-space: pre-wrap; word-break: break-word; margin: 0; }
  </style>
</head>
<body>
  <pre>${escapeHtml(markdown)}</pre>
</body>
</html>`;
  }

  const contentHtml = sanitizeMarkdownPreviewHtml(renderMarkdownPreviewMath(markdownPreview.render(markdown)));
  return `<!doctype html>
<html lang="${escapeAttribute(locale)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    html, body { margin: 0; padding: 0; background: #f5f7f4; }
    body { color: #263126; font-family: Candara, "Trebuchet MS", "Lucida Sans Unicode", sans-serif; line-height: 1.6; }
    main { box-sizing: border-box; width: min(900px, 100%); margin: 0 auto; padding: 24px; background: #fff; }
    h1, h2, h3, h4, h5, h6 { color: #2f5d2f; line-height: 1.2; margin: 1.4em 0 0.6em; }
    h1 { font-size: 2rem; }
    h2 { font-size: 1.5rem; }
    p, li { font-size: 1rem; }
    pre, code { font-family: "IBM Plex Mono", Consolas, monospace; }
    pre { background: #f3f7f1; border: 1px solid #cfd8cb; border-radius: 10px; padding: 12px; overflow: auto; }
    code { background: #e9f3e3; padding: 0.1em 0.3em; border-radius: 0.25em; }
    img { max-width: 100%; height: auto; }
    table { width: 100%; border-collapse: collapse; }
    td, th { border: 1px solid #cfd8cb; padding: 6px 8px; vertical-align: top; }
    blockquote { margin: 1em 0; padding: 0.1em 1em; border-left: 4px solid #b8c5b3; background: #f7faf6; }
    .katex-error { color: #8d2626; }
  </style>
</head>
<body>
  <main>${contentHtml}</main>
</body>
</html>`;
}

function renderMarkdownPreviewMath(html: string): string {
  const document = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, 'text/html');
  const protectedFragments = new Map<string, string>();

  for (const element of Array.from(document.body.querySelectorAll('pre, code, kbd, samp'))) {
    const token = `EXE_MD_PROTECTED_${Math.random().toString(36).slice(2, 10)}_TOKEN`;
    protectedFragments.set(token, element.outerHTML);
    element.replaceWith(document.createTextNode(token));
  }

  let renderedHtml = document.body.innerHTML
    .replace(/\\\[([\s\S]*?)\\\]/g, (_match, expression: string) => renderMarkdownLatexFragment(expression, true))
    .replace(/\\\(([\s\S]*?)\\\)/g, (_match, expression: string) => renderMarkdownLatexFragment(expression, false));

  for (const [token, fragment] of protectedFragments) {
    renderedHtml = renderedHtml.replaceAll(token, fragment);
  }

  return renderedHtml;
}

function renderMarkdownLatexFragment(expression: string, displayMode: boolean): string {
  const normalized = normalizeMarkdownPreviewLatex(expression);
  if (!normalized) {
    return displayMode ? '\\[\\]' : '\\(\\)';
  }

  try {
    return temml.renderToString(normalized, {
      displayMode,
      throwOnError: false,
      annotate: false,
    });
  } catch {
    return displayMode ? `\\[${normalized}\\]` : `\\(${normalized}\\)`;
  }
}

function normalizeMarkdownPreviewLatex(expression: string): string {
  let output = expression
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');

  const parsed = new DOMParser().parseFromString(`<!doctype html><html><body>${output}</body></html>`, 'text/html');
  output = parsed.body.textContent || output;

  output = output.normalize('NFC').replace(/\u00a0/g, ' ').replace(/\r/g, '');
  output = output.replace(/[\uFFFD\uFEFF\u00AD\u2066-\u2069\u200B-\u200F\u202A-\u202E\uFFF9-\uFFFB]/g, '');
  output = output.replace(/[\uD800-\uDFFF]/g, '');
  output = output.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  output = output.replace(/[ \t]*\n[ \t]*/g, '\n');
  output = output.replace(/\\\s+([A-Za-z])/g, '\\$1');
  output = output.replace(/\\ext\{/g, '\\text{');
  output = output.replace(/\bL\s+A\s+T\s+E\s+X\b\\?/g, '\\LaTeX');
  output = output.replace(/(^|[^\\])\.{2}\s+\\\\/g, '$1\\ldots ');
  output = output.replace(/\\\\backslash\b/g, '\\\\');
  output = output.replace(/\\backslash\b/g, '\\\\');
  output = output.replace(/[ \t]+/g, ' ');
  output = output.replace(/ ?\n ?/g, '\n');
  output = output.trim();

  while (output.endsWith('\\')) {
    output = output.slice(0, -1).trimEnd();
  }

  return output;
}

function sanitizeMarkdownPreviewHtml(html: string): string {
  const document = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, 'text/html');

  for (const element of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
    element.removeAttribute('style');
    element.removeAttribute('class');
    element.removeAttribute('width');
    element.removeAttribute('height');
    element.removeAttribute('border');
    element.removeAttribute('cellpadding');
    element.removeAttribute('cellspacing');
    element.removeAttribute('align');
    element.removeAttribute('valign');
    if (element.tagName === 'FONT') {
      const span = document.createElement('span');
      span.innerHTML = element.innerHTML;
      element.replaceWith(span);
    }
  }

  for (const table of Array.from(document.body.querySelectorAll('table'))) {
    const wrapper = document.createElement('div');
    wrapper.className = 'table-scroll';
    table.parentNode?.insertBefore(wrapper, table);
    wrapper.appendChild(table);
  }

  return document.body.innerHTML;
}

async function prepareSaveTargetForKind(inputFilename: string, kind: ConversionKind, zipped = false): Promise<PendingSaveTarget | null> {
  if (kind === 'elpx') {
    return prepareSaveTarget({
      inputFilename,
      description: t('save.type.elpx'),
      mime: 'application/zip',
      extension: '.elpx',
    });
  }

  if (kind === 'markdown' && zipped) {
    return prepareSaveTarget({
      inputFilename,
      description: t('save.type.zip'),
      mime: 'application/zip',
      extension: '.zip',
    });
  }

  if (kind === 'markdown') {
    return prepareSaveTarget({
      inputFilename,
      description: t('save.type.md'),
      mime: 'text/markdown',
      extension: '.md',
    });
  }

  if (kind === 'pdf') {
    return prepareSaveTarget({
      inputFilename,
      description: t('save.type.pdf'),
      mime: 'application/pdf',
      extension: '.pdf',
    });
  }

  if (kind === 'odt') {
    return prepareSaveTarget({
      inputFilename,
      description: t('save.type.odt'),
      mime: 'application/vnd.oasis.opendocument.text',
      extension: '.odt',
    });
  }

  return prepareSaveTarget({
    inputFilename,
    description: t('save.type.docx'),
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: '.docx',
  });
}

syncActionButtons();
