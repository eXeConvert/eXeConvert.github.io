import { gunzipSync } from 'fflate';

/**
 * Turns a LyX document into the LaTeX that latex-import.ts reads (ADR 0010).
 * Only what survives that import is written: structure, text, formulas, images,
 * tables, theorems and boxes. Page layout is left out.
 */

type Language = 'es' | 'ca' | 'en';

interface Paragraph {
  layout: string;
  items: Item[];
  /** Paragraphs one level deeper: what hangs from a list item or a theorem. */
  deeper: Paragraph[];
}

type Item =
  | { kind: 'text'; value: string; format: string }
  | { kind: 'latex'; value: string; format: string }
  | { kind: 'inset'; inset: Inset; format: string };

interface Inset {
  name: string;
  /** The lines that describe it: the source of a formula, the file of an image, the tags of a table. */
  params: string[];
  paragraphs: Paragraph[];
  /** The paragraphs of each cell, when it is a table. */
  cells: Paragraph[][];
}

interface LyxContext {
  branches: Map<string, boolean>;
  quotesStyle: string;
  hasAuthor?: boolean;
}

const SECTION_LAYOUTS: Record<string, string> = {
  part: 'part', chapter: 'chapter', section: 'section', subsection: 'subsection', subsubsection: 'subsubsection',
  paragraph: 'paragraph', subparagraph: 'subparagraph', addpart: 'part*', addchap: 'chapter*', addsec: 'section*',
  minisec: 'paragraph*',
};

const LIST_LAYOUTS: Record<string, string> = {
  Itemize: 'itemize', Enumerate: 'enumerate', Description: 'description', Labeling: 'description', List: 'description',
  'Enumerate-Resume': 'enumerate', ItemizeType1: 'itemize', EnumerateType1: 'enumerate',
};

const BLOCK_LAYOUTS: Record<string, string> = {
  Quote: 'quote', Quotation: 'quotation', Verse: 'verse', Abstract: 'abstract', Proof: 'proof',
};

const CODE_LAYOUTS = new Set(['LyX-Code', 'Verbatim', 'Verbatim*']);

// Only the title is imported from the title page.
const TITLE_LAYOUTS = new Set([
  'Title', 'Subtitle', 'Author', 'Date', 'Institute', 'Titlehead', 'Publishers', 'Dedication', 'Uppertitleback',
  'Lowertitleback', 'Extratitle', 'TitleGraphic', 'Logo',
]);

// The details of the authors, by the names the article classes of LyX give them.
// They go with the author; in a letter or a CV, which have none, they are the content.
const AUTHOR_LAYOUTS = new Set([
  'address', 'current address', 'right address', 'author address', 'author email', 'author url', 'email', 'mail', 'homepage', 'orcid',
  'affiliation', 'affiliation (alternate)', 'affiliation (none)', 'altaffiliation', 'altaffilation', 'alternative affiliation',
  'alt affiliation', 'also affiliation', 'additional affiliation', 'affil', 'collaboration', 'nocollaboration', 'thanks',
  'offprint', 'phone', 'author footnote', 'corresponding author', 'authornote', 'shortauthors', 'firstauthor',
  'running author', 'author running', 'toc author',
]);

