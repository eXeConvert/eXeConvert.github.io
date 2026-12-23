import { strToU8, zipSync } from 'fflate';
import TurndownService from 'turndown';
// @ts-expect-error turndown-plugin-gfm does not ship TypeScript declarations.
import { gfm } from 'turndown-plugin-gfm';
import { convertElpxToHtml, type ConvertProgress } from './converter.js';
import type { InventedTitles } from './docx-import.js';

/** Left out, written inside the .md itself, or in a .zip with the .md and its images. */
export type MarkdownImages = 'none' | 'embedded' | 'zip';

export interface MarkdownExportOptions {
  images: MarkdownImages;
  selectedPageIds?: string[];
  invented?: InventedTitles;
}

export interface MarkdownExportResult {
  blob: Blob;
  filename: string;
  pageCount: number;
  markdown: string;
  /** The images of a .zip, as data: URLs by their path in it. */
  images: ReadonlyMap<string, string>;
}

export async function convertElpxToMarkdown(
  file: File,
  options: MarkdownExportOptions,
  onProgress?: (progress: ConvertProgress) => void,
): Promise<MarkdownExportResult> {
  const htmlResult = await convertElpxToHtml(
    file,
    {
      selectedPageIds: options.selectedPageIds,
      // Markdown should be generated from the stable exported source, not from rendered browser output.
      useRenderedPages: false,
      invented: options.invented,
    },
    onProgress,
  );

  onProgress?.({ phase: 'render', message: 'Convirtiendo HTML a Markdown...', messageKey: 'progress.htmlToMarkdown' });
  const images = new Map<string, string>();
  const markdown = normalizeGeneratedMarkdown(convertHtmlDocumentToMarkdown(htmlResult.html, options.images, images));
  const filename = toMarkdownFilename(file.name);
  const zipped = options.images === 'zip';

  return {
    blob: zipped ? zipWithImages(markdown, filename, images) : new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
    filename: zipped ? filename.replace(/\.md$/, '.zip') : filename,
    pageCount: htmlResult.pageCount,
    markdown,
    images,
  };
}

