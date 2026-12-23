import MarkdownIt from 'markdown-it';
// @ts-expect-error markdown-it-texmath does not ship TypeScript declarations.
import texmath from 'markdown-it-texmath';
import {
  convertHtmlToElpx,
  type DocxImportOptions,
  type DocxImportProgress,
  type ImportToElpxResult,
} from './docx-import.js';
import {
  findMarkdown,
  isZip,
  readImageDataUrl,
  unzipDocumentEntries,
  zipEntryResolver,
  zipNameResolver,
  type AssetResolver,
} from './import-files.js';

export interface MarkdownImportResult extends ImportToElpxResult {
  /** Images of the document that were not found, or whose format is not supported. */
  missingImages: string[];
  /** Other Markdown documents of the .zip, which are not converted. */
  otherDocuments: string[];
}

/*
  The PDF importer (ADR 0007) renders the Markdown that EdiMarkdown produces,
  which carries some HTML of its own (`<sup>`, `<br>` in table cells), so it
  needs `html: true`; a plain .md import keeps HTML off. Both share the formula
  rules below.
*/
export function createMarkdownRenderer({ html = false }: { html?: boolean } = {}): MarkdownIt {
  const renderer = new MarkdownIt({
    html,
    linkify: true,
    typographer: false,
    breaks: false,
  });

  renderer.use(texmath, {
    engine: {
      renderToString(content: string, options?: { displayMode?: boolean }) {
        const trimmed = content.trim();
        return options?.displayMode ? `\\[${trimmed}\\]` : `\\(${trimmed}\\)`;
      },
    },
    delimiters: ['dollars', 'brackets', 'beg_end'],
  });

  // texmath only accepts \[...\] as a block of its own, while $$...$$ also works
  // inside a paragraph. Without this rule markdown-it reads \[ and \] as escaped
  // brackets and drops the backslashes, so the formula ends up as plain text.
  const bracketDisplayRule = {
    name: 'math_inline_bracket_display',
    rex: /\\\[([\s\S]+?)\\\]/gy,
    tag: '\\[',
  };
  renderer.inline.ruler.before('escape', bracketDisplayRule.name, texmath.inline(bracketDisplayRule));

  // texmath wraps display math found inside a paragraph in <section>, which the
  // HTML parser cannot nest in <p>: it closes the paragraph there and the text
  // after the formula is lost. Keep the formula inline in the paragraph instead.
  for (const name of ['math_inline_double', bracketDisplayRule.name]) {
    renderer.renderer.rules[name] = (tokens, idx) =>
      `<eqn>${texmath.render(tokens[idx].content, true, {})}</eqn>`;
  }
  return renderer;
}

const markdown = createMarkdownRenderer();

export function renderMarkdownForTests(source: string): string {
  return markdown.render(source);
}

export async function convertMarkdownToElpx(
  file: File,
  options: DocxImportOptions,
  onProgress?: (progress: DocxImportProgress) => void,
  resolveAsset?: AssetResolver,
): Promise<MarkdownImportResult> {
  onProgress?.({ phase: 'read', message: 'Leyendo el archivo Markdown...', messageKey: 'progress.readMarkdown' });
  const data = new Uint8Array(await file.arrayBuffer());
  let content = data;
  let otherDocuments: string[] = [];
  const resolvers = resolveAsset ? [resolveAsset] : [];
  if (isZip(data)) {
    const entries = unzipDocumentEntries(data);
    const found = findMarkdown(Object.keys(entries));
    if (!found) {
      throw new Error('No se ha encontrado ningún archivo .md dentro del .zip.');
    }
    content = entries[found.main] as typeof data;
    otherDocuments = found.others;
    // Note-taking programs keep the images in a folder that the document does not name.
    resolvers.push(zipEntryResolver(entries, found.main), zipNameResolver(entries));
  }
  const source = new TextDecoder().decode(content);

  onProgress?.({ phase: 'parse', message: 'Convirtiendo Markdown a HTML...', messageKey: 'progress.markdownToHtml' });
  const { html, missingImages } = await renderWithImages(source, resolvers);
  const result = await convertHtmlToElpx(html, file.name, options, onProgress, 'progress.parseMarkdownStructure');
  return { ...result, missingImages, otherDocuments };
}

/** The document as HTML with its own images inside. The ones that cannot be read leave their description. */
async function renderWithImages(source: string, resolvers: AssetResolver[]): Promise<{ html: string; missingImages: string[] }> {
  const env = {};
  const tokens = markdown.parse(source, env);
  const missing = new Set<string>();
  for (const token of tokens.flatMap(block => block.children ?? [])) {
    const src = token.type === 'image' ? token.attrGet('src') ?? '' : '';
    if (!src || /^(?:https?:|data:|\/\/)/i.test(src)) {
      continue;
    }
    let dataUrl: string | null = null;
    for (const resolver of resolvers) {
      dataUrl ||= await readImageDataUrl(src, resolver);
    }
    if (dataUrl) {
      token.attrSet('src', dataUrl);
      continue;
    }
    missing.add(readablePath(src));
    token.type = 'text';
    token.content = token.content ? `[${token.content}]` : '';
  }
  return { html: markdown.renderer.render(tokens, markdown.options, env), missingImages: [...missing] };
}

function readablePath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}
