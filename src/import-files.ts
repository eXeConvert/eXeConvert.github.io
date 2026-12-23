import { strFromU8, unzipSync, zipSync } from 'fflate';

/** Reads a file a document refers to by a relative path, or null when it is not available. */
export type AssetResolver = (path: string) => Promise<Uint8Array | null>;

export type ZipContentKind = 'elpx' | 'elp' | 'latex' | 'lyx' | 'html' | 'markdown';

const IMAGE_MIME_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  avif: 'image/avif',
  ico: 'image/x-icon',
};

/** Extensions of the images a browser can show, the only ones an imported document may embed. */
export const IMAGE_EXTENSIONS = Object.keys(IMAGE_MIME_TYPES);

export function isZip(data: Uint8Array): boolean {
  return data.length > 4 && data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04;
}

export function unzipDocumentEntries(data: Uint8Array): Record<string, Uint8Array> {
  return unzipSync(data, { filter: entry => !isIgnoredZipEntry(entry.name) });
}

/**
 * The project of a package eXeLearning also opens: everything inside one folder,
 * as in GitHub's «Download ZIP», or a single .elpx or .elp inside a .zip. Null
 * when the file is not one of those, and is to be read as it is.
 */
export function unwrapProject(data: Uint8Array): { data: Uint8Array; kind: 'elpx' | 'elp' } | null {
  const names = zipEntryNames(data);
  if (!names || names.includes('content.xml') || names.includes('contentv3.xml')) {
    return null;
  }
  const folder = names[0]?.split('/')[0];
  const inFolder = names.every(name => name.startsWith(`${folder}/`));
  for (const [file, kind] of [['content.xml', 'elpx'], ['contentv3.xml', 'elp']] as const) {
    // The folder of an unzipped .odt has a content.xml too.
    if (inFolder && names.includes(`${folder}/${file}`) && (kind === 'elp' || isProjectXml(data, `${folder}/${file}`))) {
      const flat: Record<string, Uint8Array> = {};
      for (const [name, content] of Object.entries(unzipDocumentEntries(data))) {
        if (!name.endsWith('/')) {
          flat[name.slice(folder.length + 1)] = content;
        }
      }
      return { data: zipSync(flat, { level: 0 }), kind };
    }
  }
  // With several there is no telling which one is meant.
  const projects = names.filter(name => /\.elpx?$/i.test(name));
  if (projects.length !== 1) {
    return null;
  }
  const inner = unzipSync(data, { filter: entry => entry.name === projects[0] })[projects[0]];
  const innerNames = zipEntryNames(inner);
  if (innerNames?.includes('content.xml')) return { data: inner, kind: 'elpx' };
  if (innerNames?.includes('contentv3.xml')) return { data: inner, kind: 'elp' };
  return null;
}

function isProjectXml(data: Uint8Array, path: string): boolean {
  const content = unzipSync(data, { filter: entry => entry.name === path })[path];
  return /<ode[\s>]/.test(strFromU8(content.subarray(0, 4096), true));
}

/** Tells an eXeLearning project from a zipped LaTeX or LyX project, web page or Markdown document, all of which may arrive as a .zip. */
export function detectZipContentKind(data: Uint8Array): ZipContentKind | null {
  const names = zipEntryNames(data);
  if (!names) {
    return null;
  }
  if (names.includes('content.xml')) return 'elpx';
  if (names.includes('contentv3.xml')) return 'elp';
  if (names.some(name => /\.tex$/i.test(name))) return 'latex';
  if (names.some(name => /\.lyx$/i.test(name))) return 'lyx';
  if (names.some(name => /\.html?$/i.test(name))) return 'html';
  // Last: the other kinds of project often come with a README.md.
  return names.some(name => MARKDOWN_FILE.test(name)) ? 'markdown' : null;
}

/** The files of a .zip, or null when it is not one. */
function zipEntryNames(data: Uint8Array): string[] | null {
  const names: string[] = [];
  try {
    // Only the names are needed: refusing every entry lists them without inflating any.
    unzipSync(data, {
      filter: file => {
        if (!file.name.endsWith('/') && !isIgnoredZipEntry(file.name)) {
          names.push(file.name);
        }
        return false;
      },
    });
  } catch {
    return null;
  }
  return names;
}

