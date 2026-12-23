// The interactive activities as exercises to do on paper (ADR 0016). Their
// questions are in the data of the iDevice, often scrambled, and not in its HTML.
// eXeLearning already turns them into exercises to print them, without the
// answers: its own code does it here, and this module only puts the result in
// the plain HTML the exports understand.
import { EXELEARNING_BASE_PATH, loadScript, resolvePublicUrl } from './exe-bundles.js';

export interface ActivitySource {
  type: string;
  html: string;
  /** The jsonProperties of the iDevice, as they are in the project. */
  json: string;
}

export interface PrintedActivity {
  /** The exercise, or null when the HTML of the iDevice is what there is. */
  html: string | null;
  /** Some or all of its content cannot go to a document. */
  incomplete: boolean;
}

interface WorksheetOptions {
  labels: Record<string, string>;
  random: () => number;
}

interface WorksheetExporter {
  buildModel(options: WorksheetOptions): Promise<{ unsupported: Array<{ pageTitle: string; reason: string }> }>;
  generate(options: WorksheetOptions): Promise<{ success: boolean; html?: string }>;
}

type WindowWithExporters = Window & {
  SharedExporters?: { WorksheetExporter?: new (document: unknown, assets: null) => WorksheetExporter };
};

/** Without a printed form in eXeLearning, and with content that only shows while playing. */
const ONLY_ON_SCREEN = new Set(['trivial', 'map', 'puzzle', 'interactive-video', 'quick-questions-video']);

/** Nothing to look for in these: not loading 700 kB of script for a project that only has text. */
const PLAIN_TYPES = new Set(['', 'text', 'markdown-text', 'FreeTextIdevice']);

const LABELS: Record<string, Record<string, string>> = {
  es: { across: 'Horizontales', down: 'Verticales', operation: 'Operación', result: 'Resultado', before: 'Antes', after: 'Después' },
  ca: { across: 'Horitzontals', down: 'Verticals', operation: 'Operació', result: 'Resultat', before: 'Abans', after: 'Després' },
  en: { across: 'Across', down: 'Down', operation: 'Operation', result: 'Result', before: 'Before', after: 'After' },
};

const BLANK = '……………';
const BOX = '☐';
const LETTER = '□';

export async function printActivities(sources: ActivitySource[], language: string): Promise<PrintedActivity[]> {
  const untouched = (): PrintedActivity[] => sources.map(() => ({ html: null, incomplete: false }));
  if (sources.every(source => PLAIN_TYPES.has(source.type))) {
    return untouched();
  }
  await loadScript(resolvePublicUrl(`${EXELEARNING_BASE_PATH}/exporters.bundle.js`));
  const Exporter = (window as WindowWithExporters).SharedExporters?.WorksheetExporter;
  if (!Exporter) {
    throw new Error('No se han podido cargar los bundles de eXeLearning.');
  }

  // A page for each iDevice, titled with its number, to know which is which.
  const pages = sources.map((source, index) => ({
    id: `p${index}`,
    title: String(index),
    parentId: null,
    order: index,
    properties: {},
    blocks: [{
      id: `b${index}`,
      name: '',
      order: 0,
      properties: {},
      components: [{ id: `c${index}`, type: source.type, order: 0, content: source.html, properties: parseProperties(source.json) }],
    }],
  }));
  const exporter = new Exporter({ getMetadata: () => ({ title: '', language }), getNavigation: () => pages }, null);
  const labels = LABELS[language.slice(0, 2)] ?? (/^(?:gl|eu)/.test(language) ? LABELS.es : LABELS.en);

  const { unsupported } = await exporter.buildModel({ labels, random: seededRandom() });
  const { html } = await exporter.generate({ labels, random: seededRandom() });
  const printed = new Map<string, string>();
  const sheet = new DOMParser().parseFromString(html ?? '', 'text/html');
  for (const section of Array.from(sheet.querySelectorAll('section.worksheet-page'))) {
    const activity = section.querySelector('article.worksheet-activity');
    if (activity) {
      simplify(activity);
      printed.set(section.querySelector('.worksheet-page-title')?.textContent?.trim() ?? '', activity.innerHTML);
    }
  }
  return sources.map((source, index) => ({
    html: printed.get(String(index)) ?? null,
    incomplete:
      ONLY_ON_SCREEN.has(source.type) ||
      unsupported.some(entry => entry.pageTitle === String(index) && entry.reason !== 'not-printable'),
  }));
}

function parseProperties(json: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(json);
    if (value && typeof value === 'object') {
      // A document has room for all the questions, not only the share of them each game asks.
      return { ...value, percentageQuestions: 100 };
    }
  } catch {
    // The activity will be reported as one that could not be read.
  }
  return {};
}

