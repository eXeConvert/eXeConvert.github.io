// A LyX document is turned into LaTeX and imported as such (ADR 0010).
// Synthetic fixtures, no external files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync, zipSync, unzipSync } from 'fflate';

const run = promisify(execFile);
const cli = resolve(import.meta.dirname, '../dist/cli/cli/execonvert.js');
const call = (args, cwd) => run(process.execPath, [cli, ...args], {
  cwd, timeout: 120000, env: { ...process.env, EXECONVERT_NO_UPDATE_CHECK: '1' },
});
const enc = value => new TextEncoder().encode(value);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

const layout = (name, ...lines) => ['\\begin_layout ' + name, ...lines, '\\end_layout', ''].join('\n');
const inset = (name, ...lines) => ['', '\\begin_inset ' + name, ...lines, '\\end_inset', '', ''].join('\n');
const plain = (...lines) => layout('Plain Layout', ...lines);
const deeper = (...lines) => ['\\begin_deeper', ...lines, '\\end_deeper'].join('\n');
const cell = (text, attributes = '') => [
  `<cell alignment="center"${attributes}>`, '\\begin_inset Text', '', plain(text), '\\end_inset', '</cell>',
].join('\n');
const lyx = (body, language = 'spanish') => `#LyX 2.3 created this file. For more info see http://www.lyx.org/
\\lyxformat 544
\\begin_document
\\begin_header
\\textclass article
\\begin_preamble
\\newcommand{\\RR}{\\mathbb{R}}
\\end_preamble
\\begin_modules
theorems-ams
\\end_modules
\\language ${language}
\\quotes_style french
\\branch Soluciones
\\selected 0
\\end_branch
\\branch Pistas
\\selected 1
\\end_branch
\\end_header

\\begin_body

${body}

\\end_body
\\end_document
`;

