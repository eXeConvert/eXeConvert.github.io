import { DOMParser as XmldomParser } from '@xmldom/xmldom';
import { convertHtmlToElpx, type DocxImportOptions, type DocxImportProgress, type ImportToElpxResult } from './docx-import.js';
import { isZip, unzipDocumentEntries } from './import-files.js';
import { mathMlToLatex } from './mathml-latex.js';

interface TextFormat {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  sup?: boolean;
  sub?: boolean;
  mono?: boolean;
}

interface StyleInfo {
  parent: string;
  displayName: string;
  format: TextFormat;
}

/** An error whose text the interface shows in the user's language. */
export class OdtImportError extends Error {
  constructor(public readonly key: 'error.odtInvalid' | 'error.odtEncrypted') {
    super(key === 'error.odtEncrypted' ? 'The .odt file is protected with a password.' : 'The .odt file could not be read.');
  }
}

export async function convertOdtToElpx(
  file: File,
  options: DocxImportOptions,
  onProgress?: (progress: DocxImportProgress) => void,
): Promise<ImportToElpxResult> {
  onProgress?.({ phase: 'read', message: 'Leyendo el archivo .odt...', messageKey: 'progress.readOdt' });
  const data = new Uint8Array(await file.arrayBuffer());

  onProgress?.({ phase: 'parse', message: 'Analizando el contenido del documento...', messageKey: 'progress.parseOdt' });
  return convertHtmlToElpx(odtToHtml(data), file.name, options, onProgress, 'progress.parseDocumentStructure', { renderLatex: true });
}

export function odtToHtml(data: Uint8Array): string {
  let entries: Record<string, Uint8Array> = {};
  try {
    entries = isZip(data) ? unzipDocumentEntries(data) : {};
  } catch {
    // Reported below as a file that cannot be read.
  }
  const manifest = entries['META-INF/manifest.xml'];
  if (manifest && /<(?:\w+:)?encryption-data\b/.test(decode(manifest))) {
    throw new OdtImportError('error.odtEncrypted');
  }
  if (!entries['content.xml']) {
    throw new OdtImportError('error.odtInvalid');
  }
  return new OdtReader(entries).html();
}

const decode = (data: Uint8Array) => new TextDecoder().decode(data);

function parse(source: string): Element | null {
  try {
    const document = new XmldomParser({ errorHandler: { warning: () => {}, error: () => {} } }).parseFromString(source, 'text/xml');
    return (document?.documentElement as unknown as Element) ?? null;
  } catch {
    return null;
  }
}

// The prefixes of an .odt are always the same, and going by them spares the
// namespaces, which not every DOM this runs on resolves.
const elements = (node: Node) => Array.from(node.childNodes).filter(child => child.nodeType === 1) as Element[];
const find = (node: Node, name: string): Element | undefined => elements(node).find(child => child.nodeName === name);
const attribute = (element: Element | undefined, name: string) => element?.getAttribute(name) ?? '';

class OdtReader {
  private readonly styles = new Map<string, StyleInfo>();
  /** For each list style, the levels that are numbered. */
  private readonly lists = new Map<string, Set<number>>();
  private readonly content: Element;
  private notes: string[] = [];
  private noteCount = 0;

  constructor(private readonly entries: Record<string, Uint8Array>) {
    const content = parse(decode(entries['content.xml']));
    if (!content) {
      throw new OdtImportError('error.odtInvalid');
    }
    this.content = content;
    const common = entries['styles.xml'] ? parse(decode(entries['styles.xml'])) : null;
    for (const root of [common, content]) {
      for (const group of root ? elements(root) : []) {
        if (group.nodeName === 'office:styles' || group.nodeName === 'office:automatic-styles') {
          this.readStyles(group);
        }
      }
    }
  }

  html(): string {
    const body = find(this.content, 'office:body');
    const text = body && find(body, 'office:text');
    if (!text) {
      throw new OdtImportError('error.odtInvalid');
    }
    const html = this.blocks(text) + this.takeNotes();
    // Lines of code are a paragraph each.
    return html.replace(/<\/pre>\s*<pre>/g, '\n').replace(/<\/blockquote>\s*<blockquote>/g, '');
  }