// Environment and printed name of the theorem layouts, as LyX names them.
const THEOREM_LAYOUTS: Record<string, [env: string, es: string, ca: string, en: string]> = {
  Theorem: ['thm', 'Teorema', 'Teorema', 'Theorem'],
  Corollary: ['cor', 'Corolario', 'Corol·lari', 'Corollary'],
  Lemma: ['lem', 'Lema', 'Lema', 'Lemma'],
  Proposition: ['prop', 'Proposición', 'Proposició', 'Proposition'],
  Conjecture: ['conjecture', 'Conjetura', 'Conjectura', 'Conjecture'],
  Criterion: ['criterion', 'Criterio', 'Criteri', 'Criterion'],
  Fact: ['fact', 'Hecho', 'Fet', 'Fact'],
  Axiom: ['ax', 'Axioma', 'Axioma', 'Axiom'],
  Definition: ['defn', 'Definición', 'Definició', 'Definition'],
  Example: ['example', 'Ejemplo', 'Exemple', 'Example'],
  Condition: ['condition', 'Condición', 'Condició', 'Condition'],
  Problem: ['problem', 'Problema', 'Problema', 'Problem'],
  Exercise: ['xca', 'Ejercicio', 'Exercici', 'Exercise'],
  Solution: ['sol', 'Solución', 'Solució', 'Solution'],
  Remark: ['rem', 'Observación', 'Comentari', 'Remark'],
  Note: ['note', 'Nota', 'Nota', 'Note'],
  Notation: ['notation', 'Notación', 'Notació', 'Notation'],
  Claim: ['claim', 'Afirmación', 'Afirmació', 'Claim'],
  Summary: ['summary', 'Resumen', 'Resum', 'Summary'],
  Acknowledgement: ['acknowledgement', 'Agradecimientos', 'Agraïment', 'Acknowledgement'],
  Case: ['caso', 'Caso', 'Cas', 'Case'],
  Conclusion: ['conclusion', 'Conclusión', 'Conclusió', 'Conclusion'],
  Assumption: ['assumption', 'Suposición', 'Assumpció', 'Assumption'],
  Property: ['property', 'Propiedad', 'Propietat', 'Property'],
  Question: ['question', 'Pregunta', 'Qüestió', 'Question'],
  Algorithm: ['lyxalgorithm', 'Algoritmo', 'Algorisme', 'Algorithm'],
};

const LANGUAGE_INDEX: Record<Language, 1 | 2 | 3> = { es: 1, ca: 2, en: 3 };

// Which argument of a beamer slide holds its title.
const FRAME_TITLE_ARGUMENTS: Record<string, string> = { Frame: '4', FragileFrame: '4', PlainFrame: '4' };
const BEAMER_BLOCKS: Record<string, string> = { Block: 'block', ExampleBlock: 'exampleblock', AlertBlock: 'alertblock' };

// left and right marks, primary and secondary, of every quotation style.
const QUOTES: Record<string, [string, string, string, string]> = {
  e: ['“', '”', '‘', '’'], s: ['”', '”', '’', '’'], g: ['„', '“', '‚', '‘'], p: ['„', '”', '‚', '’'],
  c: ['«', '»', '‹', '›'], a: ['»', '«', '›', '‹'], q: ['"', '"', '\'', '\''], b: ['‘', '’', '“', '”'],
  w: ['»', '»', '’', '’'], f: ['«', '»', '“', '”'], i: ['«', '»', '«', '»'], r: ['«', '»', '„', '“'],
  j: ['「', '」', '『', '』'], k: ['《', '》', '〈', '〉'], h: ['„', '”', '»', '«'], d: ['„', '“', '‚', '‘'],
};
const QUOTE_STYLES: Record<string, string> = {
  english: 'e', swedish: 's', german: 'g', polish: 'p', swiss: 'c', danish: 'a', plain: 'q', british: 'b',
  swedishg: 'w', french: 'f', frenchin: 'i', russian: 'r', cjk: 'j', cjkangle: 'k', hungarian: 'h',
};

const SPECIAL_CHARACTERS: Record<string, string> = {
  ldots: '\\ldots{}', '\\ldots{}': '\\ldots{}', '\\dots{}': '\\ldots{}', endofsentence: '.', '\\@.': '.',
  breakableslash: '/', '\\slash{}': '/', nobreakdash: '-{}', '\\nobreakdash-': '-{}', menuseparator: '▷',
  '\\menuseparator': '▷', '\\lyxarrow{}': '▷', LyX: 'LyX', TeX: 'TeX', LaTeX: 'LaTeX', LaTeX2e: 'LaTeX2ε',
};

const FONT_PROPERTIES: Record<string, Record<string, string>> = {
  '\\series': { bold: 'textbf' },
  '\\shape': { italic: 'textit', slanted: 'textit' },
  '\\family': { typewriter: 'texttt' },
  '\\emph': { on: 'emph' },
  '\\bar': { under: 'underline' },
  '\\uuline': { on: 'underline' },
  '\\uwave': { on: 'underline' },
  '\\strikeout': { on: 'sout' },
  '\\xout': { on: 'sout' },
};

