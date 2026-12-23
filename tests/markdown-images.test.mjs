import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const run = promisify(execFile);
const cli = resolve(import.meta.dirname, '../bin/execonvert.js');
const svg = strToU8('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><circle cx="4" cy="4" r="3"/></svg>');
const source = '# Uno\n\nHola ![dibujo](img/el%20dibujo.svg) y ![falta](no.png). $x^2$ ![red](https://example.org/a.png)\n';

async function convert(input, output) {
  const { stderr } = await run(process.execPath, [cli, input, output], { env: { ...process.env, EXECONVERT_NO_UPDATE_CHECK: '1' }, timeout: 60000 });
  const entries = unzipSync(new Uint8Array(await readFile(output)));
  return { stderr, content: strFromU8(entries['content.xml']), images: Object.keys(entries).filter(name => /^content\/resources\/.*\.svg$/.test(name)) };
}

test('the images of a Markdown document are included, from its folder and from a .zip', async t => {
  const work = await mkdtemp(join(tmpdir(), 'execonvert-md-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  await mkdir(join(work, 'img'));
  await writeFile(join(work, 'img/el dibujo.svg'), svg);
  await writeFile(join(work, 'tema.md'), source);
  await writeFile(join(work, 'tema.zip'), zipSync({ 'c/tema.md': strToU8(source), 'c/img/el dibujo.svg': svg }));
  // The images of a note-taking program, in a folder the document does not name.
  await writeFile(join(work, 'notas.zip'), zipSync({ 'tema.md': strToU8(source), 'adjuntos/el dibujo.svg': svg, 'zeta.md': strToU8('# Otra') }));
  const results = await Promise.all(['tema.md', 'tema.zip', 'notas.zip'].map((name, index) => convert(join(work, name), join(work, `${index}.elpx`))));
  for (const { stderr, content, images } of results) {
    assert.equal(images.length, 1);
    assert.match(content, /\[falta\]/);
    assert.match(content, /https:\/\/example\.org\/a\.png/);
    assert.match(content, /\\\(x\^2\\\)/);
    assert.match(stderr, /no\.png/);
    assert.doesNotMatch(stderr, /dibujo\.svg/);
  }
  assert.match(results[2].stderr, /zeta\.md/);
});

test('Markdown is exported to a .zip with its images, which can be opened again', async t => {
  const work = await mkdtemp(join(tmpdir(), 'execonvert-md-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  const env = { env: { ...process.env, EXECONVERT_NO_UPDATE_CHECK: '1' }, timeout: 60000 };
  const text = '# Uno\n\n![a](d.svg) ![b](d.svg)\n\n| x | y |\n|---|---|\n| ![c](e.svg) | z |\n';
  const other = strToU8(strFromU8(svg).replace('r="3"', 'r="2"'));
  await writeFile(join(work, 'tema.zip'), zipSync({ 'tema.md': strToU8(text), 'd.svg': svg, 'e.svg': other }));
  await convert(join(work, 'tema.zip'), join(work, 'tema.elpx'));
  await run(process.execPath, [cli, join(work, 'tema.elpx'), join(work, 'salida.zip')], env);
  const entries = unzipSync(new Uint8Array(await readFile(join(work, 'salida.zip'))));
  const names = Object.keys(entries).sort();
  // The same image twice is one file.
  assert.equal(names.length, 3);
  const markdown = strFromU8(entries['tema.md']);
  const paths = [...markdown.matchAll(/!\[(\w)\]\(([^)]+)\)/g)].map(match => [match[1], match[2]]);
  assert.deepEqual(paths.map(([alt]) => alt), ['a', 'b', 'c']);
  assert.equal(paths[0][1], paths[1][1]);
  assert.match(strFromU8(entries[paths[0][1]]), /r="3"/);
  assert.match(strFromU8(entries[paths[2][1]]), /r="2"/);
  const again = await convert(join(work, 'salida.zip'), join(work, 'otra.elpx'));
  assert.equal(again.images.length, 2);
  await assert.rejects(run(process.execPath, [cli, join(work, 'salida.zip'), join(work, 'salida.zip')], env));
});