  private readStyles(group: Element): void {
    for (const style of elements(group)) {
      if (style.nodeName === 'text:list-style') {
        const numbered = elements(style)
          .filter(level => level.nodeName === 'text:list-level-style-number' && attribute(level, 'style:num-format') !== '')
          .map(level => Number(attribute(level, 'text:level')));
        this.lists.set(attribute(style, 'style:name'), new Set(numbered));
        continue;
      }
      if (style.nodeName !== 'style:style') {
        continue;
      }
      const properties = find(style, 'style:text-properties');
      const format: TextFormat = {};
      const weight = attribute(properties, 'fo:font-weight');
      const slant = attribute(properties, 'fo:font-style');
      const position = attribute(properties, 'style:text-position');
      const line = attribute(properties, 'style:text-underline-style');
      const through = attribute(properties, 'style:text-line-through-style') || attribute(properties, 'style:text-line-through-type');
      const font = attribute(properties, 'style:font-name') || attribute(properties, 'fo:font-family');
      if (weight) format.bold = weight === 'bold' || Number(weight) >= 600;
      if (slant) format.italic = slant !== 'normal';
      if (line) format.underline = line !== 'none';
      if (through) format.strike = through !== 'none';
      if (position) {
        format.sup = /^(?:super|[1-9])/.test(position);
        format.sub = /^(?:sub|-)/.test(position);
      }
      if (font) format.mono = /mono|courier|consol/i.test(font);
      this.styles.set(`${attribute(style, 'style:family')}:${attribute(style, 'style:name')}`, {
        parent: attribute(style, 'style:parent-style-name'),
        displayName: attribute(style, 'style:display-name') || attribute(style, 'style:name').replace(/_20_/g, ' '),
        format,
      });
    }
  }

  private chain(family: string, name: string): StyleInfo[] {
    const chain: StyleInfo[] = [];
    let style = this.styles.get(`${family}:${name}`);
    while (style && !chain.includes(style)) {
      chain.push(style);
      style = this.styles.get(`${family}:${style.parent}`);
    }
    return chain;
  }

  private formatOf(family: string, name: string): TextFormat {
    return Object.assign({}, ...this.chain(family, name).reverse().map(style => style.format));
  }

  private blocks(container: Element, inside = false): string {
    return elements(container)
      .map(element => this.block(element, inside))
      .join('\n');
  }

  private block(element: Element, inside = false): string {
    switch (element.nodeName) {
      case 'text:h': {
        const level = Math.min(6, Math.max(1, Number(attribute(element, 'text:outline-level')) || 1));
        return this.heading(element, level);
      }
      case 'text:p':
        return this.paragraph(element, inside);
      case 'text:list':
        return this.list(element, 1, '');
      case 'table:table':
        return this.table(element);
      case 'text:section':
      case 'text:index-body':
      case 'draw:text-box':
      case 'text:numbered-paragraph':
        return attribute(element, 'text:display') === 'none' ? '' : this.blocks(element);
      case 'draw:frame':
      case 'draw:g':
      case 'draw:custom-shape':
      case 'draw:rect': {
        const boxes: string[] = [];
        const code = this.drawing(element, boxes);
        return (code ? `<p>${code}</p>` : '') + boxes.join('');
      }
      // Tables of contents, tracked deletions, comments and declarations are not text of the document.
      default:
        return '';
    }
  }

  private heading(element: Element, level: number): string {
    const boxes: string[] = [];
    const code = this.inline(element, {}, boxes).trim();
    // The notes of a section stay at its end.
    const notes = this.takeNotes();
    return `${notes}${code ? `<h${level}>${code}</h${level}>` : ''}${boxes.join('')}`;
  }

