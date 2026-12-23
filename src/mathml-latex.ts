/**
 * MathML → LaTeX for the formulas of an .odt (ADR 0013).
 *
 * `mathml-to-latex`, used for Word, was tried first with real documents:
 * functions came out in italics (lim, sin), the brace of a system of equations
 * lost its size, «área» became \acute{a}rea and the columns of an alignment
 * their sides. Those are everyday formulas, so this reads what LibreOffice writes.
 */
import { APPLY, BARS, PRIMES, core, flatten, isTall, matchFences, parseMathMl, plainLetter, plainText, type MathNode } from './starmath.js';

const COMMANDS: Record<string, string> = {
  α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'varepsilon', ϵ: 'epsilon', ζ: 'zeta', η: 'eta', θ: 'theta', ϑ: 'vartheta',
  ι: 'iota', κ: 'kappa', λ: 'lambda', μ: 'mu', µ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ϖ: 'varpi', ρ: 'rho', ϱ: 'varrho',
  σ: 'sigma', ς: 'varsigma', τ: 'tau', υ: 'upsilon', φ: 'varphi', ϕ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega',
  Γ: 'Gamma', Δ: 'Delta', '∆': 'Delta', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Π: 'Pi', Σ: 'Sigma', Υ: 'Upsilon', Φ: 'Phi', Ψ: 'Psi',
  Ω: 'Omega',
  ℕ: 'mathbb{N}', ℤ: 'mathbb{Z}', ℚ: 'mathbb{Q}', ℝ: 'mathbb{R}', ℂ: 'mathbb{C}', ℙ: 'mathbb{P}', '𝕂': 'mathbb{K}',
  ℒ: 'mathcal{L}', ℱ: 'mathcal{F}', ℋ: 'mathcal{H}', ℐ: 'mathcal{I}', ℛ: 'mathcal{R}', ℬ: 'mathcal{B}', ℰ: 'mathcal{E}', ℳ: 'mathcal{M}',
  ℓ: 'ell', ℏ: 'hbar', ℑ: 'Im', ℜ: 'Re', ℘: 'wp', ℵ: 'aleph',
  '±': 'pm', '∓': 'mp', '×': 'times', '⋅': 'cdot', '·': 'cdot', '÷': 'div', '∘': 'circ', '∗': 'ast', '≠': 'neq', '≤': 'leq', '≥': 'geq',
  '⩽': 'leqslant', '⩾': 'geqslant', '≪': 'll', '≫': 'gg', '≈': 'approx', '≡': 'equiv', '∼': 'sim', '≃': 'simeq', '≅': 'cong',
  '∝': 'propto', '∥': 'parallel', '∦': 'nparallel', '⊥': 'perp', '⟂': 'perp', '∣': 'mid', '∤': 'nmid', '∈': 'in', '∉': 'notin', '∋': 'ni',
  '∪': 'cup', '∩': 'cap', '∖': 'setminus', '⊂': 'subset', '⊆': 'subseteq', '⊃': 'supset', '⊇': 'supseteq', '⊄': 'not\\subset',
  '⊈': 'nsubseteq', '⊕': 'oplus', '⊖': 'ominus', '⊗': 'otimes', '⊙': 'odot', '∧': 'land', '∨': 'lor', '¬': 'neg', '∀': 'forall',
  '∃': 'exists', '∄': 'nexists', '∅': 'emptyset', '∞': 'infty', '∂': 'partial', '∇': 'nabla', '∠': 'angle', '△': 'triangle',
  '→': 'to', '←': 'leftarrow', '↔': 'leftrightarrow', '⇒': 'Rightarrow', '⇐': 'Leftarrow', '⇔': 'Leftrightarrow', '⟶': 'longrightarrow',
  '⟹': 'Longrightarrow', '⟺': 'Longleftrightarrow', '⟸': 'Longleftarrow', '↦': 'mapsto', '↑': 'uparrow', '↓': 'downarrow', '⇌': 'rightleftharpoons',
  '…': 'ldots', '⋯': 'cdots', '⋮': 'vdots', '⋱': 'ddots', '∴': 'therefore', '∵': 'because', '∎': 'blacksquare', '□': 'square', '★': 'star',
};
const LARGE: Record<string, string> = {
  '∑': 'sum', '∏': 'prod', '∐': 'coprod', '∫': 'int', '∬': 'iint', '∭': 'iiint', '∮': 'oint', '⋃': 'bigcup', '⋂': 'bigcap', '⋁': 'bigvee', '⋀': 'bigwedge',
};
const FUNCTIONS = new Set([
  'arccos', 'arcsin', 'arctan', 'arg', 'cos', 'cosh', 'cot', 'coth', 'csc', 'deg', 'det', 'dim', 'exp', 'gcd', 'hom', 'inf', 'ker', 'lg', 'lim', 'liminf',
  'limsup', 'ln', 'log', 'max', 'min', 'sec', 'sin', 'sinh', 'sup', 'tan', 'tanh',
]);
/** The Spanish and Catalan names, and others LaTeX has no command for. */
const OPERATORS = new Set(['sen', 'tg', 'cotg', 'cosec', 'arcsen', 'arctg', 'arccotg', 'senh', 'tgh', 'mcd', 'mcm', 'mod', 'sgn', 'rang', 'rg', 'tr', 'arsinh', 'arcosh', 'artanh']);
const OVER: Record<string, [string, string]> = {
  '¯': ['bar', 'overline'], '‾': ['bar', 'overline'], 'ˉ': ['bar', 'overline'], '―': ['bar', 'overline'], '_': ['bar', 'overline'],
  '\u0302': ['hat', 'widehat'], '\u0304': ['bar', 'overline'], '\u0305': ['bar', 'overline'], '\u0303': ['tilde', 'widetilde'], '\u0307': ['dot', 'dot'], '\u0308': ['ddot', 'ddot'],
  '\u20d7': ['vec', 'overrightarrow'], '^': ['hat', 'widehat'], 'ˆ': ['hat', 'widehat'], '~': ['tilde', 'widetilde'], '˜': ['tilde', 'widetilde'], '∼': ['tilde', 'widetilde'],
  '→': ['vec', 'overrightarrow'], '⟶': ['vec', 'overrightarrow'], '˙': ['dot', 'dot'], '¨': ['ddot', 'ddot'],
  '⃛': ['dddot', 'dddot'], 'ˇ': ['check', 'check'], '´': ['acute', 'acute'], '`': ['grave', 'grave'], '˘': ['breve', 'breve'], '˚': ['mathring', 'mathring'],
};
const FENCES: Record<string, string> = {
  '(': '(', ')': ')', '[': '[', ']': ']', '{': '\\{', '}': '\\}', '|': '|', '∣': '|', '‖': '\\|', '∥': '\\|', '⟨': '\\langle', '⟩': '\\rangle', '〈': '\\langle',
  '〉': '\\rangle', '⌊': '\\lfloor', '⌋': '\\rfloor', '⌈': '\\lceil', '⌉': '\\rceil', '': '.',
};
const TALL = /\\(?:frac|sum|prod|int|iint|oint|begin|binom|sqrt|underbrace|overbrace|genfrac)\b/;