function zipWithImages(markdown: string, filename: string, images: ReadonlyMap<string, string>): Blob {
  const entries: Record<string, Uint8Array> = { [filename]: strToU8(markdown) };
  for (const [path, dataUrl] of images) {
    entries[path] = dataUrlBytes(dataUrl);
  }
  return new Blob([zipSync(entries) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}

function dataUrlBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  const content = dataUrl.slice(comma + 1);
  if (!/;base64$/i.test(dataUrl.slice(0, comma))) {
    return strToU8(decodeURIComponent(content));
  }
  return Uint8Array.from(atob(content.replace(/\s+/g, '')), char => char.charCodeAt(0));
}

/** The path in the .zip for an image of the project, the same one each time it appears. */
function imagePath(dataUrl: string, images: Map<string, string>): string {
  for (const [path, known] of images) {
    if (known === dataUrl) return path;
  }
  const subtype = /^data:image\/([a-z0-9]+)/i.exec(dataUrl)?.[1].toLowerCase() ?? 'png';
  const extension = subtype === 'jpeg' ? 'jpg' : subtype === 'x' ? 'ico' : subtype;
  const path = `img/imagen-${images.size + 1}.${extension}`;
  images.set(path, dataUrl);
  return path;
}

function normalizeGeneratedMarkdown(markdown: string): string {
  return markdown
    .replace(/\n{2,}\d+\n{2,}(?=#{3,6}\s)/g, '\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
}

function convertHtmlDocumentToMarkdown(html: string, mode: MarkdownImages, images: Map<string, string>): string {
  const document = new DOMParser().parseFromString(html, 'text/html');
  const root = document.body;
  const title = Array.from(root.children).find(child => child.tagName === 'H1')?.textContent?.trim() || '';
  const subtitle = root.querySelector('.project-subtitle')?.textContent?.trim() || '';
  const sections = Array.from(root.querySelectorAll('section.page'));

  const turndown = createTurndownService(mode, images);

  const parts: string[] = [];
  if (title) {
    parts.push(`**${title}**`);
  }
  if (subtitle) {
    parts.push(`_${subtitle}_`);
  }

  if (sections.length === 0) {
    const markdown = turndownFragment(root, turndown, mode, images).trim();
    if (markdown) {
      parts.push(markdown);
    }
  } else {
    for (const section of sections) {
      const sectionMarkdown = turndownFragment(section as HTMLElement, turndown, mode, images).trim();
      if (sectionMarkdown) {
        parts.push(sectionMarkdown);
      }
    }
  }

  return parts.filter(Boolean).join('\n\n').trimEnd() + '\n';
}

function createTurndownService(mode: MarkdownImages, images: Map<string, string>): TurndownService {
  const turndown = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '_',
    strongDelimiter: '**',
  });
  turndown.use(gfm);

  turndown.addRule('imageHandling', {
    filter: 'img',
    replacement: (_content: string, node: Node) => {
      const element = node as HTMLImageElement;
      const alt = element.getAttribute('alt') || 'Imagen';
      const src = element.getAttribute('src') || '';
      if (mode === 'none') {
        return alt ? `_${alt}_` : '';
      }
      if (mode === 'zip' && /^data:image\//i.test(src)) {
        return `![${alt}](${imagePath(src, images)})`;
      }
      return src ? `![${alt}](${src})` : alt;
    },
  });

  turndown.addRule('sectionRule', {
    filter: 'section',
    replacement: (content: string) => `\n\n${content.trim()}\n\n`,
  });

  return turndown;
}

function turndownFragment(root: HTMLElement, turndown: TurndownService, mode: MarkdownImages, images: Map<string, string>): string {
  const clone = root.cloneNode(true) as HTMLElement;
  const tableTokens = replaceTablesWithMarkdownTokens(clone, mode, images);
  let markdown = turndown.turndown(clone.innerHTML);
  for (const [token, tableMarkdown] of tableTokens) {
    markdown = markdown.replace(token, () => `\n\n${tableMarkdown}\n\n`);
  }
  return markdown;
}

function toMarkdownFilename(inputName: string): string {
  const stem = inputName.replace(/\.[^.]+$/, '') || 'documento';
  return `${stem}.md`;
}

function replaceTablesWithMarkdownTokens(root: HTMLElement, mode: MarkdownImages, images: Map<string, string>): Map<string, string> {
  const cellTurndown = createTurndownService(mode, images);
  const tokens = new Map<string, string>();
  const tables = Array.from(root.querySelectorAll('table')).reverse();

  tables.forEach((table, index) => {
    const markdown = tableElementToMarkdown(table, cellTurndown);
    const token = `EXEMDTABLE${index}X${Math.random().toString(36).slice(2, 10)}X`;
    tokens.set(token, markdown);
    table.replaceWith(root.ownerDocument.createTextNode(token));
  });

  return tokens;
}

function tableElementToMarkdown(table: HTMLTableElement, cellTurndown: TurndownService): string {
  const rows = extractTableRows(table, cellTurndown);
  if (rows.length === 0) {
    return '';
  }

  const columnCount = Math.max(...rows.map(row => row.length));
  if (columnCount === 0) {
    return '';
  }

  const normalizedRows = rows.map(row => {
    const padded = row.slice();
    while (padded.length < columnCount) {
      padded.push('');
    }
    return padded;
  });

  const header = normalizedRows[0];
  const body = normalizedRows.slice(1);
  const separator = header.map(() => '---');

  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${separator.join(' | ')} |`,
    ...body.map(row => `| ${row.join(' | ')} |`),
  ];

  return lines.join('\n');
}

function extractTableRows(table: HTMLTableElement, cellTurndown: TurndownService): string[][] {
  // By their names: the classes of the elements are not the same in every DOM this runs on.
  const named = (parent: Element, names: RegExp) => Array.from(parent.children).filter(child => names.test(child.tagName));
  const tableRows = [table, ...named(table, /^(?:thead|tbody|tfoot)$/i)].flatMap(group => named(group, /^tr$/i));

  const grid: string[][] = [];
  for (const rowElement of tableRows) {
    const rowIndex = grid.length;
    const row = grid[rowIndex] || [];
    let columnIndex = 0;
    while (row[columnIndex] !== undefined) {
      columnIndex += 1;
    }

    for (const cell of named(rowElement, /^t[dh]$/i)) {
      const tableCell = cell as HTMLTableCellElement;

      while (row[columnIndex] !== undefined) {
        columnIndex += 1;
      }

      const colspan = Math.max(1, Number.parseInt(tableCell.getAttribute('colspan') || '1', 10) || 1);
      const rowspan = Math.max(1, Number.parseInt(tableCell.getAttribute('rowspan') || '1', 10) || 1);
      const content = normalizeTableCell(cellToMarkdown(tableCell, cellTurndown));

      for (let rowOffset = 0; rowOffset < rowspan; rowOffset += 1) {
        const targetRow = grid[rowIndex + rowOffset] || [];
        grid[rowIndex + rowOffset] = targetRow;
        for (let colOffset = 0; colOffset < colspan; colOffset += 1) {
          targetRow[columnIndex + colOffset] = rowOffset === 0 && colOffset === 0 ? content : '';
        }
      }

      columnIndex += colspan;
    }
  }

  return grid.filter(row => row.some(cell => cell !== undefined && cell !== ''));
}

function cellToMarkdown(cell: HTMLTableCellElement, cellTurndown: TurndownService): string {
  const clone = cell.cloneNode(true) as HTMLElement;
  for (const nestedTable of Array.from(clone.querySelectorAll('table'))) {
    nestedTable.replaceWith(clone.ownerDocument.createTextNode(normalizeTableCell(nestedTable.textContent || '')));
  }
  return cellTurndown.turndown(clone.innerHTML);
}

function normalizeTableCell(value: string): string {
  return value
    .replace(/\r/g, '')
    .replace(/\n{2,}/g, '<br><br>')
    .replace(/\n/g, '<br>')
    .replace(/\s+/g, ' ')
    .replace(/<br>(?:\s*<br>)+/g, '<br><br>')
    .replace(/\|/g, '\\|')
    .trim();
}