const MARKDOWN_FILE = /\.(?:md|markdown|mdown)$/i;

/** The Markdown document of a .zip and the ones left out, since only one is converted. */
export function findMarkdown(names: string[]): { main: string; others: string[] } | null {
  const documents = names.filter(name => MARKDOWN_FILE.test(name));
  const content = documents.filter(name => !/(^|\/)readme\.[^/]*$/i.test(name));
  const main = findMainEntry(content.length > 0 ? content : documents, MARKDOWN_FILE, /(^|\/)(?:index|main)\.[^/]*$/i);
  return main ? { main, others: content.filter(name => name !== main) } : null;
}

/** The shallowest entry matching the pattern, preferring the given base names (index.html, main.tex). */
export function findMainEntry(names: string[], pattern: RegExp, preferred: RegExp): string | null {
  const candidates = names.filter(name => pattern.test(name));
  if (candidates.length === 0) {
    return null;
  }
  const depth = (name: string) => name.split('/').length;
  return candidates.sort((left, right) => {
    const byDepth = depth(left) - depth(right);
    if (byDepth !== 0) return byDepth;
    const leftPreferred = preferred.test(left) ? 0 : 1;
    const rightPreferred = preferred.test(right) ? 0 : 1;
    return leftPreferred - rightPreferred || left.localeCompare(right);
  })[0];
}

export function zipEntryResolver(entries: Record<string, Uint8Array>, mainPath: string): AssetResolver {
  return async path => {
    const wanted = joinPath(dirnameOf(mainPath), path);
    if (entries[wanted]) return entries[wanted];
    // Windows zips accented names in its old code page, and macOS splits their
    // accents, so such a name is matched by the rest of its letters.
    const alike = Object.keys(entries).filter(name => plainName(name) === plainName(wanted));
    return alike.length === 1 ? entries[alike[0]] : null;
  };
}

/** Finds a file anywhere in a .zip by its name alone, when only one entry bears it. */
export function zipNameResolver(entries: Record<string, Uint8Array>): AssetResolver {
  const nameOf = (path: string) => plainName(path.split('/').pop() ?? '').toLowerCase();
  return async path => {
    const found = Object.keys(entries).filter(entry => nameOf(entry) === nameOf(path));
    return found.length === 1 ? entries[found[0]] : null;
  };
}

/** Reads an image through the resolver as a data: URL. Anything that is not an image is refused. */
export async function readImageDataUrl(path: string, resolveAsset: AssetResolver): Promise<string | null> {
  if (/^[a-z][a-z0-9+.-]*:/i.test(path)) {
    return null;
  }
  let cleanPath = path.split('#')[0].split('?')[0];
  try {
    cleanPath = decodeURIComponent(cleanPath);
  } catch {
    // Keep the path as written.
  }
  // Only images are read: a document must not be able to pull any other local
  // file into the project just by naming it as an image.
  const mime = IMAGE_MIME_TYPES[cleanPath.split('.').pop()?.toLowerCase() || ''];
  if (!mime) {
    return null;
  }
  const data = await resolveAsset(cleanPath);
  return data ? `data:${mime};base64,${toBase64(data)}` : null;
}

export function dirnameOf(path: string): string {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '';
}

/** Joins two paths. The steps above the starting folder are dropped, or kept when it is not the top one. */
export function joinPath(base: string, relative: string, keepParents = false): string {
  const parts: string[] = [];
  const combined = relative.startsWith('/') ? relative.slice(1) : `${base}${relative}`;
  for (const part of combined.replaceAll('\\', '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (keepParents && (parts.length === 0 || parts[parts.length - 1] === '..')) {
        parts.push(part);
      } else {
        parts.pop();
      }
      continue;
    }
    parts.push(part);
  }
  return parts.join('/');
}

function plainName(name: string): string {
  return name.normalize('NFC').replace(/[^\x20-\x7e]/g, '?');
}

function isIgnoredZipEntry(name: string): boolean {
  return name.startsWith('__MACOSX/') || /(^|\/)\.[^/]*$/.test(name);
}

function toBase64(data: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < data.length; index += 0x8000) {
    binary += String.fromCharCode(...data.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}