/** The LaTeX of a formula, without delimiters. An annotation with it, which eXeConvert leaves in its own files, is taken as it is. */
export function mathMlToLatex(source: string): string {
  // Old OpenOffice files keep the brackets in the private codes of its own font.
  const math = parseMathMl(source.replace(/\ue09e/g, '(').replace(/\ue09f/g, ')'));
  const annotation = findAnnotation(math, 'application/x-tex');
  if (annotation) {
    return annotation.text.trim();
  }
  return tidy(row(math.children));
}

function findAnnotation(node: MathNode, encoding: string): MathNode | null {
  if (node.name === 'annotation') {
    return node.attributes.encoding === encoding ? node : null;
  }
  return node.children.reduce<MathNode | null>((found, child) => found ?? findAnnotation(child, encoding), null);
}

function tidy(code: string): string {
  let out = code.replace(/\s+/g, ' ').trim();
  // Letters written upright one by one (H, C, l) are one word or one symbol.
  for (const style of ['mathrm', 'mathbf']) {
    const pieces = new RegExp(`(\\\\${style}\\{[^{}]*)\\} ?\\\\${style}\\{`, 'g');
    let before;
    do {
      before = out;
      out = out.replace(pieces, '$1');
    } while (out !== before);
  }
  return out.replace(/ ([,;!)\]])/g, '$1').replace(/([([]) /g, '$1').replace(/ ?(\^|_) ?/g, '$1').replace(/(\w|\)|\]|\}) ('+)/g, '$1$2').replace(FUNCTION_SPACE, '$1 ');
}