const FLEX_COMMANDS: Record<string, string> = {
  Emph: 'emph', Emphasize: 'emph', Strong: 'textbf', Bold: 'textbf', Code: 'texttt', Alert: 'alert', Structure: 'structure',
};

const LATEX_ESCAPES: Record<string, string> = {
  '%': '\\%', '&': '\\&', '#': '\\#', _: '\\_', '{': '\\{', '}': '\\}', $: '\\$',
  '~': '\\textasciitilde{}', '^': '\\textasciicircum{}', '\\': '\\textbackslash{}',
  '<': '\\textless{}', '>': '\\textgreater{}',
};

/** Reads the bytes of a .lyx file. LyX can save them compressed with gzip. */
export function decodeLyx(data: Uint8Array): string {
  const plain = data[0] === 0x1f && data[1] === 0x8b ? gunzipSync(data) : data;
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(plain);
  } catch {
    // LyX 1.4 wrote the encoding of the language of the document.
    text = new TextDecoder('windows-1252').decode(plain);
  }
  return text.replace(/\r\n?/g, '\n');
}

/** The LaTeX of a LyX document, or only its contents when another document includes it. */
export function lyxToLatex(source: string, fragment = false): string {
  const lines = source.split('\n');
  const bodyStart = lines.indexOf('\\begin_body');
  if (bodyStart < 0) {
    throw new Error('El documento es de una versión de LyX demasiado antigua. Ábrelo con LyX, guárdalo y vuelve a intentarlo.');
  }
  const header = readHeader(lines.slice(0, bodyStart));
  const reader = new LyxReader(lines, bodyStart + 1);
  const paragraphs = reader.paragraphs();
  const writer = new LatexWriter({ branches: header.branches, quotesStyle: header.quotesStyle, hasAuthor: lines.includes('\\begin_layout Author') });
  const body = writer.paragraphs(paragraphs);

  const theorems = theoremDefinitions(writer.usedTheorems, languageOf(header.language), /-bytype\b/.test(header.modules));
  if (fragment) {
    return `${header.preamble}\n${theorems}\n${body}`;
  }
  return [
    `\\documentclass{${header.textClass}}`,
    `\\usepackage[${header.language}]{babel}`,
    header.preamble,
    theorems,
    writer.titlePage.join('\n'),
    '\\begin{document}',
    body,
    '\\end{document}',
  ].join('\n');
}

interface LyxHeader extends LyxContext {
  textClass: string;
  language: string;
  modules: string;
  preamble: string;
}

function readHeader(lines: string[]): LyxHeader {
  const value = (name: string) => lines.find(line => line.startsWith(`\\${name} `))?.slice(name.length + 2).trim() ?? '';
  const between = (start: string, end: string) => {
    const from = lines.indexOf(start);
    const to = from < 0 ? -1 : lines.indexOf(end, from);
    return to < 0 ? '' : lines.slice(from + 1, to).join('\n');
  };
  const branches = new Map<string, boolean>();
  let branch = '';
  for (const line of lines) {
    if (line.startsWith('\\branch ')) branch = line.slice(8).trim();
    else if (branch && line.startsWith('\\selected ')) branches.set(branch, line.slice(10).trim() === '1');
    else if (line === '\\end_branch') branch = '';
  }
  return {
    textClass: value('textclass') || 'article',
    language: value('language') || 'english',
    modules: between('\\begin_modules', '\\end_modules'),
    preamble: between('\\begin_preamble', '\\end_preamble'),
    quotesStyle: QUOTE_STYLES[value('quotes_style') || value('quotes_language')] ?? 'e',
    branches,
  };
}

function languageOf(language: string): Language {
  return language.startsWith('spanish') ? 'es' : language.startsWith('catalan') ? 'ca' : 'en';
}

