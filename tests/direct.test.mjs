// Any input goes straight to any output through an .elpx in between (ADR 0012).
// The titles the importer makes up stay in the .elpx and out of the document.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';

const run = promisify(execFile);
const cli = resolve(import.meta.dirname, '../dist/cli/cli/execonvert.js');
const call = (args, cwd) => run(process.execPath, [cli, ...args], {
  cwd, timeout: 120000, env: { ...process.env, EXECONVERT_NO_UPDATE_CHECK: '1' },
});

const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const MARKDOWN = `Antes del primer título.\n\n# Tema uno\n\nHola $x^2$.\n\n![Punto](data:image/png;base64,${PIXEL})\n\n## Apartado\n\nFinal.\n`;
const HTML = '<!doctype html><title>Mi web</title><p>Antes del primer título.</p><h1>Tema uno</h1><p>Hola.</p><h2>Apartado</h2><p>Final.</p>';
const LATEX = '\\documentclass{article}\\begin{document}Antes del primer título.\n\\section{Tema uno}\nHola $x^2$.\n\\subsection{Apartado}\nFinal.\n\\end{document}';

async function withDir(body) {
  const dir = await mkdtemp(join(tmpdir(), 'execonvert-direct-'));
  try {
    await writeFile(join(dir, 'notas.md'), MARKDOWN);
    await writeFile(join(dir, 'web.html'), HTML);
    await writeFile(join(dir, 'tema.tex'), LATEX);
    await body(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
const headings = markdown => markdown.split('\n').filter(line => /^(#|\*\*)/.test(line));
const documentXml = async path => strFromU8(unzipSync(await readFile(path))['word/document.xml']);

test('the document carries its own titles and none made up', { concurrency: true }, () => withDir(async dir => {
  await Promise.all([
    call(['tema.tex', 'tema.md'], dir),
    call(['web.html', 'web.md'], dir),
    call(['notas.md', 'notas.docx'], dir),
  ]);
  const tema = await readFile(join(dir, 'tema.md'), 'utf8');
  assert.deepEqual(headings(tema), ['# Tema uno', '## Apartado']);
  assert.ok(tema.startsWith('Antes del primer título.'));
  // The title of a web page is its own, and it is said only once.
  assert.deepEqual(headings(await readFile(join(dir, 'web.md'), 'utf8')), ['**Mi web**', '# Tema uno', '## Apartado']);

  const xml = await documentXml(join(dir, 'notas.docx'));
  assert.match(xml, /Tema uno/);
  assert.match(xml, /<m:oMath/);
  assert.doesNotMatch(xml, /Página 1|Contenido|>notas</);

  await call(['notas.docx', 'vuelta.md'], dir);
  assert.deepEqual(headings(await readFile(join(dir, 'vuelta.md'), 'utf8')), ['# Tema uno', '## Apartado']);
}));

test('the .elpx keeps the titles eXeLearning needs, and so does what comes out of it', () => withDir(async dir => {
  await call(['notas.md', 'notas.elpx'], dir);
  await call(['notas.elpx', 'salida.md'], dir);
  const lines = headings(await readFile(join(dir, 'salida.md'), 'utf8'));
  assert.ok(lines.includes('# Página 1') && lines.includes('## Contenido'), lines.join(' | '));
}));

test('a title written by the author is kept even if it reads like a made up one', () => withDir(async dir => {
  await writeFile(join(dir, 'autor.md'), '# Página 1\n\nUno.\n\n## Contenido\n\nDos.\n');
  await call(['autor.md', 'autor.docx'], dir);
  const xml = await documentXml(join(dir, 'autor.docx'));
  assert.match(xml, /Página 1/);
  assert.match(xml, /Contenido/);
}));

test('images reach Markdown only with --images', () => withDir(async dir => {
  await call(['notas.md', 'notas.docx'], dir);
  await Promise.all([call(['notas.docx', 'sin.md'], dir), call(['notas.docx', 'con.md', '--images'], dir)]);
  assert.doesNotMatch(await readFile(join(dir, 'sin.md'), 'utf8'), /data:image/);
  assert.match(await readFile(join(dir, 'con.md'), 'utf8'), /data:image/);
}));

test('the same format in and out, or an output that is only read, is refused', () => withDir(async dir => {
  const failure = args => call([...args, '--lang', 'es'], dir).then(() => assert.fail('it should fail'), error => error.stderr);
  const [same, unsupported] = await Promise.all([failure(['notas.md', 'otra.md']), failure(['notas.md', 'notas.tex'])]);
  assert.match(same, /mismo formato que el de entrada/);
  assert.match(unsupported, /Conversión no compatible/);
}));

test('a batch takes any mix of formats', () => withDir(async dir => {
  const { stdout, stderr } = await call(['notas.md', 'tema.tex', '--to', 'docx', '--lang', 'es'], dir);
  assert.match(stdout, /2/);
  assert.match(stderr, /\[2\/2\] tema\.tex/);
  await Promise.all(['notas.docx', 'tema.docx'].map(name => readFile(join(dir, name))));
}));

// Composing a PDF needs the browser, which the CLI jobs do not download.
test('to PDF', { skip: !process.env.EXECONVERT_TEST_PDF }, () => withDir(async dir => {
  const { stdout } = await call(['tema.tex', 'tema.pdf', '--json'], dir);
  const result = JSON.parse(stdout);
  assert.equal(result.outputFormat, 'pdf');
  assert.deepEqual(result.missingImages, []);
  assert.equal(strFromU8((await readFile(join(dir, 'tema.pdf'))).subarray(0, 5)), '%PDF-');
}));