/** The space LaTeX itself leaves after the name of a function. */
const FUNCTION_SPACE = /(\\(?:sin|cos|tan|cot|sec|csc|log|ln|lg|exp|lim|max|min|arcsin|arccos|arctan|sinh|cosh|tanh|operatorname\{\w+\})(?:[_^]\{[^{}]*\})*) \\, /g;

const join = (parts: string[]) => parts.filter(Boolean).join(' ');

function row(children: MathNode[], bold = false): string {
  const nodes = flattenPlain(children);
  const partner = matchFences(nodes);
  const read = (from: number, to: number): string => {
    const out: string[] = [];
    for (let index = from; index < to; index += 1) {
      const node = nodes[index];
      const end = partner.get(index);
      if (end !== undefined && end < to) {
        const inner = nodes.slice(index + 1, end);
        out.push(fenced(node, nodes[end], inner, read(index + 1, end), bold));
        index = end;
        continue;
      }
      // «left lbrace … right none» leaves a brace that nothing closes.
      if (node.name === 'mo' && isTall(node) && node.text.trim() in FENCES && node.attributes.form !== 'postfix' && index + 1 < to) {
        const system = nodes[index + 1].name === 'mtable';
        const stop = system ? index + 2 : to;
        const none: MathNode = { name: 'mo', text: '', attributes: { stretchy: 'true' }, children: [] };
        out.push(fenced(node, none, nodes.slice(index + 1, stop), read(index + 1, stop), bold));
        index = stop - 1;
        continue;
      }
      // 120 000: two numbers in a row are one, written with its space.
      if (node.name === 'mn' && nodes[index - 1]?.name === 'mn' && index > from) {
        out.push('\\,');
      }
      out.push(latex(node, bold));
    }
    return join(out);
  };
  return read(0, nodes.length);
}

/** Like flatten, but a row in bold or in another typeface stays whole. */
function flattenPlain(children: MathNode[]): MathNode[] {
  return children.flatMap(node =>
    node.name === 'mrow' || node.name === 'mpadded' || (node.name === 'mstyle' && !isBold(node)) ? flattenPlain(node.children) : [node],
  );
}

const isBold = (node: MathNode) => /bold/.test(node.attributes.mathvariant ?? '') || node.attributes.fontweight === 'bold';

function fenced(open: MathNode, close: MathNode, inner: MathNode[], code: string, bold: boolean): string {
  const [left, right] = [open.text.trim(), close.text.trim()];
  const only = inner.length === 1 ? inner[0] : null;
  if (only?.name === 'mtable') {
    const matrix = ({ '()': 'pmatrix', '[]': 'bmatrix', '{}': 'Bmatrix', '||': 'vmatrix', '‖‖': 'Vmatrix' } as Record<string, string>)[left + right];
    if (matrix) {
      return environment(matrix, rows(only, bold));
    }
    if (left === '{' && right === '') {
      return rows(only, bold).every(cells => cells.length <= 2)
        ? environment('cases', rows(only, bold))
        : `\\left\\{ ${latex(only, bold)} \\right.`;
    }
  }
  if (left === '(' && right === ')' && only?.name === 'mfrac' && isStack(only)) {
    return `\\binom${group(only.children[0], bold)}${group(only.children[1], bold)}`;
  }
  const [from, to] = [FENCES[left] ?? left, FENCES[right] ?? right];
  return TALL.test(code) || from === '.' || to === '.' ? `\\left${from} ${code} \\right${to}` : `${from} ${code} ${to}`;
}