function theoremDefinitions(used: Set<string>, language: Language, byType: boolean): string {
  const lines: string[] = [];
  // Unless the document counts each type apart, they all share the counter of the theorems.
  let shared = '';
  for (const layout of used) {
    const starred = layout.endsWith('*');
    const definition = THEOREM_LAYOUTS[layout.replace(/\*$/, '')];
    const name = definition[LANGUAGE_INDEX[language]];
    if (starred) {
      lines.push(`\\newtheorem*{${definition[0]}*}{${name}}`);
    } else {
      lines.push(`\\newtheorem{${definition[0]}}${shared && !byType ? `[${shared}]` : ''}{${name}}`);
      shared ||= definition[0];
    }
  }
  return lines.join('\n');
}

/** Reads the lines of the body into a tree of paragraphs and insets. */
class LyxReader {
  constructor(private readonly lines: string[], private position: number) {}

  /** Paragraphs up to the line that closes what holds them, which is left unread. */
  paragraphs(): Paragraph[] {
    const output: Paragraph[] = [];
    while (this.position < this.lines.length) {
      const line = this.lines[this.position];
      if (line.startsWith('\\begin_layout')) {
        this.position += 1;
        output.push(this.paragraph(line.slice('\\begin_layout'.length).trim() || 'Standard'));
      } else if (line === '\\begin_deeper') {
        this.position += 1;
        const deeper = this.paragraphs();
        if (this.lines[this.position] === '\\end_deeper') this.position += 1;
        const parent = output[output.length - 1];
        if (parent) parent.deeper.push(...deeper);
        else output.push(...deeper);
      } else if (/^\\end_(?:inset|deeper|body|document)$/.test(line) || line === '</cell>') {
        break;
      } else {
        this.position += 1;
      }
    }
    return output;
  }

  private paragraph(layout: string): Paragraph {
    const items: Item[] = [];
    const font = new Map<string, string>();
    let deleted = false;
    const add = (item: Item) => {
      if (deleted) return;
      const last = items[items.length - 1];
      if (item.kind === 'text' && last?.kind === 'text' && last.format === item.format) last.value += item.value;
      else items.push(item);
    };
    while (this.position < this.lines.length) {
      const line = this.lines[this.position];
      this.position += 1;
      if (line === '\\end_layout') break;
      if (!line) continue;
      const format = [...new Set(font.values())].join(' ');
      if (!line.startsWith('\\') || /^\\(?:backslash|SpecialChar)/.test(line)) {
        for (const item of textItems(line, format)) add(item);
        continue;
      }
      if (line.startsWith('\\begin_inset ')) {
        add({ kind: 'inset', inset: this.inset(line.slice('\\begin_inset '.length).trim()), format });
        continue;
      }
      const [command] = line.split(' ', 1);
      const argument = line.slice(command.length).trim();
      if (command in FONT_PROPERTIES) {
        const wrapper = FONT_PROPERTIES[command][argument];
        if (wrapper) font.set(command, wrapper);
        else font.delete(command);
      } else if (command === '\\change_deleted') {
        deleted = true;
      } else if (command === '\\change_inserted' || command === '\\change_unchanged') {
        deleted = false;
      }
    }
    return { layout, items, deeper: [] };
  }

  private inset(name: string): Inset {
    const inset: Inset = { name, params: [], paragraphs: [], cells: [] };
    const isFormula = /^(?:Formula|FormulaMacro)\b/.test(name);
    while (this.position < this.lines.length) {
      const line = this.lines[this.position];
      if (line === '\\end_inset') {
        this.position += 1;
        break;
      }
      if (isFormula) {
        inset.params.push(line);
        this.position += 1;
      } else if (line.startsWith('\\begin_layout')) {
        inset.paragraphs.push(...this.paragraphs());
      } else if (line.startsWith('\\begin_inset ')) {
        // The cells of a table: each one holds an inset with its paragraphs.
        this.position += 1;
        inset.cells.push(this.inset(line.slice('\\begin_inset '.length).trim()).paragraphs);
        inset.params.push('<content>');
      } else {
        if (line.trim()) inset.params.push(line.trim());
        this.position += 1;
      }
    }
    return inset;
  }
}

