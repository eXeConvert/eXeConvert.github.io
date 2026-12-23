import { strToU8, zipSync, type Zippable } from 'fflate';
import temml from 'temml';
import {
  buildMathEnabledSourcePreviewHtml,
  convertElpxToHtml,
  parseDataUrlImage,
  sanitizeLatexMathExpression,
  type ConvertProgress,
  type ElpxExportOptions,
  type ElpxHtmlResult,
} from './converter.js';
import { mathMlToStarMath } from './starmath.js';

export const ODT_MIME = 'application/vnd.oasis.opendocument.text';
const FORMULA_MIME = 'application/vnd.oasis.opendocument.formula';

const NAMESPACES = [
  ['office', 'urn:oasis:names:tc:opendocument:xmlns:office:1.0'],
  ['style', 'urn:oasis:names:tc:opendocument:xmlns:style:1.0'],
  ['text', 'urn:oasis:names:tc:opendocument:xmlns:text:1.0'],
  ['table', 'urn:oasis:names:tc:opendocument:xmlns:table:1.0'],
  ['draw', 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0'],
  ['fo', 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0'],
  ['svg', 'urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0'],
  ['xlink', 'http://www.w3.org/1999/xlink'],
  ['dc', 'http://purl.org/dc/elements/1.1/'],
  ['meta', 'urn:oasis:names:tc:opendocument:xmlns:meta:1.0'],
  ['config', 'urn:oasis:names:tc:opendocument:xmlns:config:1.0'],
  ['ooo', 'http://openoffice.org/2004/office'],
]
  .map(([prefix, uri]) => `xmlns:${prefix}="${uri}"`)
  .join(' ');
const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';

/** The text area of an A4 page with 2 cm margins. */
const PAGE_WIDTH_CM = 17;
const PAGE_HEIGHT_CM = 23;
const CM_PER_PX = 2.54 / 96;

const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
};

const MATH_ENVIRONMENTS = 'equation|align|gather|multline|eqnarray|alignat|flalign';
const FORMULA = new RegExp(
  `\\\\begin\\{((?:${MATH_ENVIRONMENTS})\\*?)\\}([\\s\\S]+?)\\\\end\\{\\1\\}|\\\\\\(([\\s\\S]+?)\\\\\\)|\\\\\\[([\\s\\S]+?)\\\\\\]|\\$\\$([\\s\\S]+?)\\$\\$|\\$([^$\\n]+)\\$`,
  'g',
);

// Marks around a displayed formula until its paragraph is written. The full
// stop or comma that follows one stays with it.
const DISPLAY_START = '\u0002';
const DISPLAY_END = '\u0003';
const DISPLAYED = /\u0002([^\u0003]*\u0003(?:[.,;:](?=\s|<|$))?)/;
const inOneLine = (code: string) => code.replace(/[\u0002\u0003]/g, '');

type TextFlag = 'bold' | 'italic' | 'underline' | 'strike' | 'sup' | 'sub' | 'code';
type Align = '' | 'center' | 'end' | 'justify';

const FLAG_PROPERTIES: Record<TextFlag, string> = {
  bold: 'fo:font-weight="bold" style:font-weight-asian="bold" style:font-weight-complex="bold"',
  italic: 'fo:font-style="italic" style:font-style-asian="italic" style:font-style-complex="italic"',
  underline: 'style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"',
  strike: 'style:text-line-through-style="solid"',
  sup: 'style:text-position="super 58%"',
  sub: 'style:text-position="sub 58%"',
  code: 'style:font-name="Liberation Mono"',
};
const FLAG_ORDER = Object.keys(FLAG_PROPERTIES) as TextFlag[];

const FLAG_TAGS: Record<string, TextFlag> = {
  strong: 'bold', b: 'bold', em: 'italic', i: 'italic', cite: 'italic', u: 'underline', ins: 'underline', del: 'strike', s: 'strike',
  strike: 'strike', sup: 'sup', sub: 'sub', code: 'code', kbd: 'code', samp: 'code', tt: 'code',
};

const INLINE_BLOCKERS = new Set([
  'address', 'article', 'aside', 'blockquote', 'caption', 'center', 'dd', 'details', 'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure',
  'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'summary', 'table', 'ul',
]);

export interface OdtResult {
  blob: Blob;
  filename: string;
  previewHtml: string;
  pageCount: number;
}

export async function convertElpxToOdt(
  file: File,
  options?: ElpxExportOptions,
  onProgress?: (progress: ConvertProgress) => void,
): Promise<OdtResult> {
  // The formulas have to arrive as LaTeX, not drawn by the exported pages.
  const html = await convertElpxToHtml(file, { ...options, useRenderedPages: false }, onProgress);
  return convertHtmlToOdtResult(html, file.name, onProgress);
}

export function convertHtmlToOdtResult(
  source: ElpxHtmlResult,
  inputName: string,
  onProgress?: (progress: ConvertProgress) => void,
): OdtResult {
  onProgress?.({ phase: 'docx', message: 'Generando el documento .odt...', messageKey: 'progress.generateOdt' });
  return {
    blob: new Blob([new OdtWriter(source.title, source.language).write(source.html)], { type: ODT_MIME }),
    filename: `${inputName.replace(/\.[^.]+$/, '') || 'documento'}.odt`,
    previewHtml: buildMathEnabledSourcePreviewHtml(source.html, source.title, source.language),
    pageCount: source.pageCount,
  };
}

class OdtWriter {
  private readonly files: Zippable = {};
  private readonly manifest: string[] = [];
  private readonly textStyles = new Set<string>();
  private readonly paragraphStyles = new Map<string, string>();
  private readonly tableStyles: string[] = [];
  private readonly pictures = new Map<string, string>();
  private formulas = 0;
  private frames = 0;

  constructor(
    private readonly title: string,
    private readonly language: string,
  ) {}

  write(html: string): Uint8Array<ArrayBuffer> {
    const document = new DOMParser().parseFromString(html, 'text/html');
    joinBrokenFormulas(document.body);
    const body = this.blocks(document.body, '', {}) || paragraph('Text_20_body', '');

    const content = `${XML}<office:document-content ${NAMESPACES} office:version="1.3">
<office:automatic-styles>${this.automaticStyles()}</office:automatic-styles>
<office:body><office:text>${body}</office:text></office:body>
</office:document-content>`;
    // The type goes first and uncompressed, so that it can be read off the file.
    const files: Zippable = {
      mimetype: [strToU8(ODT_MIME), { level: 0 }],
      'META-INF/manifest.xml': strToU8(this.manifestXml()),
      'content.xml': strToU8(content),
      'styles.xml': strToU8(this.stylesXml()),
      'meta.xml': strToU8(this.metaXml()),
      'settings.xml': strToU8(settingsXml()),
      ...this.files,
    };
    return zipSync(files) as Uint8Array<ArrayBuffer>;
  }

  /** The content of a container: blocks as they come, and loose text gathered in paragraphs. */
  private blocks(container: Node, style: string, context: { align?: Align }): string {
    const out: string[] = [];
    let inline: Node[] = [];
    const flush = () => {
      const code = this.inlineAll(inline, new Set());
      if (code.trim()) {
        const base = style || 'Text_20_body';
        out.push(this.paragraphs(code, this.paragraphStyle(base, context.align ?? ''), this.paragraphStyle(base, 'center')));
      }
      inline = [];
    };
    for (const child of Array.from(container.childNodes)) {
      if (child instanceof HTMLElement && isBlock(child)) {
        flush();
        out.push(this.block(child, style, context));
      } else {
        inline.push(child);
      }
    }
    flush();
    return out.join('');
  }

  private block(element: HTMLElement, style: string, context: { align?: Align }): string {
    const tag = element.tagName.toLowerCase();
    const align = alignment(element) || context.align || '';
    if (/^h[1-6]$/.test(tag)) {
      const level = tag.slice(1);
      const code = trimSpaces(inOneLine(this.inlineAll(element.childNodes, new Set())));
      return code ? `<text:h text:style-name="Heading_20_${level}" text:outline-level="${level}">${code}</text:h>` : '';
    }
    switch (tag) {
      case 'script':
      case 'style':
        return '';
      case 'ul':
      case 'ol':
        return this.list(element, true);
      case 'table':
        return this.table(element);
      case 'pre':
        return this.preformatted(element);
      case 'hr':
        return paragraph('Horizontal_20_Line', '');
      case 'blockquote':
        return this.blocks(element, 'Quotations', { align });
      case 'dt':
        return this.blocks(element, 'Term', { align });
      case 'dd':
        return this.blocks(element, 'Definition', { align });
      case 'caption':
      case 'figcaption':
        return this.blocks(element, 'Caption', { align });
      case 'figure':
        return this.blocks(element, style, { align: align || 'center' });
      default:
        return this.blocks(element, /\bfigcaption\b/i.test(element.className) ? 'Caption' : style, { align });
    }
  }

  /** Displayed formulas leave the text around them and take a paragraph of their own. */
  private paragraphs(code: string, style: string, formulaStyle: string): string {
    return code
      .split(DISPLAYED)
      .map((part, index) => {
        const text = trimSpaces(inOneLine(part));
        return text ? paragraph(index % 2 ? formulaStyle : style, text) : '';
      })
      .join('');
  }

  private list(element: HTMLElement, outer: boolean): string {
    const ordered = element.tagName === 'OL';
    const start = Number.parseInt(element.getAttribute('start') ?? '', 10);
    const items = Array.from(element.children).map((item, index) => {
      // A list placed straight inside another one belongs to the item before it.
      const content =
        item.tagName === 'UL' || item.tagName === 'OL' ? this.list(item as HTMLElement, false) : this.listItem(item as HTMLElement);
      const from = ordered && index === 0 && start > 1 ? ` text:start-value="${start}"` : '';
      return content ? `<text:list-item${from}>${content}</text:list-item>` : '';
    });
    const code = items.join('');
    // Without a style, a nested list would follow the kind of the one around it.
    return code ? `<text:list text:style-name="${ordered ? 'Numbering_20_1' : 'List_20_1'}"${outer ? ' text:continue-numbering="false"' : ''}>${code}</text:list>` : '';
  }

  private listItem(item: HTMLElement): string {
    const out: string[] = [];
    let inline: Node[] = [];
    const flush = () => {
      const code = this.inlineAll(inline, new Set());
      if (code.trim()) {
        out.push(this.paragraphs(code, 'List_20_Contents', 'List_20_Contents'));
      }
      inline = [];
    };
    for (const child of Array.from(item.childNodes)) {
      if (!(child instanceof HTMLElement) || !isBlock(child)) {
        inline.push(child);
        continue;
      }
      flush();
      out.push(child.tagName === 'UL' || child.tagName === 'OL' ? this.list(child, false) : this.block(child, 'List_20_Contents', {}));
    }
    flush();
    // An item can hold paragraphs and lists only.
    const code = out.join('');
    return /<table:table /.test(code) ? code.replace(/<table:table [\s\S]*?<\/table:table>/g, table => tableAsText(table)) : code;
  }

  private table(element: HTMLElement): string {
    const rows = Array.from(element.querySelectorAll('tr')).filter(row => row.closest('table') === element);
    // Cells that a rowspan or a colspan keeps occupied, by row.
    const taken: boolean[][] = [];
    const lines = rows.map((row, rowIndex) => {
      const cells: string[] = [];
      let column = 0;
      const skip = () => {
        while (taken[rowIndex]?.[column]) {
          cells.push('<table:covered-table-cell/>');
          column += 1;
        }
      };
      for (const cell of Array.from(row.children)) {
        if (!/^T[DH]$/.test(cell.tagName)) {
          continue;
        }
        skip();
        const colspan = span(cell, 'colspan', 1000);
        const rowspan = Math.min(span(cell, 'rowspan', 1000), rows.length - rowIndex);
        for (let down = 1; down < rowspan; down += 1) {
          for (let right = 0; right < colspan; right += 1) {
            (taken[rowIndex + down] ??= [])[column + right] = true;
          }
        }
        const style = cell.tagName === 'TH' ? 'Table_20_Heading' : 'Table_20_Contents';
        const content = this.blocks(cell, style, { align: alignment(cell as HTMLElement) }) || paragraph(style, '');
        const spans = `${colspan > 1 ? ` table:number-columns-spanned="${colspan}"` : ''}${rowspan > 1 ? ` table:number-rows-spanned="${rowspan}"` : ''}`;
        cells.push(`<table:table-cell table:style-name="Cell" office:value-type="string"${spans}>${content}</table:table-cell>`);
        cells.push('<table:covered-table-cell/>'.repeat(colspan - 1));
        column += colspan;
      }
      skip();
      return { cells, column, heading: row.children.length > 0 && Array.from(row.children).every(cell => cell.tagName === 'TH') };
    });
    const width = Math.max(0, ...lines.map(line => line.column));
    if (width === 0) {
      return '';
    }
    const name = `Table${this.tableStyles.length + 1}`;
    this.tableStyles.push(name);
    const code = lines.map(({ cells, column, heading }) => {
      const empty = `<table:table-cell table:style-name="Cell">${paragraph('Table_20_Contents', '')}</table:table-cell>`.repeat(width - column);
      return { heading, code: `<table:table-row>${cells.join('')}${empty}</table:table-row>` };
    });
    const headings = code.findIndex(line => !line.heading);
    const header = code.slice(0, headings < 0 ? 0 : headings).map(line => line.code).join('');
    const rest = code.slice(headings < 0 ? 0 : headings).map(line => line.code).join('');
    const caption = Array.from(element.children).find(child => child.tagName === 'CAPTION');
    return `${caption ? this.block(caption as HTMLElement, '', {}) : ''}<table:table table:name="${name}" table:style-name="Table"><table:table-column table:number-columns-repeated="${width}"/>${
      header ? `<table:table-header-rows>${header}</table:table-header-rows>` : ''
    }${rest}</table:table>${paragraph('After_20_Table', '')}`;
  }

  private preformatted(element: HTMLElement): string {
    for (const lineBreak of Array.from(element.querySelectorAll('br'))) {
      lineBreak.replaceWith('\n');
    }
    const lines = (element.textContent ?? '').replace(/\r/g, '').replace(/^\n|\n+$/g, '').split('\n');
    return lines.map(line => paragraph('Preformatted_20_Text', spaces(line))).join('');
  }

  private inlineAll(nodes: Iterable<Node> | ArrayLike<Node>, flags: Set<TextFlag>): string {
    // The parser of the CLI cuts a text at every &amp;, and a formula with it.
    const out: string[] = [];
    let text = '';
    for (const node of Array.from(nodes as ArrayLike<Node>)) {
      if (node.nodeType === 3) {
        text += node.textContent ?? '';
      } else if (node.nodeType === 1) {
        out.push(this.text(text, flags), this.inline(node, flags));
        text = '';
      }
    }
    return out.join('') + this.text(text, flags);
  }

  private inline(node: Node, flags: Set<TextFlag>): string {
    if (!(node instanceof Element)) {
      return '';
    }
    const tag = node.tagName.toLowerCase();
    if (tag === 'br') {
      return '<text:line-break/>';
    }
    if (tag === 'img') {
      return this.image(node);
    }
    if (tag === 'math') {
      return this.mathMl(new XMLSerializer().serializeToString(node)) ?? this.text(node.textContent ?? '', flags);
    }
    if (tag === 'script' || tag === 'style' || tag === 'svg') {
      return '';
    }
    const flag = FLAG_TAGS[tag];
    const inner = flag && !flags.has(flag) ? new Set([...flags, flag]) : flags;
    const code = this.inlineAll(node.childNodes, inner);
    if (tag === 'a') {
      const href = (node.getAttribute('href') ?? '').trim();
      return /^(?:https?|mailto|ftp|tel):/i.test(href) && code
        ? `<text:a xlink:type="simple" xlink:href="${escapeXml(href)}" text:style-name="Internet_20_link">${inOneLine(code)}</text:a>`
        : code;
    }
    return code;
  }

  private text(value: string, flags: Set<TextFlag>): string {
    const out: string[] = [];
    let last = 0;
    const plain = (text: string) => {
      const code = escapeXml(text.replace(/[ \t\r\n\f]+/g, ' '));
      if (code) {
        out.push(flags.size > 0 ? `<text:span text:style-name="${this.textStyle(flags)}">${code}</text:span>` : code);
      }
    };
    for (const match of value.matchAll(FORMULA)) {
      const [whole, environment, body, inline, display, dollars, dollar] = match;
      const expression = body ?? inline ?? display ?? dollars ?? dollar ?? '';
      const code = expression.trim() ? this.latex(expression, environment, inline === undefined && dollar === undefined) : null;
      if (code) {
        plain(value.slice(last, match.index));
        out.push(code);
        last = match.index + whole.length;
      }
    }
    plain(value.slice(last));
    return out.join('');
  }

  private latex(expression: string, environment: string | undefined, display: boolean): string | null {
    const clean = sanitizeLatexMathExpression(expression);
    const name = environment?.replace('*', '');
    const source = name && name !== 'equation' ? `\\begin{${environment}}${clean}\\end{${environment}}` : clean;
    try {
      // What temml cannot read stays in the text as the author wrote it.
      const code = this.formula(temml.renderToString(source, { displayMode: display, xml: true, throwOnError: true }), source);
      return display ? DISPLAY_START + code + DISPLAY_END : code;
    } catch {
      return null;
    }
  }

  private mathMl(source: string): string | null {
    try {
      return this.formula(source);
    } catch {
      return null;
    }
  }

  /** An embedded formula object: MathML for any program, StarMath for LibreOffice's editor and the LaTeX it comes from. */
  private formula(source: string, latex?: string): string {
    // LibreOffice measures a formula made only of symbols (ℕ, ∞) too short and
    // cuts them; an empty group after them gives it the height of a letter.
    const code = mathMlToStarMath(source);
    const starMath = /["\d]|(?:^|[^\p{L}])\p{L}(?![\p{L}\d])/u.test(code.replace(/[ℕℤℚℝℂ]/g, '')) ? code : `${code} {}`;
    const inner = source
      .replace(/^[\s\S]*?<math\b[^>]*>/, '')
      .replace(/<\/math>\s*$/, '')
      .replace(/ (?:class|style|xmlns)="[^"]*"/g, '')
      .replace(/<annotation\b[\s\S]*?<\/annotation>|<\/?semantics\b[^>]*>/g, '');
    const annotation = (encoding: string, text: string) => `<annotation encoding="${encoding}">${escapeXml(text)}</annotation>`;
    const name = `Object ${(this.formulas += 1)}`;
    this.add(
      `${name}/content.xml`,
      strToU8(
        `${XML}<math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><semantics><mrow>${inner}</mrow>${annotation('StarMath 5.0', starMath)}${
          latex ? annotation('application/x-tex', latex) : ''
        }</semantics></math>`,
      ),
      'text/xml',
    );
    this.manifest.push(entry(`${name}/`, FORMULA_MIME));
    // Without a size, the program measures the formula when it opens the document.
    return `<draw:frame draw:style-name="Formula" draw:name="${name}" text:anchor-type="as-char"><draw:object xlink:href="./${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>${
      latex ? `<svg:desc>${escapeXml(latex)}</svg:desc>` : ''
    }</draw:frame>`;
  }

  private image(element: Element): string {
    const src = element.getAttribute('src') ?? '';
    const alt = (element.getAttribute('alt') ?? '').trim();
    const picture = src.startsWith('data:') ? parseDataUrlImage(src) : null;
    const extension = picture ? IMAGE_EXTENSIONS[picture.mime] : undefined;
    if (!picture || !extension) {
      return alt ? escapeXml(`[${alt}]`) : '';
    }
    let path = this.pictures.get(src);
    if (!path) {
      path = `Pictures/image${this.pictures.size + 1}.${extension}`;
      this.pictures.set(src, path);
      this.add(path, picture.data, picture.mime);
    }

    const natural = { width: picture.width || 300, height: picture.height || 200 };
    const asked = { width: pixels(element.getAttribute('width')), height: pixels(element.getAttribute('height')) };
    const width = asked.width || (asked.height ? (asked.height * natural.width) / natural.height : natural.width);
    const height = asked.height && asked.width ? asked.height : (width * natural.height) / natural.width;
    const most = Number(element.getAttribute('data-max-width')) || Infinity;
    const scale = Math.min(1, most / width, PAGE_WIDTH_CM / (width * CM_PER_PX), PAGE_HEIGHT_CM / (height * CM_PER_PX));
    const size = (value: number) => `${(value * scale * CM_PER_PX).toFixed(3)}cm`;
    return `<draw:frame draw:style-name="Graphics" draw:name="Image ${(this.frames += 1)}" text:anchor-type="as-char" svg:width="${size(width)}" svg:height="${size(height)}"><draw:image xlink:href="${path}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>${
      alt ? `<svg:desc>${escapeXml(alt)}</svg:desc>` : ''
    }</draw:frame>`;
  }

  private add(path: string, data: Uint8Array, mime: string): void {
    this.files[path] = data;
    this.manifest.push(entry(path, mime));
  }

  private textStyle(flags: Set<TextFlag>): string {
    const name = FLAG_ORDER.filter(flag => flags.has(flag)).join('-');
    this.textStyles.add(name);
    return name;
  }

  private paragraphStyle(parent: string, align: Align): string {
    if (!align) {
      return parent;
    }
    const key = `${parent}|${align}`;
    if (!this.paragraphStyles.has(key)) {
      this.paragraphStyles.set(key, `P${this.paragraphStyles.size + 1}`);
    }
    return this.paragraphStyles.get(key)!;
  }

  private automaticStyles(): string {
    const text = Array.from(this.textStyles, name => {
      const properties = name.split('-').map(flag => FLAG_PROPERTIES[flag as TextFlag]).join(' ');
      return `<style:style style:name="${name}" style:family="text"><style:text-properties ${properties}/></style:style>`;
    });
    const paragraphs = Array.from(this.paragraphStyles, ([key, name]) => {
      const [parent, align] = key.split('|');
      return `<style:style style:name="${name}" style:family="paragraph" style:parent-style-name="${parent}"><style:paragraph-properties fo:text-align="${align}" style:justify-single-word="false"/></style:style>`;
    });
    return [
      ...text,
      ...paragraphs,
      '<style:style style:name="Table" style:family="table"><style:table-properties style:rel-width="100%" table:align="margins" table:border-model="collapsing"/></style:style>',
      '<style:style style:name="Cell" style:family="table-cell"><style:table-cell-properties fo:padding="0.12cm" fo:border="0.5pt solid #999999"/></style:style>',
      '<style:style style:name="Formula" style:family="graphic"><style:graphic-properties style:vertical-pos="middle" style:vertical-rel="text" fo:margin-left="0.03cm" fo:margin-right="0.03cm" fo:padding="0cm" fo:border="none" draw:ole-draw-aspect="1"/></style:style>',
      '<style:style style:name="Graphics" style:family="graphic"><style:graphic-properties style:vertical-pos="top" style:vertical-rel="baseline" fo:padding="0cm" fo:border="none"/></style:style>',
    ].join('');
  }

  private stylesXml(): string {
    const [language, country] = (this.language || 'es').split(/[-_]/);
    const region = country?.toUpperCase() || ({ es: 'ES', ca: 'ES', gl: 'ES', eu: 'ES', en: 'GB' } as Record<string, string>)[language] || 'none';
    const style = (name: string, parent: string, paragraphProperties: string, textProperties = '', attributes = '') =>
      `<style:style style:name="${name.replace(/ /g, '_20_')}" style:display-name="${name}" style:family="paragraph"${
        parent ? ` style:parent-style-name="${parent.replace(/ /g, '_20_')}"` : ''
      }${attributes}><style:paragraph-properties ${paragraphProperties}/>${textProperties ? `<style:text-properties ${textProperties}/>` : ''}</style:style>`;
    const headings = ['20pt', '16pt', '14pt', '12pt', '11pt', '11pt'].map((size, index) =>
      style(
        `Heading ${index + 1}`,
        'Standard',
        `fo:margin-top="${index < 2 ? '0.6cm' : '0.45cm'}" fo:margin-bottom="0.2cm" fo:keep-with-next="always"`,
        `fo:font-size="${size}" fo:font-weight="bold"${index === 5 ? ' fo:font-style="italic"' : ''}`,
        ` style:next-style-name="Text_20_body" style:default-outline-level="${index + 1}"`,
      ),
    );
    const level = (index: number, body: (label: string) => string) =>
      body(
        `<style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="${(index + 1) * 0.75}cm" fo:text-indent="-0.6cm" fo:margin-left="${(index + 1) * 0.75}cm"/></style:list-level-properties>`,
      );
    const levels = Array.from({ length: 10 }, (_, index) => index);
    const numbers = ['1', 'a', 'i'];
    const bullets = ['•', '◦', '▪'];
    return `${XML}<office:document-styles ${NAMESPACES} office:version="1.3">
<office:font-face-decls><style:font-face style:name="Liberation Serif" svg:font-family="&apos;Liberation Serif&apos;" style:font-family-generic="roman" style:font-pitch="variable"/><style:font-face style:name="Liberation Mono" svg:font-family="&apos;Liberation Mono&apos;" style:font-family-generic="modern" style:font-pitch="fixed"/></office:font-face-decls>
<office:styles>
<style:default-style style:family="graphic"/>
<style:default-style style:family="paragraph"><style:paragraph-properties style:tab-stop-distance="1.25cm" style:writing-mode="page"/><style:text-properties style:font-name="Liberation Serif" fo:font-size="11pt" fo:language="${escapeXml(language)}" fo:country="${escapeXml(region)}"/></style:default-style>
<style:default-style style:family="table"/>
${style('Standard', '', 'fo:orphans="2" fo:widows="2"', '', ' style:class="text"')}
${style('Text body', 'Standard', 'fo:margin-top="0cm" fo:margin-bottom="0.21cm" fo:line-height="115%"', '', ' style:class="text"')}
${headings.join('\n')}
${style('Quotations', 'Text body', 'fo:margin-left="1cm" fo:margin-right="1cm"')}
${style('Preformatted Text', 'Standard', 'fo:margin-top="0cm" fo:margin-bottom="0cm" fo:text-align="start"', 'style:font-name="Liberation Mono" fo:font-size="9.5pt"')}
${style('Caption', 'Standard', 'fo:margin-top="0.1cm" fo:margin-bottom="0.3cm"', 'fo:font-size="10pt" fo:font-style="italic"')}
${style('Term', 'Text body', 'fo:keep-with-next="always"', 'fo:font-weight="bold"')}
${style('Definition', 'Text body', 'fo:margin-left="1cm"')}
${style('List Contents', 'Text body', 'fo:margin-bottom="0.1cm"')}
${style('Table Contents', 'Standard', 'fo:margin-top="0cm" fo:margin-bottom="0cm"')}
${style('Table Heading', 'Table Contents', 'fo:text-align="center"', 'fo:font-weight="bold"')}
${style('After Table', 'Standard', 'fo:margin-top="0cm" fo:margin-bottom="0cm"', 'fo:font-size="6pt"')}
${style('Horizontal Line', 'Standard', 'fo:margin-top="0cm" fo:margin-bottom="0.4cm" fo:border-bottom="0.5pt solid #999999"', 'fo:font-size="6pt"')}
<style:style style:name="Internet_20_link" style:display-name="Internet link" style:family="text"><style:text-properties fo:color="#0563c1" style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/></style:style>
<text:list-style style:name="List_20_1" style:display-name="List 1">${levels.map(index => level(index, label => `<text:list-level-style-bullet text:level="${index + 1}" text:bullet-char="${bullets[index % 3]}">${label}</text:list-level-style-bullet>`)).join('')}</text:list-style>
<text:list-style style:name="Numbering_20_1" style:display-name="Numbering 1">${levels.map(index => level(index, label => `<text:list-level-style-number text:level="${index + 1}" style:num-format="${numbers[index % 3]}" style:num-suffix=".">${label}</text:list-level-style-number>`)).join('')}</text:list-style>
</office:styles>
<office:automatic-styles><style:page-layout style:name="Page"><style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" style:print-orientation="portrait" fo:margin="2cm" fo:margin-top="2cm" fo:margin-bottom="2cm" fo:margin-left="2cm" fo:margin-right="2cm"/></style:page-layout></office:automatic-styles>
<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="Page"/></office:master-styles>
</office:document-styles>`;
  }

  private metaXml(): string {
    return `${XML}<office:document-meta ${NAMESPACES} office:version="1.3"><office:meta><meta:generator>eXeConvert</meta:generator><dc:title>${escapeXml(
      this.title,
    )}</dc:title><dc:language>${escapeXml(this.language || 'es')}</dc:language><dc:date>${new Date().toISOString().slice(0, 19)}</dc:date></office:meta></office:document-meta>`;
  }

  private manifestXml(): string {
    const parts = ['content.xml', 'styles.xml', 'meta.xml', 'settings.xml'].map(path => entry(path, 'text/xml'));
    return `${XML}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">${[
      `<manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="${ODT_MIME}"/>`,
      ...parts,
      ...this.manifest,
    ].join('')}</manifest:manifest>`;
  }
}

/** Formulas sit on the line of the text, instead of hanging from it. */
function settingsXml(): string {
  return `${XML}<office:document-settings ${NAMESPACES} office:version="1.3"><office:settings><config:config-item-set config:name="ooo:configuration-settings"><config:config-item config:name="MathBaselineAlignment" config:type="boolean">true</config:config-item></config:config-item-set></office:settings></office:document-settings>`;
}

const entry = (path: string, mime: string) => `<manifest:file-entry manifest:full-path="${escapeXml(path)}" manifest:media-type="${mime}"/>`;
const paragraph = (style: string, code: string) => `<text:p text:style-name="${style}">${code}</text:p>`;

/** eXeLearning's editor breaks a long formula with <br>, which would split it in two texts. */
function joinBrokenFormulas(body: HTMLElement): void {
  for (const element of Array.from(body.querySelectorAll('p, div, li, td, th, dd, figcaption, blockquote'))) {
    if (!element.querySelector('br') || element.querySelector('p, div, li, td, th, dd, blockquote')) {
      continue;
    }
    const html = element.innerHTML;
    const joined = html.replace(/\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$[\s\S]*?\$\$|\\begin\{([a-z]+\*?)\}[\s\S]*?\\end\{\1\}/g, formula =>
      formula.replace(/<br\s*\/?>/gi, '\n'),
    );
    if (joined !== html) {
      element.innerHTML = joined;
    }
  }
}

function isBlock(element: HTMLElement): boolean {
  const tag = element.tagName.toLowerCase();
  // An inline element may still wrap blocks, as a link around a figure does.
  return INLINE_BLOCKERS.has(tag) || (tag !== 'svg' && tag !== 'math' && Array.from(element.children).some(child => isBlock(child as HTMLElement)));
}

function alignment(element: HTMLElement): Align {
  const style = (element.getAttribute('style') ?? '').toLowerCase();
  const value = /text-align\s*:\s*(\w+)/.exec(style)?.[1] ?? element.getAttribute('align')?.toLowerCase() ?? '';
  if (value === 'center' || value === 'justify') {
    return value;
  }
  if (value === 'right' || value === 'end') {
    return 'end';
  }
  // A centred image says so itself.
  const image = element.children.length === 1 && element.children[0].tagName === 'IMG' && !element.textContent?.trim() ? element.children[0] : null;
  const imageStyle = image?.getAttribute('style') ?? '';
  return /margin-left\s*:\s*auto/i.test(imageStyle) ? (/margin-right\s*:\s*auto/i.test(imageStyle) ? 'center' : 'end') : '';
}

function span(cell: Element, name: string, limit: number): number {
  const value = Number.parseInt(cell.getAttribute(name) ?? '', 10);
  return value > 1 ? Math.min(value, limit) : 1;
}

function pixels(value: string | null): number {
  return value && /^\s*[\d.]+\s*(?:px)?\s*$/.test(value) ? Number.parseFloat(value) : 0;
}

/** A table inside a list item: its paragraphs, one after another. */
function tableAsText(table: string): string {
  return (table.match(/<text:p\b[^>]*>[\s\S]*?<\/text:p>|<text:list\b[\s\S]*<\/text:list>/g) ?? []).join('');
}

const trimSpaces = (code: string) => code.replace(/^(?: |<text:line-break\/>)+|(?: |<text:line-break\/>)+$/g, '');

function spaces(line: string): string {
  return escapeXml(line.replace(/\t/g, '    ')).replace(/^ | {2,}/g, run => (run.length > 1 ? ` <text:s text:c="${run.length - 1}"/>` : '<text:s/>'));
}

function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