function group(node: MathNode | undefined, bold: boolean): string {
  return `{${node ? row([node], bold) : ''}}`;
}

/** A base that a script can be hung from without changing what it means. */
function baseOf(node: MathNode | undefined, bold: boolean): string {
  const code = node ? row([node], bold) : '';
  const inner = core(node);
  // A fenced row carries its script on the closing fence, as it is written by hand.
  return code && ((inner?.children.length === 0 && !/^\\text\{/.test(code)) || /^(?:\(.*\)|\\left.*\\right\S+|\\begin.*\})$/.test(code)) ? code : `{${code}}`;
}

function latex(node: MathNode, bold: boolean): string {
  switch (node.name) {
    case 'mi':
      return identifier(node, bold);
    case 'mn':
      return bold ? `\\mathbf{${node.text.trim()}}` : node.text.trim().replace(/(\d),(?=\d)/g, '$1{,}').replace(/%/g, '\\%');
    case 'mtext':
    case 'ms':
      return textOf(node.text, bold);
    case 'mo':
      return operator(node);
    case 'mspace': {
      const width = Number.parseFloat(node.attributes.width ?? '0');
      return width >= 0.9 ? '\\quad' : width > 0.1 ? '\\,' : '';
    }
    case 'mfrac':
      return isStack(node)
        ? `\\genfrac{}{}{0pt}{}${group(node.children[0], bold)}${group(node.children[1], bold)}`
        : `\\frac${group(node.children[0], bold)}${group(node.children[1], bold)}`;
    case 'msqrt':
      return `\\sqrt{${row(node.children, bold)}}`;
    case 'mroot':
      return `\\sqrt[${row([node.children[1]], bold)}]${group(node.children[0], bold)}`;
    case 'msub':
      return scripts(node.children[0], node.children[1], undefined, bold);
    case 'msup':
      return scripts(node.children[0], undefined, node.children[1], bold);
    case 'msubsup':
      return scripts(node.children[0], node.children[1], node.children[2], bold);
    case 'munder':
      return limits(node.children[0], node.children[1], undefined, bold);
    case 'mover':
      return limits(node.children[0], undefined, node.children[1], bold);
    case 'munderover':
      return limits(node.children[0], node.children[1], node.children[2], bold);
    case 'mmultiscripts':
      return multiscripts(node, bold);
    case 'mtable':
      return table(node, bold);
    case 'mphantom':
      return `\\phantom{${row(node.children, bold)}}`;
    case 'mfenced': {
      const separator = (node.attributes.separators ?? ',').trim().charAt(0);
      const mark = (text: string): MathNode => ({ name: 'mo', text, attributes: {}, children: [] });
      const code = node.children.map(child => row([child], bold)).join(separator ? `${separator} ` : ' ');
      return fenced(mark(node.attributes.open ?? '('), mark(node.attributes.close ?? ')'), node.children.flatMap(child => flatten([child])), code, bold);
    }
    case 'menclose': {
      const notation = node.attributes.notation ?? '';
      const code = `{${row(node.children, bold)}}`;
      if (/strike/.test(notation)) return `\\cancel${code}`;
      if (/^\s*top\s*$/.test(notation)) return `\\overline${code}`;
      if (/^\s*bottom\s*$/.test(notation)) return `\\underline${code}`;
      return /box/.test(notation) ? `\\boxed${code}` : code;
    }
    case 'annotation':
    case 'annotation-xml':
    case 'none':
    case 'mprescripts':
      return '';
    case 'semantics':
      return node.children[0] ? latex(node.children[0], bold) : '';
    default:
      return row(node.children, bold || isBold(node));
  }
}