/** A line of text: LyX writes the backslash and its special characters as commands, also in the middle. */
function textItems(line: string, format: string): Item[] {
  const items: Item[] = [];
  let last = 0;
  for (const match of line.matchAll(/\\backslash|\\SpecialChar(?:NoPassThru)? (.*)$/g)) {
    if (match.index > last) items.push({ kind: 'text', value: line.slice(last, match.index), format });
    items.push(match[1] === undefined
      ? { kind: 'text', value: '\\', format }
      : { kind: 'latex', value: SPECIAL_CHARACTERS[match[1].trim()] ?? '', format });
    last = match.index + match[0].length;
  }
  if (last < line.length) items.push({ kind: 'text', value: line.slice(last), format });
  return items;
}

class LatexWriter {
  readonly titlePage: string[] = [];
  readonly usedTheorems = new Set<string>();
  /** 1 inside a float, more inside anything it holds: only the float itself numbers its caption. */
  private floatDepth = 0;

  constructor(private readonly context: LyxContext) {}

  paragraphs(paragraphs: Paragraph[]): string {
    const blocks: string[] = [];
    for (let index = 0; index < paragraphs.length;) {
      const { layout } = paragraphs[index];
      let end = index + 1;
      if (isGrouped(layout)) {
        // LyX writes an item or a paragraph of a theorem at a time; together they are one environment.
        while (end < paragraphs.length && paragraphs[end].layout === layout) end += 1;
        blocks.push(this.group(layout, paragraphs.slice(index, end)));
      } else {
        blocks.push(this.single(paragraphs[index]));
      }
      index = end;
    }
    return blocks.filter(block => block.trim()).join('\n\n');
  }

  private single(paragraph: Paragraph): string {
    const { layout } = paragraph;
    if (layout === 'Separator' || layout === 'EndFrame' || layout === 'Bibliography') {
      return this.paragraphs(paragraph.deeper);
    }
    const { text, args } = this.content(paragraph);
    if (layout in FRAME_TITLE_ARGUMENTS) {
      const title = args.get(FRAME_TITLE_ARGUMENTS[layout]) ?? '';
      return `\\begin{frame}{${title}}\n${join(text, this.paragraphs(paragraph.deeper))}\n\\end{frame}`;
    }
    const deeper = this.paragraphs(paragraph.deeper);
    if (TITLE_LAYOUTS.has(layout)) {
      if (layout === 'Title') this.titlePage.push(`\\title{${text}}`);
      return deeper;
    }
    if (this.context.hasAuthor && AUTHOR_LAYOUTS.has(layout.replaceAll('_', ' ').toLowerCase())) return deeper;
    if (layout === 'BeginFrame' || layout === 'FrameTitle') return join(`\\frametitle{${text}}`, deeper);
    if (layout === 'FrameSubtitle') return join(`\\framesubtitle{${text}}`, deeper);
    if (layout === 'AgainFrame' || layout === 'Column' || layout === 'Columns' || layout === 'ColumnsCenterAligned' || layout === 'ColumnsTopAligned') {
      // Their text is the width of the column, not something to read.
      return deeper;
    }
    if (layout in BEAMER_BLOCKS) {
      const block = BEAMER_BLOCKS[layout];
      const title = args.get('2') ?? args.get('1') ?? '';
      return `\\begin{${block}}{${title}}\n${join(text, deeper)}\n\\end{${block}}`;
    }
    const section = SECTION_LAYOUTS[layout.replace(/\*$/, '').toLowerCase()];
    if (section) {
      const star = layout.endsWith('*') && !section.endsWith('*') ? '*' : '';
      return join(`\\${section}${star}{${text}}`, deeper);
    }
    return join(text, deeper);
  }