  /** `inside` a list or a table, where a formula stays beside its number or in its cell. */
  private paragraph(element: Element, inside: boolean): string {
    const name = attribute(element, 'text:style-name');
    const names = this.chain('paragraph', name).map(style => style.displayName);
    if (names.length === 0) {
      names.push(name.replace(/_20_/g, ' '));
    }
    const headingName = names.map(style => /^Heading (\d+)$/.exec(style)).find(Boolean);
    if (headingName || names.includes('Title')) {
      return this.heading(element, headingName ? Math.min(6, Number(headingName[1])) : 1);
    }
    if (names.some(style => /^Preformatted Text$|^(?:Source )?Code$/i.test(style))) {
      return `<pre>${this.inline(element, { mono: true }, []) || ' '}</pre>`;
    }

    const boxes: string[] = [];
    const { bold, italic } = this.formatOf('paragraph', name);
    // A heading cell is one already, without its letters being bold.
    const base: TextFormat = { bold: bold && !names.includes('Table Heading'), italic };
    const code = this.inline(element, {}, boxes);
    // A formula on a line of its own is a displayed one.
    const alone = /^\s*\\\(((?:(?!\\\)).)*)\\\)\s*([.,;:]?)\s*$/s.exec(code);
    const content = alone ? displayed(alone[1], inside) + alone[2] : hasText(code) ? wrap(code.trim(), base) : code.trim();
    const paragraph = content ? `<p>${content}</p>` : '';
    const quoted = names.some(style => /^(?:Quotations|Quote)$/i.test(style)) && paragraph;
    return (quoted ? `<blockquote>${paragraph}</blockquote>` : paragraph) + boxes.join('');
  }

  private list(element: Element, level: number, inherited: string): string {
    const style = attribute(element, 'text:style-name') || inherited;
    const items = elements(element).filter(item => item.nodeName === 'text:list-item' || item.nodeName === 'text:list-header');
    // Numbered headings are written as lists; so is a paragraph that only wants the indent.
    const headings = items.some(item => elements(item).some(child => child.nodeName === 'text:h'));
    const parts = items.map(item =>
      elements(item)
        .map(child => (child.nodeName === 'text:list' ? this.list(child, level + 1, style) : this.block(child, true)))
        .join(''),
    );
    if (headings) {
      return parts.join('\n');
    }
    const tag = this.lists.get(style)?.has(level) ? 'ol' : 'ul';
    const code = parts
      .filter(Boolean)
      .map(part => {
        // A single paragraph needs no <p> of its own inside the item.
        const single = /^<p>((?:(?!<\/?p>).)*)<\/p>((?:<(ul|ol)>.*<\/\3>)?)$/s.exec(part);
        return `<li>${single ? single[1] + single[2] : part}</li>`;
      })
      .join('');
    // A list that only wraps another one adds nothing but its level.
    const wrapper = /^<li>(<(ul|ol)>.*<\/\2>)<\/li>$/s.exec(code);
    if (wrapper && parts.length === 1) {
      return wrapper[1];
    }
    return code ? `<${tag}>${code}</${tag}>` : '';
  }

  private table(element: Element): string {
    const rows: Array<{ row: Element; heading: boolean }> = [];
    const collect = (node: Element, heading: boolean) => {
      for (const child of elements(node)) {
        if (child.nodeName === 'table:table-row') {
          rows.push({ row: child, heading });
        } else if (/^table:table-(?:header-rows|rows|row-group)$/.test(child.nodeName)) {
          collect(child, heading || child.nodeName === 'table:table-header-rows');
        }
      }
    };
    collect(element, false);
    const code = rows.map(({ row, heading }) => {
      const cells = elements(row)
        .filter(cell => cell.nodeName === 'table:table-cell')
        .map(cell => {
          const tag = heading ? 'th' : 'td';
          const spans = (['columns', 'rows'] as const)
            .map(kind => [kind === 'columns' ? 'colspan' : 'rowspan', Number(attribute(cell, `table:number-${kind}-spanned`))] as const)
            .filter(([, count]) => count > 1)
            .map(([name, count]) => ` ${name}="${count}"`)
            .join('');
          const repeated = Math.min(50, Number(attribute(cell, 'table:number-columns-repeated')) || 1);
          return `<${tag}${spans}>${this.blocks(cell, true).trim()}</${tag}>`.repeat(repeated);
        });
      return `<tr>${cells.join('')}</tr>`;
    });
    return code.length > 0 ? `<table>${code.join('')}</table>` : '';
  }

  /** The text of a paragraph. What cannot go inside one, such as a text box, is left in `boxes`. */
  private inline(node: Node, format: TextFormat, boxes: string[]): string {
    let out = '';
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3 || child.nodeType === 4) {
        out += escapeHtml((child.nodeValue ?? '').replace(/[\t\r\n ]+/g, ' '));
        continue;
      }
      if (child.nodeType !== 1) {
        continue;
      }
      const element = child as Element;
      switch (element.nodeName) {
        case 'text:span': {
          const own = this.formatOf('text', attribute(element, 'text:style-name'));
          const code = this.inline(element, { ...format, ...own }, boxes);
          // Only what this span adds; the formulas inside stay clean.
          out += wrap(code, Object.fromEntries(Object.entries(own).filter(([key, value]) => value && !format[key as keyof TextFormat])));
          break;
        }
        case 'text:s':
          out += '\u00a0'.repeat(Math.min(200, Number(attribute(element, 'text:c')) || 1)).replace(/^\u00a0$/, ' ');
          break;
        case 'text:tab':
          out += ' ';
          break;
        case 'text:line-break':
          out += '<br />';
          break;
        case 'text:a': {
          const code = this.inline(element, format, boxes);
          const href = attribute(element, 'xlink:href');
          out += /^(?:https?|mailto|ftp|tel):/i.test(href) && code.trim() ? `<a href="${escapeHtml(href)}">${code}</a>` : code;
          break;
        }
        case 'text:note':
          out += this.note(element);
          break;
        case 'draw:a':
          out += this.inline(element, format, boxes);
          break;
        case 'draw:frame':
        case 'draw:g':
        case 'draw:custom-shape':
        case 'draw:rect':
          out += this.drawing(element, boxes);
          break;
        case 'office:annotation':
        case 'office:annotation-end':
        case 'text:change':
        case 'text:change-start':
        case 'text:change-end':
        case 'text:soft-page-break':
        case 'text:ruby-text':
          break;
        default:
          // Fields (dates, numbering, references) keep the text they show.
          out += this.inline(element, format, boxes);
      }
    }
    return out;
  }

  private drawing(element: Element, boxes: string[]): string {
    if (element.nodeName === 'draw:g') {
      return elements(element).map(child => this.drawing(child, boxes)).join('');
    }
    if (element.nodeName !== 'draw:frame') {
      const text = this.blocks(element);
      if (hasText(text)) {
        boxes.push(text);
      }
      return '';
    }
    const object = find(element, 'draw:object');
    const formula = object && this.formula(object);
    if (formula) {
      return formula;
    }
    const box = find(element, 'draw:text-box');
    if (box) {
      boxes.push(this.blocks(box));
      return '';
    }
    const alt = [find(element, 'svg:title'), find(element, 'svg:desc')].map(item => item?.textContent?.trim()).find(Boolean) ?? '';
    // The same picture may come in several formats, the best one first.
    for (const image of elements(element).filter(child => child.nodeName === 'draw:image')) {
      const embedded = find(image, 'office:binary-data')?.textContent?.replace(/\s+/g, '');
      const data = embedded ? null : this.entries[partPath(attribute(image, 'xlink:href'))];
      const mime = data ? imageMime(data) : null;
      if (data && mime) {
        return `<img src="data:${mime};base64,${toBase64(data)}" alt="${escapeHtml(alt)}" />`;
      }
    }
    return '';
  }

  private formula(object: Element): string | null {
    const inside = elements(object).find(child => /(?:^|:)math$/.test(child.nodeName));
    const part = this.entries[`${partPath(attribute(object, 'xlink:href'))}/content.xml`];
    const source = inside ? inside.toString() : part ? decode(part) : '';
    // A chart or a spreadsheet is an embedded object too.
    if (!/<(?:\w+:)?math\b/.test(source.slice(0, 2000))) {
      return null;
    }
    try {
      const latex = mathMlToLatex(source.replace(/<!DOCTYPE[^>]*>/, ''));
      return latex ? `\\(${escapeHtml(latex)}\\)` : '';
    } catch {
      return null;
    }
  }

  private note(element: Element): string {
    const body = find(element, 'text:note-body');
    if (!body) {
      return '';
    }
    this.noteCount += 1;
    const mark = `<sup>${this.noteCount}</sup>`;
    this.notes.push(this.blocks(body).replace(/^\s*(<p>)?/, `$1${mark} `));
    return mark;
  }

  private takeNotes(): string {
    const notes = this.notes.join('');
    this.notes = [];
    return notes;
  }
}

