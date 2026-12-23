import { DOMParser as XmldomParser } from '@xmldom/xmldom';

/**
 * MathML → StarMath, the language of LibreOffice's formula editor (ADR 0013).
 *
 * LibreOffice reads the MathML of an .odt, but guesses at much of it: an
 * equation split at its equals sign gets a red «¿» for each missing operand,
 * |v| becomes a logical «or», a bar over two letters disappears. When the
 * formula also carries its StarMath, that is what it opens, so it is written
 * here with every operand in place.
 */
export interface MathNode {
  name: string;
  text: string;
  attributes: Record<string, string>;
  children: MathNode[];
}

/** What a piece of the formula needs around it to be read as it was meant. */
type Kind = 'operand' | 'binary' | 'sign' | 'prefix' | 'space';
interface Piece {
  code: string;
  kind: Kind;
}

const BINARY: Record<string, string> = {
  '+': '+', '-': '-', '−': '-', '±': '+-', '∓': '-+', '×': 'times', '⋅': 'cdot', '·': 'cdot', '∗': '*', '*': '*',
  '÷': 'div', '/': '/', '∕': '/', '∘': 'circ', '=': '=', '≠': '<>', '<': '<', '>': '>', '≤': '<=', '≥': '>=',
  '⩽': 'leslant', '⩾': 'geslant', '≪': '<<', '≫': '>>', '≈': 'approx', '≡': 'equiv', '∼': 'sim', '~': 'sim', '≃': 'simeq',
  '∝': 'prop', '∥': 'parallel', '⊥': 'ortho', '⟂': 'ortho', '∣': 'divides', '∤': 'ndivides', '∈': 'in', '∉': 'notin',
  '∋': 'owns', '∪': 'union', '∩': 'intersection', '∖': 'setminus', '⊂': 'subset', '⊆': 'subseteq', '⊃': 'supset',
  '⊇': 'supseteq', '⊄': 'nsubset', '⊈': 'nsubseteq', '→': 'toward', '⇒': 'drarrow', '⟹': 'drarrow', '⇐': 'dlarrow',
  '⟸': 'dlarrow', '⇔': 'dlrarrow', '⟺': 'dlrarrow', '∧': 'and', '∨': 'or', '⊕': 'oplus', '⊖': 'ominus',
  '⊗': 'otimes', '⊙': 'odot',
};
const SIGNS = new Set(['+', '-', '−', '±', '∓']);
const LARGE: Record<string, string> = {
  '∑': 'sum', '∏': 'prod', '∐': 'coprod', '∫': 'int', '∬': 'iint', '∭': 'iiint', '∮': 'lint', '∯': 'llint', '∰': 'lllint',
};
const SYMBOLS: Record<string, string> = {
  '∞': 'infinity', '∂': 'partial', '∇': 'nabla', '∀': 'forall', '∃': 'exists', '∄': 'notexists', '∅': 'emptyset',
  '…': 'dotslow', '⋯': 'dotsaxis', '⋮': 'dotsvert', '⋱': 'dotsdown', '⋰': 'dotsup', 'ℝ': 'setR', 'ℕ': 'setN',
  'ℤ': 'setZ', 'ℚ': 'setQ', 'ℂ': 'setC', 'ℏ': 'hbar', '←': 'leftarrow', '↑': 'uparrow', '↓': 'downarrow', 'ℵ': 'aleph',
  'ℑ': 'Im', 'ℜ': 'Re', '℘': 'wp',
};
const OPENING: Record<string, string> = {
  '(': '(', '[': '[', '{': 'lbrace', '⟨': 'langle', '〈': 'langle', '⌊': 'lfloor', '⌈': 'lceil', '⟦': 'ldbracket',
};
const CLOSING: Record<string, string> = {
  ')': ')', ']': ']', '}': 'rbrace', '⟩': 'rangle', '〉': 'rangle', '⌋': 'rfloor', '⌉': 'rceil', '⟧': 'rdbracket',
};
export const BARS: Record<string, [string, string]> = {
  '|': ['lline', 'rline'], '∣': ['lline', 'rline'], '‖': ['ldline', 'rdline'], '∥': ['ldline', 'rdline'],
};
/** Command for one letter, and for something wider. */
const OVER: Record<string, [string, string]> = {
  '¯': ['bar', 'overline'], '‾': ['bar', 'overline'], 'ˉ': ['bar', 'overline'], '―': ['bar', 'overline'], '_': ['bar', 'overline'],
  '^': ['hat', 'widehat'], 'ˆ': ['hat', 'widehat'], '~': ['tilde', 'widetilde'], '˜': ['tilde', 'widetilde'],
  '→': ['vec', 'widevec'], '⃗': ['vec', 'widevec'], '⟶': ['vec', 'widevec'], '˙': ['dot', 'dot'], '¨': ['ddot', 'ddot'],
  '⃛': ['dddot', 'dddot'], 'ˇ': ['check', 'check'], '´': ['acute', 'acute'], '`': ['grave', 'grave'],
  '˘': ['breve', 'breve'], '˚': ['circle', 'circle'],
};
export const PRIMES = /^[′″‴⁗']+$/;
export const APPLY = /^[\u2061-\u2064]?$/;

export function parseMathMl(source: string): MathNode {
  const document = new XmldomParser({ errorHandler: { warning: () => {}, error: () => {} } }).parseFromString(source, 'text/xml');
  const read = (element: Element): MathNode => ({
    name: element.nodeName.replace(/^[^:]*:/, ''),
    text: element.textContent ?? '',
    attributes: Object.fromEntries(Array.from(element.attributes).map(attribute => [attribute.name, attribute.value])),
    children: Array.from(element.childNodes)
      .filter(child => child.nodeType === 1)
      .map(child => read(child as Element)),
  });
  return read(document.documentElement as unknown as Element);
}

export function mathMlToStarMath(source: string): string {
  const pieces = row(parseMathMl(source).children);
  return pieces.length === 0 ? '{}' : join(pieces);
}

function join(pieces: Piece[]): string {
  const out: string[] = [];
  // An operator is told from a sign by what comes before it.
  let hasLeft = false;
  let needsRight = false;
  for (const { code, kind } of pieces) {
    if (kind === 'space') {
      out.push(code);
      continue;
    }
    if (kind === 'binary' || (kind === 'sign' && hasLeft)) {
      if (!hasLeft) {
        out.push('{}');
      }
      out.push(code);
      hasLeft = false;
      needsRight = true;
      continue;
    }
    out.push(code);
    needsRight = kind !== 'operand';
    hasLeft = kind === 'operand';
  }
  if (needsRight) {
    out.push('{}');
  }
  return out.join(' ');
}

const operand = (code: string): Piece => ({ code, kind: 'operand' });
/** The editor has no way to write its own quotation mark inside a text. */
const quote = (text: string) => `"${text.replace(/"([^"]*)"/g, '“$1”').replace(/"/g, '”').replace(/\s+/g, ' ')}"`;

/** A formula piece as one group, for the places that take a single operand. */
function group(node: MathNode | undefined): string {
  if (!node) {
    return '{}';
  }
  const pieces = toPieces(node);
  // A lone operator is a mark there (x^+, a^*), not an operation.
  const only = pieces.length === 1 ? pieces[0] : null;
  if (only && (only.kind === 'binary' || only.kind === 'sign')) {
    return `{${quote(plainText(node))}}`;
  }
  return pieces.length === 0 ? '{}' : `{${join(pieces)}}`;
}

export function plainText(node: MathNode): string {
  return node.children.length === 0 ? node.text.trim() : node.children.map(plainText).join('');
}

function toPieces(node: MathNode): Piece[] {
  switch (node.name) {
    case 'mi':
      return identifier(node);
    case 'mn':
      return [operand(/^\d+(?:[.,]\d+)*$/.test(node.text.trim()) ? node.text.trim() : quote(node.text.trim()))];
    case 'mtext':
    case 'ms': {
      const text = node.text.replace(/\u00a0/g, ' ');
      return text.trim() ? [operand(quote(text))] : text ? [{ code: '~', kind: 'space' }] : [];
    }
    case 'mo':
      return [operator(node)].filter((piece): piece is Piece => piece !== null);
    case 'mspace':
      return space(node);
    case 'mfrac':
      return [operand(fraction(node))];
    case 'msqrt':
      return [operand(`sqrt {${join(row(node.children)) || '{}'}}`)];
    case 'mroot':
      return [operand(`nroot ${group(node.children[1])} ${group(node.children[0])}`)];
    case 'msub':
      return scripts(node.children[0], node.children[1], undefined);
    case 'msup':
      return scripts(node.children[0], undefined, node.children[1]);
    case 'msubsup':
      return scripts(node.children[0], node.children[1], node.children[2]);
    case 'munder':
      return limits(node.children[0], node.children[1], undefined);
    case 'mover':
      return limits(node.children[0], undefined, node.children[1]);
    case 'munderover':
      return limits(node.children[0], node.children[1], node.children[2]);
    case 'mmultiscripts':
      return multiscripts(node);
    case 'mtable':
      return [operand(table(node))];
    case 'mphantom':
      return [operand(`phantom {${join(row(node.children)) || '{}'}}`)];
    case 'mfenced': {
      const open = node.attributes.open ?? '(';
      const close = node.attributes.close ?? ')';
      return [operand(scaled(open, close, join(row(node.children))))];
    }
    case 'menclose':
      return [operand(enclosed(node))];
    case 'semantics':
      return node.children[0] ? toPieces(node.children[0]) : [];
    case 'annotation':
    case 'annotation-xml':
    case 'none':
    case 'mprescripts':
      return [];
    default:
      return row(node.children);
  }
}

/** Unwraps the rows that only group, so that fences and operators meet their operands. */
export function flatten(nodes: MathNode[]): MathNode[] {
  return nodes.flatMap(node =>
    ['mrow', 'mstyle', 'mpadded'].includes(node.name) ? flatten(node.children) : [node],
  );
}

function row(children: MathNode[]): Piece[] {
  const nodes = flatten(children);
  const partner = matchFences(nodes);
  const pieces: Piece[] = [];
  const read = (from: number, to: number, into: Piece[]) => {
    for (let index = from; index < to; index += 1) {
      const node = nodes[index];
      const end = partner.get(index);
      if (end !== undefined) {
        const inner: Piece[] = [];
        read(index + 1, end, inner);
        const open = node.text.trim();
        const close = nodes[end].text.trim();
        const code = join(inner);
        const plain = isTall(node) || isTall(nodes[end]) ? null : pair(open, close, code);
        into.push(operand(plain ?? scaled(open, close, code)));
        index = end;
        continue;
      }
      // sin x: the function name keeps a little air before its argument.
      if (node.name === 'mo' && node.text.trim() === '\u2061' && nodes[index + 1] && nodes[index + 1].name !== 'mspace') {
        if (!/^[([{|]/.test(nodes[index + 1].text.trim())) {
          into.push({ code: '`', kind: 'space' });
        }
        continue;
      }
      into.push(...toPieces(node));
    }
  };
  read(0, nodes.length, pieces);
  return pieces;
}

function enclosed(node: MathNode): string {
  const notation = node.attributes.notation ?? '';
  const code = join(row(node.children)) || '{}';
  const wide = Array.from(plainText(node)).length > 1;
  if (/strike/.test(notation)) {
    return `overstrike {${code}}`;
  }
  if (/^\s*top\s*$/.test(notation)) {
    return `${wide ? 'overline' : 'bar'} {${code}}`;
  }
  return /^\s*bottom\s*$/.test(notation) ? `underline {${code}}` : `{${code}}`;
}

export const isTall = (node: MathNode) => node.attributes.stretchy === 'true';
const isEmptyFence = (node: MathNode) => node.name === 'mo' && node.attributes.fence === 'true' && node.text.trim() === '';

export function matchFences(nodes: MathNode[]): Map<number, number> {
  const partner = new Map<number, number>();
  const open: Array<{ index: number; bar: string | null }> = [];
  nodes.forEach((node, index) => {
    if (node.name !== 'mo' && node.name !== 'mi') {
      return;
    }
    const text = node.text.trim();
    const { form } = node.attributes;
    const wildcard = isEmptyFence(node);
    if (text in BARS || wildcard) {
      // The bar of «such that», of P(A∣B), and the sign for parallel lines.
      if (!form && (text === '∣' || text === '∥')) {
        return;
      }
      // Without a form, a bar closes the one left open just before it.
      const last = open[open.length - 1];
      const closes = form ? form === 'postfix' : last?.bar === text;
      if (closes && last) {
        partner.set(open.pop()!.index, index);
      } else if (!closes) {
        open.push({ index, bar: form ? null : text });
      }
      return;
    }
    if (text in OPENING && form !== 'postfix') {
      open.push({ index, bar: null });
    } else if (text in CLOSING || text in OPENING) {
      // Bars still open belong to something else, like the one in P(A|B).
      while (open.length > 0 && open[open.length - 1].bar !== null) {
        open.pop();
      }
      const start = open.pop();
      if (start) {
        partner.set(start.index, index);
      }
    }
  });
  return partner;
}

/** Fences the editor pairs by itself; null for the ones it does not, such as [0, 1). */
function pair(open: string, close: string, code: string): string | null {
  const pairs: Record<string, [string, string]> = {
    '()': ['(', ')'], '[]': ['[', ']'], '{}': ['lbrace', 'rbrace'], '⟨⟩': ['langle', 'rangle'], '⌊⌋': ['lfloor', 'rfloor'],
    '⌈⌉': ['lceil', 'rceil'], '||': ['lline', 'rline'], '‖‖': ['ldline', 'rdline'],
  };
  const found = pairs[open + close];
  return found ? `${found[0]} ${code || '{}'} ${found[1]}` : null;
}

function scaled(open: string, close: string, code: string): string {
  const left = OPENING[open] ?? CLOSING[open] ?? BARS[open]?.[0] ?? 'none';
  const right = CLOSING[close] ?? OPENING[close] ?? BARS[close]?.[1] ?? 'none';
  return `left ${left} ${code || '{}'} right ${right}`;
}

function identifier(node: MathNode): Piece[] {
  const text = node.text.replace(/\u00a0/g, ' ').trim();
  if (APPLY.test(text)) {
    return [];
  }
  if (text in SYMBOLS) {
    return [operand(SYMBOLS[text])];
  }
  if (text in BINARY || text in OPENING || text in CLOSING || text in BARS) {
    return [operator(node)!];
  }
  const letters = Array.from(text);
  if (letters.length > 1) {
    const styled = letters.map(plainLetter);
    return styled.every(letter => letter.bold)
      ? [operand(`bold ${quote(styled.map(letter => letter.char).join(''))}`)]
      : [operand(quote(text))];
  }
  const { char, bold, upright } = plainLetter(text);
  if (!/^\p{L}$/u.test(char)) {
    return [operand(quote(char))];
  }
  const normal = upright || node.attributes.mathvariant === 'normal' || /^[Α-Ω]$/.test(char);
  const code = `${bold || /bold/.test(node.attributes.mathvariant ?? '') ? 'bold ' : ''}${normal ? 'nitalic ' : ''}${char}`;
  return [operand(code === char ? char : `{${code}}`)];
}

/** Undoes the styled letters of Unicode (𝐅, 𝑥), which few text fonts have. */
export function plainLetter(letter: string): { char: string; bold: boolean; upright: boolean } {
  const code = letter.codePointAt(0) ?? 0;
  const bold = (code >= 0x1d400 && code <= 0x1d433) || (code >= 0x1d6a8 && code <= 0x1d6e1) || (code >= 0x1d7ce && code <= 0x1d7d7);
  const boldItalic = (code >= 0x1d468 && code <= 0x1d49b) || (code >= 0x1d71c && code <= 0x1d755);
  const italic = (code >= 0x1d434 && code <= 0x1d467) || (code >= 0x1d6e2 && code <= 0x1d71b);
  return bold || boldItalic || italic
    ? { char: letter.normalize('NFKC'), bold: bold || boldItalic, upright: bold }
    : { char: letter, bold: false, upright: false };
}

function operator(node: MathNode): Piece | null {
  const text = node.text.trim();
  if (APPLY.test(text)) {
    return null;
  }
  if (text in LARGE) {
    return { code: LARGE[text], kind: 'prefix' };
  }
  if (text === '¬') {
    return { code: 'neg', kind: 'prefix' };
  }
  // A fence without its partner is written as a mere character.
  if (text in OPENING) {
    return operand(`\\${OPENING[text]}`);
  }
  if (text in CLOSING) {
    return operand(`\\${CLOSING[text]}`);
  }
  if (text === '|' || text === '‖') {
    return operand(`\\${BARS[text][0]}`);
  }
  if (text in BINARY) {
    return { code: BINARY[text], kind: SIGNS.has(text) ? 'sign' : 'binary' };
  }
  if (text in SYMBOLS) {
    return operand(SYMBOLS[text]);
  }
  return operand(/^[,;:!]$/.test(text) ? text : quote(text));
}

function space(node: MathNode): Piece[] {
  const width = /^(-?[\d.]+)\s*(em|ex|pt|px|mu)?/.exec(node.attributes.width ?? '');
  const factor = { em: 1, ex: 0.45, pt: 0.1, px: 0.0625, mu: 1 / 18 }[width?.[2] ?? 'em'] ?? 1;
  const em = width ? Number(width[1]) * factor : 0;
  if (em < 0.1) {
    return [];
  }
  return [{ code: em < 0.4 ? '`' : Array(Math.min(4, Math.max(1, Math.round(em * 2)))).fill('~').join(' '), kind: 'space' }];
}

function fraction(node: MathNode): string {
  const [top, bottom] = node.children;
  // Without its line, as in a binomial coefficient, it is a stack.
  if (/^0(?:\D|$)/.test(node.attributes.linethickness ?? '')) {
    return `binom ${group(top)} ${group(bottom)}`;
  }
  return `{${group(top)} over ${group(bottom)}}`;
}

/** The node itself when nothing but grouping surrounds it. */
export function core(node: MathNode | undefined): MathNode | undefined {
  const inner = node ? flatten([node]) : [];
  return inner.length === 1 ? inner[0] : node;
}

function scripts(base: MathNode | undefined, sub: MathNode | undefined, sup: MathNode | undefined): Piece[] {
  const inner = core(base);
  const large = inner?.name === 'mo' ? LARGE[inner.text.trim()] : undefined;
  const mark = sup ? plainText(sup) : '';
  let upper = sup ? ` ^ ${group(sup)}` : '';
  let after = '';
  if (sup && PRIMES.test(mark)) {
    upper = '';
    after = ` ${quote(mark.replace(/'/g, '′'))}`;
  } else if (mark === '∘' || mark === '°') {
    upper = '';
    after = ` ${quote('°')}`;
  }
  const lower = sub ? ` _ ${group(sub)}` : '';
  if (large) {
    return [{ code: `${large}${lower}${upper}`, kind: 'prefix' }];
  }
  const code = `${group(base)}${lower}${upper}`;
  return [operand(after ? `{${code}${after}}` : code)];
}

function limits(base: MathNode | undefined, under: MathNode | undefined, over: MathNode | undefined): Piece[] {
  const inner = core(base);
  const large = inner?.name === 'mo' ? LARGE[inner.text.trim()] : undefined;
  if (large) {
    return [{ code: `${large}${under ? ` from ${group(under)}` : ''}${over ? ` to ${group(over)}` : ''}`, kind: 'prefix' }];
  }
  const overMark = over ? plainText(over) : '';
  const underMark = under ? plainText(under) : '';
  if (over && !under && overMark in OVER) {
    const wide = Array.from(base ? plainText(base) : '').length > 1;
    return [operand(`${OVER[overMark][wide ? 1 : 0]} ${group(base)}`)];
  }
  if (under && !over && /^[_\u0332\u203e\u2015\u00af]$/.test(underMark)) {
    return [operand(`underline ${group(base)}`)];
  }
  // A brace and the text it carries come as one inside the other.
  if (over && inner?.name === 'mover' && plainText(inner.children[1]) === '⏞') {
    return [operand(`{${group(inner.children[0])} overbrace ${group(over)}}`)];
  }
  if (under && inner?.name === 'munder' && plainText(inner.children[1]) === '⏟') {
    return [operand(`{${group(inner.children[0])} underbrace ${group(under)}}`)];
  }
  if (overMark === '⏞') {
    return [operand(`{${group(base)} overbrace {}}`)];
  }
  if (underMark === '⏟') {
    return [operand(`{${group(base)} underbrace {}}`)];
  }
  const code = `{${group(base)}${under ? ` csub ${group(under)}` : ''}${over ? ` csup ${group(over)}` : ''}}`;
  // An arrow or an equals sign with something on top is still an operator.
  return [operand(code)];
}

function multiscripts(node: MathNode): Piece[] {
  const [base, ...rest] = node.children;
  const split = rest.findIndex(child => child.name === 'mprescripts');
  const after = split < 0 ? rest : rest.slice(0, split);
  const before = split < 0 ? [] : rest.slice(split + 1);
  const script = (child: MathNode | undefined, mark: string) => (child && child.name !== 'none' ? ` ${mark} ${group(child)}` : '');
  return [
    operand(
      `${group(base)}${script(before[0], 'lsub')}${script(before[1], 'lsup')}${script(after[0], 'rsub')}${script(after[1], 'rsup')}`,
    ),
  ];
}

function table(node: MathNode): string {
  const columns = (node.attributes.columnalign ?? '').split(/\s+/);
  const rows = node.children
    .filter(child => child.name === 'mtr' || child.name === 'mlabeledtr')
    .map(line => line.children.filter(cell => cell.name === 'mtd'));
  const width = Math.max(1, ...rows.map(cells => cells.length));
  const cell = (item: MathNode | undefined, index: number): string => {
    const pieces = item ? row(item.children) : [];
    const code = pieces.length === 0 ? '{}' : join(pieces);
    const align = /tml-(left|right)/.exec(item?.attributes.class ?? '')?.[1] ?? item?.attributes.columnalign ?? columns[index] ?? '';
    return align === 'left' ? `alignl {${code}}` : align === 'right' ? `alignr {${code}}` : `{${code}}`;
  };
  const lines = rows.map(cells => Array.from({ length: width }, (_, index) => cell(cells[index], index)).join(' # '));
  return `matrix {${lines.join(' ## ')}}`;
}