  private group(layout: string, paragraphs: Paragraph[]): string {
    if (layout in LIST_LAYOUTS) {
      const items = paragraphs.map(paragraph => {
        const { text, args } = this.content(paragraph);
        const deeper = this.paragraphs(paragraph.deeper);
        const own = args.get('item:1') ?? args.get('1');
        if (LIST_LAYOUTS[layout] !== 'description') {
          return `\\item${own ? `[{${own}}]` : ''} ${protectBracket(join(text, deeper))}`;
        }
        const [label, rest] = own === undefined ? splitLabel(text) : [own, text];
        return `\\item[{${label}}] ${join(rest, deeper)}`;
      });
      return environment(LIST_LAYOUTS[layout], items.join('\n'));
    }
    if (CODE_LAYOUTS.has(layout)) {
      return environment('verbatim', paragraphs.map(plainText).join('\n'));
    }
    let title = '';
    const parts = paragraphs.map(paragraph => {
      const { text, args } = this.content(paragraph);
      title ||= args.get('1') ?? '';
      return join(text, this.paragraphs(paragraph.deeper));
    });
    const body = parts.filter(part => part.trim()).join('\n\n');
    if (layout in BLOCK_LAYOUTS) {
      return environment(BLOCK_LAYOUTS[layout], body);
    }
    this.usedTheorems.add(layout);
    const starred = layout.endsWith('*');
    const name = `${THEOREM_LAYOUTS[layout.replace(/\*$/, '')][0]}${starred ? '*' : ''}`;
    return environment(name, `${title ? `[${title}]` : ''}${title ? '\n' : ''}${title ? body : protectBracket(body)}`);
  }

  /** The text of a paragraph, apart from the arguments LyX keeps inside it: a short title, the name of a theorem. */
  private content(paragraph: Paragraph): { text: string; args: Map<string, string> } {
    const args = new Map<string, string>();
    const runs: { format: string; value: string }[] = [];
    const add = (format: string, value: string) => {
      const last = runs[runs.length - 1];
      if (last && last.format === format) last.value += value;
      else runs.push({ format, value });
    };
    for (const item of paragraph.items) {
      if (item.kind === 'text') {
        add(item.format, escapeLatex(item.value));
      } else if (item.kind === 'latex') {
        add(item.format, item.value);
      } else if (/^(?:Argument|OptArg)\b/.test(item.inset.name)) {
        args.set(item.inset.name.split(' ')[1] ?? '1', this.paragraphs(item.inset.paragraphs));
      } else {
        add(/^(?:Quotes|space)\b/.test(item.inset.name) ? item.format : '', this.inset(item.inset));
      }
    }
    return { text: runs.map(run => applyFormat(run.format, run.value)).join('').trim(), args };
  }

  private inset(inset: Inset): string {
    const [kind, ...rest] = inset.name.split(' ');
    const subtype = rest.join(' ');
    const inner = () => this.paragraphs(inset.paragraphs);

    switch (kind) {
      case 'Formula':
        // An empty line would end the paragraph in the middle of the formula.
        return [subtype, ...inset.params].filter(line => line.trim()).join('\n')
          .replace(/\\SpecialChar (\w+)/g, (_all, name: string) => SPECIAL_CHARACTERS[name] ?? '');
      case 'FormulaMacro':
        return `${[subtype, ...inset.params].find(line => line.trim()) ?? ''}\n`;
      case 'ERT':
        return inset.paragraphs.map(plainText).join('\n');
      case 'Quotes':
        return quotationMark(subtype, this.context.quotesStyle);
      case 'space':
        return spaceOf(subtype);
      case 'Newline':
        return '\\\\{}';
      case 'Separator':
        return subtype === 'latexpar' ? '' : '\n\n';
      case 'Graphics':
      case 'External':
        return `\\includegraphics{${inset.params.find(line => line.startsWith('filename '))?.slice(9).trim() ?? ''}}`;
      case 'Foot':
      case 'Marginal':
        return `\\footnote{${inner()}}`;
      case 'Note':
        return subtype === 'Greyedout' ? inner() : '';
      case 'Branch': {
        const inverted = inset.params.some(line => /^inverted\s+(?:1|true)$/.test(line));
        return (this.context.branches.get(subtype) ?? false) !== inverted ? inner() : '';
      }
      case 'Box':
        return this.box(subtype, inset);
      case 'Float':
      case 'Wrap':
        return this.float(subtype, inset);
      case 'Caption': {
        const caption = this.nested(inset.paragraphs);
        return this.floatDepth === 1 ? `\\caption{${caption}}` : `\n\n${caption}\n\n`;
      }
      case 'Tabular':
        return this.table(inset);
      case 'CommandInset':
        return this.command(subtype, inset);
      case 'script':
        return `\\text${subtype === 'superscript' ? 'superscript' : 'subscript'}{${inner()}}`;
      case 'listings': {
        const code = inset.paragraphs.map(plainText).join('\n');
        return inset.params.some(line => /^inline\s+true$/.test(line)) ? `\\texttt{${escapeLatex(code)}}` : `\n${environment('lstlisting', code)}\n`;
      }
      case 'Flex':
        return this.flex(subtype.split(':').pop() ?? '', inset);
      case 'Newpage':
      case 'VSpace':
      case 'Phantom':
      case 'Index':
      case 'Nomencl':
      case 'Info':
      case 'Counter':
        return '';
      default:
        return inner();
    }
  }