/** Fractions and limits keep the size they have in the document. */
const displayed = (latex: string, inside: boolean) =>
  inside ? `\\(${/\\(?:d?frac|lim|sum|prod|int|bigcup|bigcap)\b/.test(latex) ? '\\displaystyle ' : ''}${latex}\\)` : `\\[${latex}\\]`;

const partPath = (href: string) => {
  const path = href.replace(/^\.\//, '').replace(/\/$/, '');
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
};

const hasText = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\\\([\s\S]*?\\\)|&nbsp;/g, '').trim() !== '' || /<img\b/.test(html);

const FORMAT_TAGS: Array<[keyof TextFormat, string]> = [
  ['mono', 'code'], ['sup', 'sup'], ['sub', 'sub'], ['strike', 'del'], ['underline', 'u'], ['italic', 'em'], ['bold', 'strong'],
];

function wrap(code: string, format: TextFormat): string {
  if (!hasText(code) || /^\s*<img\b[^>]*>\s*$/.test(code)) {
    return code;
  }
  // The spaces stay outside, where they still part the words.
  const [, before, text, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(code)!;
  return before + FORMAT_TAGS.reduce((out, [key, tag]) => (format[key] ? `<${tag}>${out}</${tag}>` : out), text) + after;
}

export function imageMime(data: Uint8Array): string | null {
  const head = String.fromCharCode(...data.subarray(0, 12));
  if (head.startsWith('\x89PNG')) return 'image/png';
  if (head.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (head.startsWith('GIF8')) return 'image/gif';
  if (head.startsWith('RIFF') && head.endsWith('WEBP')) return 'image/webp';
  if (head.startsWith('BM')) return 'image/bmp';
  return /<svg[\s>]/.test(decode(data.subarray(0, 1000))) ? 'image/svg+xml' : null;
}

function toBase64(data: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < data.length; index += 0x8000) {
    binary += String.fromCharCode(...data.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