/** Cards and hints are shuffled, but the same way each time the project is converted. */
function seededRandom(): () => number {
  let state = 20261223;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** The sheet draws boxes, grids and columns with CSS, which no document keeps: they become text and tables. */
function simplify(root: Element): void {
  const all = (selector: string) => Array.from(root.querySelectorAll(selector));
  const text = (element: Element, value: string) => element.replaceWith(root.ownerDocument.createTextNode(value));

  // Its CSS also keeps the pictures small; `data-max-width` tells it to the .docx and the .odt.
  for (const image of all('img')) {
    const most = image.closest('.worksheet-match, .worksheet-media-option, .worksheet-card') ? 130 : 240;
    image.setAttribute('data-max-width', String(most));
    image.setAttribute('style', `max-width:${most}px;height:auto`);
  }
  all('.worksheet-ring, .worksheet-card-band, .worksheet-rubric-mark').forEach(element => element.remove());
  all('.worksheet-option-box, .worksheet-media-option-box').forEach(element => text(element, `${BOX} `));
  all('.worksheet-gap').forEach(element => text(element, BLANK));
  all('.worksheet-option-line, .worksheet-line').forEach(element => text(element, ` ${BLANK} `));
  all('.worksheet-writing-space').forEach(element => element.replaceWith(paragraph(root, BLANK)));
  // The box of a checklist and its text are two blocks side by side.
  for (const item of all('li')) {
    if (item.querySelector('.worksheet-checklist-text')) {
      Array.from(item.querySelectorAll('div')).forEach(block => block.replaceWith(...Array.from(block.childNodes)));
    }
  }
  // What the sheet sets apart with margins would run together.
  const spaceAfter = '.worksheet-clue-label, .worksheet-checklist-text, .worksheet-prompt > strong:first-child';
  all(spaceAfter).forEach(element => element.after(root.ownerDocument.createTextNode(' ')));
  all('.worksheet-card img, .worksheet-media-option img').forEach(element => element.after(root.ownerDocument.createElement('br')));
  all('.worksheet-checklist-state').forEach(element => element.before(root.ownerDocument.createTextNode(` ${BOX} `)));

  for (const boxes of all('.worksheet-boxes')) {
    const words = Array.from(boxes.querySelectorAll('.worksheet-box-group')).map(group =>
      Array.from(group.querySelectorAll('.worksheet-box')).map(box => box.textContent?.trim() || LETTER).join(' '));
    boxes.replaceWith(paragraph(root, words.join('   ')));
  }
  for (const grid of all('.worksheet-grid')) {
    grid.replaceWith(gridTable(root, grid, cell =>
      cell.classList.contains('worksheet-grid-gap') ? '' : `${cell.textContent?.trim() ?? ''}${LETTER}`));
  }
  for (const grid of all('.worksheet-word-grid')) {
    grid.replaceWith(gridTable(root, grid, cell => cell.textContent?.trim() ?? ''));
  }
  for (const card of all('.worksheet-element-card')) {
    const values = Array.from(card.querySelectorAll('span'))
      .filter(span => !span.querySelector('span'))
      .map(span => span.textContent?.trim() || BLANK);
    // The gap is just not there when it is the name that is asked for.
    card.textContent = (values.includes(BLANK) ? values : [...values, BLANK]).join(' · ');
  }
  for (const match of all('.worksheet-match')) {
    const headings = Array.from(match.parentElement?.querySelectorAll('.worksheet-column-heading') ?? []);
    const columns = Array.from(match.children).map(list => Array.from(list.children).map(item => item.innerHTML));
    const rows = Array.from({ length: Math.max(0, ...columns.map(column => column.length)) }, (_, row) =>
      columns.map(column => column[row] ?? ''));
    if (headings.length > 0) {
      rows.unshift(headings.map(heading => `<strong>${heading.innerHTML}</strong>`));
      headings[0].parentElement?.remove();
    }
    match.replaceWith(table(root, rows));
  }
}

function paragraph(root: Element, content: string): Element {
  const element = root.ownerDocument.createElement('p');
  element.textContent = content;
  return element;
}

function gridTable(root: Element, grid: Element, read: (cell: Element) => string): Element {
  const columns = Number(/repeat\((\d+)/.exec(grid.getAttribute('style') ?? '')?.[1]) || grid.children.length;
  const cells = Array.from(grid.children).map(read);
  const rows: string[][] = [];
  for (let index = 0; index < cells.length; index += columns) {
    rows.push(cells.slice(index, index + columns));
  }
  return table(root, rows);
}

function table(root: Element, rows: string[][]): Element {
  const element = root.ownerDocument.createElement('table');
  element.innerHTML = `<tbody>${rows
    .map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`)
    .join('')}</tbody>`;
  return element;
}