  /** What an inset holds, one step further from the float around it. */
  private nested(paragraphs: Paragraph[]): string {
    this.floatDepth += this.floatDepth > 0 ? 1 : 0;
    const text = this.paragraphs(paragraphs);
    this.floatDepth -= this.floatDepth > 0 ? 1 : 0;
    return text;
  }

  private box(type: string, inset: Inset): string {
    const text = this.nested(inset.paragraphs);
    if (type === 'Framed' || type === 'Shaded') {
      return environment(type.toLowerCase(), text);
    }
    const isBlock = inset.paragraphs.length > 1 || inset.params.some(line => /^has_inner_box\s+1$/.test(line));
    if (type === 'Frameless') {
      return isBlock ? `\n\n${text}\n\n` : text;
    }
    return isBlock ? `\\fbox{\\begin{minipage}{\\linewidth}\n${text}\n\\end{minipage}}` : `\\fbox{${text}}`;
  }

  private float(type: string, inset: Inset): string {
    const kind = type.replace(/\*$/, '');
    // A float inside another one is a part of its figure.
    if (this.floatDepth > 0 || (kind !== 'figure' && kind !== 'table')) {
      return `\n\n${this.nested(inset.paragraphs)}\n\n`;
    }
    this.floatDepth = 1;
    const text = this.paragraphs(inset.paragraphs);
    this.floatDepth = 0;
    return `\n${environment(kind, text)}\n`;
  }

  private table(inset: Inset): string {
    const rows: string[] = [];
    let row: { text: string; span: number }[] = [];
    let isContinuation = false;
    let cell = 0;
    for (const line of inset.params) {
      if (line.startsWith('<row')) {
        row = [];
      } else if (line.startsWith('<cell')) {
        isContinuation = /\bmulticolumn="2"/.test(line);
        if (isContinuation && row.length > 0) row[row.length - 1].span += 1;
      } else if (line === '<content>') {
        const text = this.nested(inset.cells[cell]).trim().replace(/\s*\n\n\s*/g, '\\newline{} ');
        cell += 1;
        if (!isContinuation) row.push({ text: protectBracket(text), span: 1 });
      } else if (line === '</row>') {
        rows.push(row.map(({ text, span }) => span > 1 ? `\\multicolumn{${span}}{c}{${text}}` : text).join(' & '));
      }
    }
    const columns = inset.params.filter(line => line.startsWith('<column')).length || 1;
    return `\n\\begin{tabular}{${'l'.repeat(columns)}}\n${rows.join(' \\\\\n')}\n\\end{tabular}\n`;
  }

