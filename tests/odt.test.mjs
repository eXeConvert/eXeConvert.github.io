// .odt in and out, formulas included (ADR 0013).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const run = promisify(execFile);
const cli = resolve(import.meta.dirname, '../dist/cli/cli/execonvert.js');
const call = (args, cwd) => run(process.execPath, [cli, ...args], {
  cwd, timeout: 120000, env: { ...process.env, EXECONVERT_NO_UPDATE_CHECK: '1', LANG: 'es_ES.UTF-8' },
});

async function withDir(body) {
  const dir = await mkdtemp(join(tmpdir(), 'execonvert-odt-'));
  try {
    await body(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const HTML = `<!doctype html><title>Repaso</title><h1>Tema</h1>
<p>Texto con <strong>negrita</strong>, <em>cursiva</em>, H<sub>2</sub>O y <a href="https://example.org/?a=1&amp;b=2">enlace</a>.</p>
<p>Sea \\(x &lt; \\frac{1}{2}\\). Entonces \\[\\begin{array}{rcl}a&amp;=&amp;b \\\\ c&amp;=&amp;d\\end{array}\\]. Fin.</p>
<p>Error: \\(\\noexiste{x}\\).</p>
<ul><li>uno<ol><li>dentro</li></ol></li><li>\\(\\sqrt{2}\\)</li></ul>
<table><tr><th>A</th><th>B</th></tr><tr><td colspan="2">Junta</td></tr><tr><td>1</td><td>\\(\\mathbb{R}\\)</td></tr></table>
<pre>a  = 1
  b</pre>
<img alt="Punto" src="data:image/png;base64,${PIXEL}">`;

test('a document goes to .odt with its formulas and comes back', () => withDir(async dir => {
  await writeFile(join(dir, 'a.html'), HTML);
  await call(['a.html', 'a.odt'], dir);
  const data = await readFile(join(dir, 'a.odt'));
  // The type of the file is read at its very beginning.
  assert.equal(data.subarray(30, 77).toString('latin1'), 'mimetypeapplication/vnd.oasis.opendocument.text');
  const parts = unzipSync(data);
  const xml = strFromU8(parts['content.xml']);
  assert.match(xml, /<text:h [^>]*text:outline-level="1">Tema</);
  assert.match(xml, /<text:span text:style-name="bold">negrita</);
  assert.match(xml, /xlink:href="https:\/\/example\.org\/\?a=1&amp;b=2"/);
  assert.match(xml, /table:number-columns-spanned="2"/);
  assert.match(xml, /a <text:s text:c="1"\/>= 1/);
  assert.match(xml, /\\\(\\noexiste\{x\}\\\)/);
  assert.ok(parts['Pictures/image1.png']);

  const formulas = Object.keys(parts).filter(name => /^Object \d+\/content\.xml$/.test(name)).map(name => strFromU8(parts[name]));
  assert.equal(formulas.length, 4);
  const starMath = formulas.map(code => /StarMath 5\.0">([^<]*)</.exec(code)[1]);
  assert.match(starMath[0], /x &lt; \{\{1\} over \{2\}\}/);
  assert.match(starMath[1], /matrix \{alignr \{a\} # \{\{\} = \{\}\} # alignl \{b\} ##/);
  assert.match(starMath[3], /setR.*\{\}$/);
  for (const name of ['content.xml', 'Object 1/', 'Object 4/content.xml', 'Pictures/image1.png']) {
    assert.ok(strFromU8(parts['META-INF/manifest.xml']).includes(`manifest:full-path="${name}"`), name);
  }

  await call(['a.odt', 'b.md'], dir);
  const markdown = await readFile(join(dir, 'b.md'), 'utf8');
  assert.equal(markdown.match(/Repaso/g).length, 1);
  assert.match(markdown, /# Tema/);
  assert.match(markdown, /Entonces\n\n\\+\[/);
  assert.match(markdown, /\*\*negrita\*\*/);
  assert.match(markdown, /frac\{1\}\{2\}/);
  assert.match(markdown, /begin\{array\}\{rcl\}a&=&b/);
  assert.match(markdown, /\| A \| B \|\n\| --- \| --- \|\n\| Junta \|  \|/);
}));

const MATH = body => `<?xml version="1.0"?><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics>${body}<annotation encoding="StarMath 5.0">x</annotation></semantics></math>`;
const frame = name => `<draw:frame text:anchor-type="as-char"><draw:object xlink:href="./${name}"/><draw:image xlink:href="./ObjectReplacements/${name}"/></draw:frame>`;
const BODY = `<text:tracked-changes><text:changed-region><text:deletion><text:p>Borrado</text:p></text:deletion></text:changed-region></text:tracked-changes>
<text:table-of-content><text:index-body><text:p>Índice viejo</text:p></text:index-body></text:table-of-content>
<text:p text:style-name="P1">Capítulo</text:p>
<text:p>Una <text:span text:style-name="T1">fuerte</text:span><text:note><text:note-citation>1</text:note-citation><text:note-body><text:p>Al pie.</text:p></text:note-body></text:note> palabra<office:annotation><text:p>Comentario</text:p></office:annotation>.</text:p>
<text:p>${frame('Object 1')}</text:p>
<text:list text:style-name="L1"><text:list-item><text:p>${frame('Object 2')}</text:p></text:list-item><text:list-item><text:p>dos</text:p></text:list-item></text:list>
<text:h text:outline-level="2">Final</text:h><text:p>Adiós.</text:p>`;
const CONTENT = `<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink">
<office:automatic-styles><style:style style:name="P1" style:family="paragraph" style:parent-style-name="Heading_20_1"/><style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
<text:list-style style:name="L1"><text:list-level-style-number text:level="1" style:num-format="1"/></text:list-style></office:automatic-styles>
<office:body><office:text>${BODY}</office:text></office:body></office:document-content>`;
const STYLES = `<?xml version="1.0"?><office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"><office:styles><style:style style:name="Heading_20_1" style:display-name="Heading 1" style:family="paragraph"/></office:styles></office:document-styles>`;
const SYSTEM = MATH('<mrow><mo fence="true" stretchy="true">{</mo><mtable><mtr><mtd><mrow><mi>x</mi><mo>+</mo><mi>y</mi><mo>=</mo><mn>1</mn></mrow></mtd></mtr><mtr><mtd><mrow><mi>x</mi><mo>−</mo><mi>y</mi><mo>=</mo><mn>3</mn></mrow></mtd></mtr></mtable></mrow>');
const LIMIT = MATH('<mrow><munder><mi>lim</mi><mrow><mi>x</mi><mo stretchy="false">→</mo><mi>∞</mi></mrow></munder><mfrac><mn>1</mn><mi>x</mi></mfrac></mrow>');

test('a LibreOffice document keeps its structure, its notes and its formulas', () => withDir(async dir => {
  const file = {
    mimetype: strToU8('application/vnd.oasis.opendocument.text'),
    'content.xml': strToU8(CONTENT), 'styles.xml': strToU8(STYLES),
    'Object 1/content.xml': strToU8(SYSTEM), 'Object 2/content.xml': strToU8(LIMIT),
    'META-INF/manifest.xml': strToU8('<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>'),
  };
  await writeFile(join(dir, 'libre.odt'), zipSync(file));
  await call(['libre.odt', 'libre.md'], dir);
  const markdown = await readFile(join(dir, 'libre.md'), 'utf8');
  assert.deepEqual(markdown.split('\n').filter(line => line.startsWith('#')), ['# Capítulo', '## Final']);
  assert.match(markdown, /Una \*\*fuerte\*\*/);
  assert.ok(markdown.indexOf('Al pie.') > 0 && markdown.indexOf('Al pie.') < markdown.indexOf('## Final'));
  assert.doesNotMatch(markdown, /Borrado|Índice viejo|Comentario/);
  assert.match(markdown, /begin\{cases\} x \+ y = 1 \\+ ?x - y = 3 \\+end\{cases\}/);
  assert.match(markdown, /1\. .*\\lim\\?_\{x \\+to \\+infty\} \\+frac\{1\}\{x\}/);

  file['META-INF/manifest.xml'] = strToU8('<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry><manifest:encryption-data/></manifest:file-entry></manifest:manifest>');
  await writeFile(join(dir, 'clave.odt'), zipSync(file));
  await writeFile(join(dir, 'roto.odt'), 'no es un zip');
  const failures = await Promise.allSettled(['clave.odt', 'roto.odt'].map(name => call([name, 'x.md'], dir)));
  assert.match(failures[0].reason.stderr, /contrase|password/i);
  assert.match(failures[1].reason.stderr, /\.odt/);
}));

test('Markdown keeps the tables', () => withDir(async dir => {
  await writeFile(join(dir, 'a.html'), '<p>Antes</p><table><tr><th>a</th><th>b</th></tr><tr><td>1 $&amp; 2</td><td>3</td></tr></table>');
  await call(['a.html', 'a.md'], dir);
  assert.match(await readFile(join(dir, 'a.md'), 'utf8'), /\| a \| b \|\n\| --- \| --- \|\n\| 1 \$& 2 \| 3 \|/);
}));
