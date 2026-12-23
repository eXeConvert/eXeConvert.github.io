import { strFromU8, unzipSync } from 'fflate';
import { findMarkdown, IMAGE_EXTENSIONS, unzipDocumentEntries } from './import-files';

/** What a file lacks to be converted whole, found out before converting it (ADR 0014). */
export interface FileNeeds {
  /** Images the document names but does not carry. */
  images: string[];
  /** Other documents it is made of (\input, child documents). */
  documents: string[];
  /** Of a .zip with several Markdown documents, the one converted and the ones left out. */
  onlyDocument: { main: string; others: string[] } | null;
  /** Images in a format a browser cannot show. */
  unsupportedImages: string[];
  /** Drawings of the word processor that are not images and would be lost. */
  charts: number;
  /** A long text without heading styles, which would end up in a single page. */
  noHeadings: boolean;
  encrypted: boolean;
}

export type InspectedKind = 'docx' | 'odt' | 'markdown' | 'html' | 'latex' | 'lyx';

const LONG_TEXT = 1500;

const nothing = (): FileNeeds => ({
  images: [], documents: [], onlyDocument: null, unsupportedImages: [], charts: 0, noHeadings: false, encrypted: false,
});

/** `zipped`: the document came in a .zip, so its images may well be there. */
export async function inspectFileNeeds(data: Uint8Array, kind: InspectedKind, zipped = false): Promise<FileNeeds> {
  switch (kind) {
    case 'latex':
    case 'lyx':
      return zipped ? inspectLatexZip(data) : inspectLatex(await latexOf(data, kind));
    case 'html':
      return zipped ? nothing() : sortImages(htmlImages(decode(data)));
    case 'markdown':
      return zipped ? inspectMarkdownZip(data) : sortImages(markdownImages(decode(data)));
    case 'docx':
      return inspectDocx(data);
    case 'odt':
      return inspectOdt(data);
  }
}

async function latexOf(data: Uint8Array, kind: 'latex' | 'lyx'): Promise<string> {
  if (kind === 'latex') {
    return decode(data);
  }
  // Going through the LaTeX leaves out the notes and branches that are not imported.
  const { decodeLyx, lyxToLatex } = await import('./lyx-import');
  return lyxToLatex(decodeLyx(data));
}

function inspectLatex(source: string): FileNeeds {
  const text = source.replace(/(^|[^\\])%.*$/gm, '$1');
  const isPath = (path: string) => path !== '' && !/[#\\{}]/.test(path);
  const images = matches(text, /\\includegraphics\*?\s*(?:\[[^\]]*\]\s*)*\{([^{}]*)\}/g).filter(isPath);
  const documents = matches(text, /\\(?:input|include|subfile)\s*\{([^{}]*)\}/g).filter(isPath);
  return { ...sortImages(images), documents };
}

/** In a .zip only the formats are looked at: whether an image is there is known after converting. */
async function inspectLatexZip(data: Uint8Array): Promise<FileNeeds> {
  const entries = unzipSync(data, { filter: entry => /\.(?:tex|lyx)$/i.test(entry.name) && !entry.name.startsWith('__MACOSX/') });
  const unsupported = new Set<string>();
  for (const [name, content] of Object.entries(entries)) {
    try {
      const source = await latexOf(content, /\.lyx$/i.test(name) ? 'lyx' : 'latex');
      inspectLatex(source).unsupportedImages.forEach(image => unsupported.add(image));
    } catch {
      // The conversion will say what is wrong with it.
    }
  }
  return { ...nothing(), unsupportedImages: [...unsupported] };
}

function inspectMarkdownZip(data: Uint8Array): FileNeeds {
  const entries = unzipDocumentEntries(data);
  const found = findMarkdown(Object.keys(entries));
  if (!found) {
    return nothing();
  }
  const { unsupportedImages } = sortImages(markdownImages(decode(entries[found.main])));
  return { ...nothing(), unsupportedImages, onlyDocument: found.others.length > 0 ? found : null };
}

function htmlImages(source: string): string[] {
  const text = source.replace(/<!--[\s\S]*?-->|<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, '');
  return matches(text, /<img\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi);
}

function markdownImages(source: string): string[] {
  const text = source.replace(/^(`{3,}|~{3,})[\s\S]*?^\1.*$/gm, '').replace(/`[^`\n]*`/g, '');
  const inline = matches(text, /!\[[^\]]*\]\(\s*(?:<([^>\n]+)>|([^\s)]+))/g);
  const labels = new Set([...text.matchAll(/!\[([^\]]*)\](?:\[([^\]]*)\])?(?!\()/g)].map(match => (match[2] || match[1]).toLowerCase()));
  const byReference = [...text.matchAll(/^ {0,3}\[([^\]]+)\]:\s*<?([^\s>]+)/gm)]
    .filter(match => labels.has(match[1].toLowerCase()))
    .map(match => match[2]);
  return [...inline, ...byReference];
}