async function withDir(body) {
  const dir = await mkdtemp(join(tmpdir(), 'execonvert-lyx-'));
  try {
    await body(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function readProject(path) {
  const entries = unzipSync(new Uint8Array(await readFile(path)));
  const content = new TextDecoder().decode(entries['content.xml']);
  const names = tag => [...content.matchAll(new RegExp(`<${tag}>([^<]*)`, 'g'))].map(match => match[1]);
  return {
    title: /pp_title<\/key><value>([^<]*)/.exec(content)[1],
    names: [...names('pageName'), ...names('blockName')],
    html: [...content.matchAll(/<htmlView><!\[CDATA\[([\s\S]*?)\]\]><\/htmlView>/g)]
      .map(match => match[1].replace(/\s+/g, ' ').trim()).join('\n'),
    images: Object.keys(entries).filter(name => /^content\/resources\/.*\.png$/.test(name)).length,
  };
}

async function importLyx(source, language) {
  let project;
  await withDir(async dir => {
    await writeFile(join(dir, 'tema.lyx'), typeof source === 'string' ? lyx(source, language) : source);
    const { stdout } = await call(['tema.lyx', 'tema.elpx', '--json'], dir);
    assert.deepEqual(JSON.parse(stdout).unrecognized, []);
    project = await readProject(join(dir, 'tema.elpx'));
  });
  return project;
}

function includesAll(html, expected) {
  for (const piece of expected) {
    assert.ok(html.includes(piece), `missing ${piece} in ${html}`);
  }
}

test('structure, text and formulas', async () => {
  const project = await importLyx([
    layout('Title', 'Números complejos'),
    layout('Author', 'Alguien'),
    layout('Section', 'Forma binómica'),
    layout('Standard',
      'Son ', '\\series bold', 'muy', '\\series default', ' útiles: 100 % & 3_4 {a} $5 #1 -- C:', '\\backslash', 'x <y>.',
      inset('Formula $z\\in\\RR$'), ' y ', inset('Quotes fld'), 'cita', inset('Quotes frd'), ', Archivo\\SpecialChar menuseparator', 'Abrir',
      inset('Foot', 'status collapsed', '', plain('Al pie.'))),
    layout('Standard', inset('Formula \\[', 'z=a+bi', '', '\\]')),
  ].join('\n'));
  assert.equal(project.title, 'Números complejos');
  assert.ok(project.names.includes('Forma binómica'));
  includesAll(project.html, [
    'Son <strong>muy</strong> útiles: 100 % &amp; 3_4 {a} $5 #1 -- C:\\x &lt;y&gt;.',
    '\\(z\\in\\mathbb{R}\\)', '«cita»', 'Archivo▷Abrir', 'Al pie.', '\\[z=a+bi\\]',
  ]);
  assert.doesNotMatch(project.html, /Alguien|SpecialChar/);
});

test('lists with nested content, theorems with their name, and boxes', async () => {
  const separator = layout('Standard', inset('Separator plain'));
  const project = await importLyx([
    layout('Itemize', 'Uno'),
    deeper(layout('Enumerate', 'Dentro'), layout('Enumerate', '[corchete]')),
    layout('Itemize', 'Dos'),
    layout('Description', 'Módulo', inset('space ~'), 'real distancia al origen'),
    layout('Example*', 'Primero.'),
    layout('Example*', 'Sigue.'),
    separator,
    layout('Example*', 'Otro.'),
    layout('Theorem', inset('Argument 1', 'status open', '', plain('De Moivre')), 'Vale.'),
    layout('Standard', inset('Box Boxed', 'has_inner_box 1', 'status open', '', plain('Unidad.'), plain('Imaginaria.'))),
    layout('LyX-Code', 'a  = {1}'),
    layout('LyX-Code', 'b'),
  ].join('\n'));
  includesAll(project.html, [
    '<strong>Ejemplo.</strong> Primero.', '<strong>Ejemplo.</strong> Otro.',
    'Teorema 1', 'De Moivre', '<div class="exe-block-info"><p>Unidad.</p> <p>Imaginaria.</p></div>',
  ]);
  assert.match(project.html, /<ul> ?<li>(?:<p>)?Uno.*?<ol> ?<li>(?:<p>)?Dentro.*?\[corchete\].*?<\/ol>.*?Dos.*?<\/ul>/);
  assert.match(project.html, /<strong>Módulo.real<\/strong>.{0,12}distancia al origen/);
  assert.match(project.html, /<pre>(?:<code>)?a = \{1\} b/);
  assert.equal(project.html.match(/<strong>Ejemplo\.<\/strong>/g).length, 2, 'one environment for each group');
});

test('theorem names follow the language of the document', async () => {
  const body = layout('Exercise*', 'U.');
  includesAll((await importLyx(body, 'catalan')).html, ['<strong>Exercici.</strong>']);
  includesAll((await importLyx(body, 'english')).html, ['<strong>Exercise.</strong>']);
});

test('notes and inactive branches stay out', async () => {
  const branch = (name, text, inverted = 0) => inset(`Branch ${name}`, `inverted ${inverted}`, 'status open', '', plain(text));
  const { html } = await importLyx([
    layout('Standard', 'Texto', inset('Note Note', 'status open', '', plain('Privado')), '.'),
    layout('Standard', branch('Soluciones', 'Oculto'), branch('Pistas', 'Visible'), branch('Soluciones', 'Aviso', 1)),
  ].join('\n'));
  includesAll(html, ['Texto.', 'Visible', 'Aviso']);
  assert.doesNotMatch(html, /Privado|Oculto/);
});

const FIGURE = layout('Standard', inset('Float figure', 'wide false', 'status open', '',
  plain(inset('Graphics', '\tfilename ../images/plano complejo.png', '\twidth 8cm')),
  plain(inset('Caption Standard', '', plain('El plano', inset('CommandInset label', 'LatexCommand label', 'name "fig:plano"'))))));
const TABLE = layout('Standard', inset('Tabular',
  '<lyxtabular version="3" rows="2" columns="2">', '<features tabularvalignment="middle">',
  '<column alignment="center">', '<column alignment="center">',
  '<row>', cell('Ancha', ' multicolumn="1"'), cell('', ' multicolumn="2"'), '</row>',
  '<row>', cell('a & b'), cell('c'), '</row>', '</lyxtabular>'));
const CHAPTER = lyx([layout('Section', 'Capítulo'), layout('Example*', 'Hijo.')].join('\n'));
const MAIN = lyx([
  FIGURE, TABLE,
  layout('Standard', 'Ver ', inset('CommandInset ref', 'LatexCommand ref', 'reference "fig:plano"'), ' y ',
    inset('CommandInset href', 'LatexCommand href', 'name "la web"', 'target "https://example.org/a_b#c"'), '.'),
  layout('Standard', inset('CommandInset include', 'LatexCommand input', 'filename "hijo.lyx"')),
].join('\n'));

function checkProject(project) {
  includesAll(project.html, ['El plano', 'Ver 1 y', 'href="https://example.org/a_b#c"', 'a &amp; b', '<strong>Ejemplo.</strong> Hijo.']);
  assert.match(project.html, /<tr><td>Ancha<\/td><td><\/td><\/tr>/);
  assert.ok(project.names.includes('Capítulo'));
  assert.equal(project.images, 1);
}

test('images, tables, references and child documents, from a folder', async () => {
  await withDir(async dir => {
    await mkdir(join(dir, 'tema'));
    await mkdir(join(dir, 'images'));
    await writeFile(join(dir, 'tema/tema.lyx'), MAIN);
    await writeFile(join(dir, 'tema/hijo.lyx'), CHAPTER);
    await writeFile(join(dir, 'images/plano complejo.png'), PNG);
    await call(['tema/tema.lyx', 'tema.elpx'], dir);
    checkProject(await readProject(join(dir, 'tema.elpx')));
  });
});

test('a .zip with a LyX project opens the document that includes the others', async () => {
  await withDir(async dir => {
    await writeFile(join(dir, 'tema.zip'), zipSync({
      'tema/hijo.lyx': enc(CHAPTER), 'tema/tema.lyx': enc(MAIN), 'tema/suelto.tex': enc('Fragmento'), 'images/plano complejo.png': PNG,
    }));
    await call(['tema.zip', 'tema.elpx'], dir);
    checkProject(await readProject(join(dir, 'tema.elpx')));
  });
});

test('the details of the authors go with them, but a CV keeps its own', async () => {
  const details = [layout('Author Email', 'yo@example.org'), layout('Affiliation', 'Mi facultad'), layout('Standard', 'Texto.')];
  const article = await importLyx([layout('Title', 'T'), layout('Author', 'Alguien'), ...details].join('\n'));
  includesAll(article.html, ['Texto.']);
  assert.doesNotMatch(article.html, /Alguien|example\.org|facultad/);
  includesAll((await importLyx(details.join('\n'))).html, ['yo@example.org', 'Mi facultad']);
});

const picture = path => layout('Standard', inset('Graphics', `\tfilename ${path}`));

test('an image is found without the leading folders of its path, and what is missing is told', async () => {
  const source = enc(lyx(['Informe/graficos/a.png', 'C:/Users/yo/otra/b.png', 'no-esta.png', 'dibujo.eps'].map(picture).join('\n')));
  const missingImages = ['no-esta.png', 'dibujo.eps'];
  await withDir(async dir => {
    await mkdir(join(dir, 'graficos'));
    await writeFile(join(dir, 'tema.lyx'), source);
    await writeFile(join(dir, 'graficos/a.png'), PNG);
    await writeFile(join(dir, 'b.png'), Uint8Array.from([...PNG, 5]));
    const { stdout } = await call(['tema.lyx', 'tema.elpx', '--json'], dir);
    assert.deepEqual(JSON.parse(stdout).missingImages, missingImages);
    assert.equal((await readProject(join(dir, 'tema.elpx'))).images, 2);
    const { stderr } = await call(['tema.lyx', 'tema.elpx'], dir);
    assert.match(stderr, /no-esta\.png, dibujo\.eps/);

    // In a .zip, the name is enough, unless two images share it.
    await writeFile(join(dir, 'z.zip'), zipSync({
      'doc/tema.lyx': source, 'fotos/A.png': PNG, 'fotos/b.png': PNG, 'mas/b.png': Uint8Array.from([...PNG, 5]),
    }));
    const zipped = JSON.parse((await call(['z.zip', 'z.elpx', '--json'], dir)).stdout);
    assert.deepEqual(zipped.missingImages, ['C:/Users/yo/otra/b.png', ...missingImages]);
    assert.equal((await readProject(join(dir, 'z.elpx'))).images, 1);
  });
});

test('a compressed .lyx is read, and one too old is explained', async () => {
  includesAll((await importLyx(gzipSync(enc(lyx(layout('Standard', 'Comprimido.')))))).html, ['Comprimido.']);
  await withDir(async dir => {
    await writeFile(join(dir, 'viejo.lyx'), '#LyX 1.1 created this file.\n\\layout Standard\n\nTexto\n');
    await assert.rejects(call(['viejo.lyx', 'viejo.elpx'], dir), /demasiado antigua/);
  });
});