  private command(type: string, inset: Inset): string {
    const value = (name: string) => {
      const line = inset.params.find(param => param.startsWith(`${name} "`));
      return line ? line.slice(name.length + 2).replace(/"$/, '').replace(/\\(["\\])/g, '$1') : '';
    };
    const command = inset.params.find(param => param.startsWith('LatexCommand '))?.slice(13).trim() ?? '';
    switch (type) {
      case 'label':
        return `\\label{${value('name')}}`;
      case 'ref':
        return command === 'eqref' ? `\\eqref{${value('reference')}}` : `\\ref{${value('reference')}}`;
      case 'citation':
        return `\\cite{${value('key')}}`;
      case 'href': {
        const address = `${value('type')}${value('target')}`;
        return `\\href{${escapeUrl(address)}}{${escapeLatex(value('name') || address)}}`;
      }
      case 'include':
        return /^(?:input|include)$/.test(command) ? `\n\\input{${value('filename')}}\n` : `\\texttt{[${escapeLatex(value('filename'))}]}`;
      default:
        return '';
    }
  }

  private flex(name: string, inset: Inset): string {
    if (name === 'URL') {
      return `\\url{${escapeUrl(inset.paragraphs.map(plainText).join(''))}}`;
    }
    // Notes of the author to themselves.
    if (/\b(?:TODO|Fixme|Missing Figure)\b/i.test(name)) {
      return '';
    }
    const text = this.nested(inset.paragraphs);
    return name in FLEX_COMMANDS ? `\\${FLEX_COMMANDS[name]}{${text}}` : text;
  }
}

function isGrouped(layout: string): boolean {
  return layout in LIST_LAYOUTS || layout in BLOCK_LAYOUTS || CODE_LAYOUTS.has(layout) || layout.replace(/\*$/, '') in THEOREM_LAYOUTS;
}

function environment(name: string, body: string): string {
  return `\\begin{${name}}\n${body}\n\\end{${name}}`;
}

function join(text: string, deeper: string): string {
  return text && deeper ? `${text}\n\n${deeper}` : text || deeper;
}

/** A bracket after \item or at the start of an environment would be read as its argument. */
function protectBracket(text: string): string {
  return text.startsWith('[') ? `{}${text}` : text;
}

function applyFormat(format: string, value: string): string {
  if (!format || !value.trim()) return value;
  const [, before, text, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(value)!;
  return before + format.split(' ').reduce((inner, command) => `\\${command}{${inner}}`, text) + after;
}

/** The term of a description: its first word, as LyX shows it, counting a formula or a group as one. */
function splitLabel(text: string): [label: string, rest: string] {
  let depth = 0;
  let inFormula = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\\') index += 1;
    else if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    else if (char === '$') inFormula = !inFormula;
    else if (depth === 0 && !inFormula && /\s/.test(char)) return [text.slice(0, index), text.slice(index + 1)];
  }
  return [text, ''];
}

function escapeLatex(text: string): string {
  return text
    .replace(/[%&#_{}$~^\\<>]/g, char => LATEX_ESCAPES[char])
    // In LyX two hyphens or two quotes are just that; LaTeX would join them.
    .replace(/-(?=-)/g, '-{}')
    .replace(/'(?=')/g, '\'{}')
    .replace(/`(?=`)/g, '`{}');
}

function escapeUrl(address: string): string {
  return address.replace(/[%#&_{}]/g, char => `\\${char}`);
}

function plainText(paragraph: Paragraph): string {
  return paragraph.items.map(item => {
    if (item.kind === 'text') return item.value;
    if (item.kind === 'latex') return item.value === '\\ldots{}' ? '...' : item.value;
    if (item.inset.name.startsWith('Quotes')) return '"';
    if (item.inset.name.startsWith('space')) return ' ';
    if (item.inset.name.startsWith('Newline')) return '\n';
    return '';
  }).join('');
}

function quotationMark(code: string, documentStyle: string): string {
  const [style, side, level] = code;
  const marks = QUOTES[style === 'x' ? documentStyle : style] ?? QUOTES.e;
  return marks[(level === 's' ? 2 : 0) + (side === 'r' ? 1 : 0)];
}

function spaceOf(type: string): string {
  if (type === '~') return '~';
  if (type.startsWith('\\textvisiblespace')) return '␣';
  if (/^\\(?:thinspace|quad|qquad|enspace)\{\}$/.test(type)) return type;
  return /^\\(?:neg|hspace\*?\{-)/.test(type) ? '' : ' ';
}