const isStack = (node: MathNode) => /^0(?:\D|$)/.test(node.attributes.linethickness ?? '');

function textOf(value: string, bold: boolean): string {
  const text = value.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
  const word = text.trim();
  if (!word) {
    return text ? '\\;' : '';
  }
  if (/^[°ºª%&#$|/]$/.test(word)) {
    return symbols(word);
  }
  // Names of functions are often typed as text in LibreOffice's editor.
  if (FUNCTIONS.has(word) || OPERATORS.has(word)) {
    return functionName(word);
  }
  if (word in COMMANDS || PRIMES.test(word)) {
    return PRIMES.test(word) ? `{}${primes(word)}` : symbols(word);
  }
  const safe = text.replace(/[\\{}$&#%_^~]/g, char => ({ '\\': '\\textbackslash{}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}' })[char] ?? `\\${char}`);
  return bold ? `\\textbf{${safe}}` : `\\text{${safe}}`;
}

const functionName = (name: string) => (FUNCTIONS.has(name) ? `\\${name}` : `\\operatorname{${name}}`);

function identifier(node: MathNode, inBold: boolean): string {
  const text = node.text.replace(/\u00a0/g, ' ').trim();
  if (APPLY.test(text)) {
    return '';
  }
  const styled = Array.from(text).map(plainLetter);
  const word = styled.map(letter => letter.char).join('');
  const bold = inBold || isBold(node) || styled.every(letter => letter.bold);
  if (styled.length > 1) {
    if (FUNCTIONS.has(word) || OPERATORS.has(word)) {
      return functionName(word);
    }
    if (!/^[\p{L}\d]+$/u.test(word)) {
      return symbols(word);
    }
    return /[^\x00-\x7f]/.test(word) ? `\\text{${word}}` : `\\${bold ? 'mathbf' : node.attributes.mathvariant === 'italic' ? 'mathit' : 'mathrm'}{${word}}`;
  }
  const code = symbols(word);
  if (bold && !/^\\(?:math|text)/.test(code)) {
    return /^[A-Za-z]$/.test(code) ? `\\mathbf{${code}}` : `\\boldsymbol{${code}}`;
  }
  return node.attributes.mathvariant === 'normal' && /^[A-Za-z]$/.test(code) ? `\\mathrm{${code}}` : code;
}

function symbols(text: string): string {
  return Array.from(text.replace(/−/g, '-'))
    .map(char => {
      if (char in COMMANDS) return `\\${COMMANDS[char]} `;
      if (char in LARGE) return `\\${LARGE[char]} `;
      if ('{}%&#$_'.includes(char)) return `\\${char}`;
      if (char === '\\') return '\\backslash ';
      if (char === '‖') return '\\| ';
      if (char === '°' || char === 'º') return '^{\\circ}';
      if (char === '€') return '\\text{€}';
      return /[\p{L}]/u.test(char) && char > '\u007f' ? `\\text{${char}}` : char;
    })
    .join('')
    .trim();
}

function operator(node: MathNode): string {
  const text = node.text.trim();
  if (APPLY.test(text)) {
    return '';
  }
  if (PRIMES.test(text)) {
    return primes(text);
  }
  if (text in BARS) {
    return text === '∥' ? '\\parallel' : text === '‖' ? '\\|' : node.attributes.fence === 'true' ? '|' : '\\mid';
  }
  return FENCES[text] ?? (/^\p{L}{2,}$/u.test(text) ? identifier({ ...node, name: 'mi' }, false) : symbols(text));
}

const primes = (mark: string) => Array.from(mark).map(char => ({ '″': "''", '‴': "'''", '⁗': "''''" })[char] ?? "'").join('');

function scripts(base: MathNode | undefined, sub: MathNode | undefined, sup: MathNode | undefined, bold: boolean): string {
  const mark = sup ? plainText(sup).replace(/\s/g, '') : '';
  const lower = sub ? `_${group(sub, bold)}` : '';
  const upper = !sup ? '' : PRIMES.test(mark) ? primes(mark) : mark === '°' || mark === '∘' ? '^{\\circ}' : `^${group(sup, bold)}`;
  return `${baseOf(base, bold)}${PRIMES.test(mark) ? upper + lower : lower + upper}`;
}

function limits(base: MathNode | undefined, under: MathNode | undefined, over: MathNode | undefined, bold: boolean): string {
  const inner = core(base);
  const overMark = over ? plainText(over).trim() : '';
  const underMark = under ? plainText(under).trim() : '';
  if (over && !under && overMark in OVER) {
    const wide = Array.from(base ? plainText(base).trim() : '').length > 1;
    return `\\${OVER[overMark][wide ? 1 : 0]}${group(base, bold)}`;
  }
  if (over && !under && overMark === '⏞') {
    return `\\overbrace${group(base, bold)}`;
  }
  if (under && !over && underMark === '⏟') {
    return `\\underbrace${group(base, bold)}`;
  }
  if (under && !over && /^[_\u0332\u203e\u2015\u00af]$/.test(underMark)) {
    return `\\underline${group(base, bold)}`;
  }
  const code = base ? row([base], bold) : '';
  const lower = under ? `_${group(under, bold)}` : '';
  const upper = over ? `^${group(over, bold)}` : '';
  const isBrace = (inner?.name === 'mover' || inner?.name === 'munder') && /^\\(?:over|under)brace/.test(code);
  if (isBrace || (inner?.name === 'mo' && inner.text.trim() in LARGE)) {
    return `${code}${lower}${upper}`;
  }
  if (/^\\(?:lim|limsup|liminf|max|min|sup|inf|det|gcd)$/.test(code)) {
    return `${code}${lower}${upper}`;
  }
  const stacked = over ? `\\overset${group(over, bold)}{${code}}` : code;
  return under ? `\\underset${group(under, bold)}{${stacked}}` : stacked;
}

function multiscripts(node: MathNode, bold: boolean): string {
  const [base, ...rest] = node.children;
  const split = rest.findIndex(child => child.name === 'mprescripts');
  const after = split < 0 ? rest : rest.slice(0, split);
  const before = split < 0 ? [] : rest.slice(split + 1);
  const script = (child: MathNode | undefined, mark: string) => (child && child.name !== 'none' ? `${mark}${group(child, bold)}` : '');
  const prefix = `${script(before[0], '_')}${script(before[1], '^')}`;
  return `${prefix ? `{}${prefix}` : ''}${baseOf(base, bold)}${script(after[0], '_')}${script(after[1], '^')}`;
}

function rows(node: MathNode, bold: boolean): string[][] {
  return node.children
    .filter(line => line.name === 'mtr' || line.name === 'mlabeledtr')
    .map(line => line.children.filter(cell => cell.name === 'mtd').map(cell => row(cell.children, bold)));
}

const environment = (name: string, cells: string[][], columns = '') =>
  `\\begin{${name}}${columns} ${cells.map(line => line.join(' & ')).join(' \\\\ ')} \\end{${name}}`;

function table(node: MathNode, bold: boolean): string {
  const cells = rows(node, bold);
  const width = Math.max(1, ...cells.map(line => line.length));
  const first = node.children.find(line => line.name === 'mtr')?.children.filter(cell => cell.name === 'mtd') ?? [];
  const shared = (node.attributes.columnalign ?? '').split(/\s+/);
  const sides = Array.from({ length: width }, (_, index) => {
    const cell = first[index];
    const align = /tml-(left|right)/.exec(cell?.attributes.class ?? '')?.[1] ?? cell?.attributes.columnalign ?? shared[index] ?? '';
    return align === 'left' ? 'l' : align === 'right' ? 'r' : 'c';
  }).join('');
  if (/^(?:rl)+$/.test(sides)) {
    return environment('aligned', cells);
  }
  return /^c+$/.test(sides) ? environment('matrix', cells) : environment('array', cells, `{${sides}}`);
}