/** Leaves out the images on the Internet or inside the file, and sets apart the ones that would not be shown. */
function sortImages(paths: string[]): FileNeeds {
  const local = [...new Set(paths.map(path => path.trim()))].filter(path => path && !/^(?:[a-z][a-z0-9+.-]+:|\/\/|#)/i.test(path));
  const supported = (path: string) => {
    const extension = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(path)?.[1].toLowerCase();
    return !extension || IMAGE_EXTENSIONS.includes(extension);
  };
  return { ...nothing(), images: local.filter(supported), unsupportedImages: local.filter(path => !supported(path)) };
}

function inspectDocx(data: Uint8Array): FileNeeds {
  // Word keeps a document with a password in a container of its own, not in a .zip.
  if (data[0] === 0xd0 && data[1] === 0xcf) {
    return { ...nothing(), encrypted: true };
  }
  const names: string[] = [];
  const parts = unzipSync(data, {
    filter: entry => {
      names.push(entry.name);
      return /^word\/(?:document|styles)\.xml$/.test(entry.name);
    },
  });
  const document = parts['word/document.xml'] ? strFromU8(parts['word/document.xml']) : '';
  const styles = parts['word/styles.xml'] ? strFromU8(parts['word/styles.xml']) : '';
  const headingIds = new Set(['Heading1', 'Heading2', 'Heading3', 'Heading4']);
  for (const [style] of styles.matchAll(/<w:style\b[\s\S]*?<\/w:style>/g)) {
    const id = /w:styleId="([^"]*)"/.exec(style)?.[1];
    if (id && /<w:name w:val="heading [1-4]"/i.test(style)) {
      headingIds.add(id);
    }
  }
  const used = matches(document, /<w:pStyle w:val="([^"]*)"/g);
  const textLength = matches(document, /<w:t(?:\s[^>]*)?>([^<]*)/g).join('').length;
  return {
    ...nothing(),
    unsupportedImages: names.filter(name => /^word\/media\/.*\.(?:emf|wmf)$/i.test(name)).map(baseName),
    charts: (document.match(/<(?:c:chart|cx:chart|dgm:relIds)\b/g) ?? []).length,
    noHeadings: textLength > LONG_TEXT && !used.some(id => headingIds.has(id)),
  };
}

async function inspectOdt(data: Uint8Array): Promise<FileNeeds> {
  const { imageMime } = await import('./odt-import');
  const entries = unzipSync(data, {
    filter: entry => /^(?:content\.xml|Pictures\/.*|Object [^/]+\/content\.xml|ObjectReplacements\/.*)$/.test(entry.name),
  });
  const content = entries['content.xml'] ? strFromU8(entries['content.xml']) : '';
  const needs = nothing();
  if (!content.includes('<office:document-content')) {
    // Protected with a password or damaged: the conversion says which.
    return needs;
  }
  // A frame may offer the same picture in several formats: one that can be shown is enough.
  for (const [frame] of content.matchAll(/<draw:frame\b(?:(?!<draw:frame\b)[\s\S])*?<\/draw:frame>/g)) {
    const pictures = matches(frame, /<draw:image\b[^>]*?xlink:href="([^"]*)"/g).map(path => path.replace(/^\.\//, ''));
    const shown = pictures.some(path => !entries[path] || imageMime(entries[path]) !== null);
    const object = /<draw:object\b[^>]*?xlink:href="(?:\.\/)?([^"]*)"/.exec(frame)?.[1];
    if (shown) {
      continue;
    }
    if (object) {
      const part = entries[`${object}/content.xml`];
      needs.charts += part && /<office:chart\b/.test(strFromU8(part)) ? 1 : 0;
    } else if (pictures.length > 0) {
      needs.unsupportedImages.push(baseName(pictures[0]));
    }
  }
  const textLength = content.replace(/<[^>]*>/g, '').length;
  return { ...needs, noHeadings: textLength > LONG_TEXT && !/<text:h\b/.test(content) };
}

function matches(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(pattern)].map(match => (match.slice(1).find(group => group !== undefined) ?? '').trim());
}

function decode(data: Uint8Array): string {
  return new TextDecoder().decode(data);
}

function baseName(path: string): string {
  return path.split('/').pop() ?? path;
}
