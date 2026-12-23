import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { inspectFileNeeds } from '../src/file-needs.ts';

const lyx = body => strToU8(`#LyX 2.3\n\\lyxformat 544\n\\begin_document\n\\begin_header\n\\textclass article\n\\end_header\n\\begin_body\n${body}\n\\end_body\n\\end_document\n`);
const graphics = name => `\\begin_layout Standard\n\\begin_inset Graphics\n\tfilename ${name}\n\n\\end_inset\n\n\\end_layout`;
const docx = (body, extra = {}) => zipSync({
  'word/document.xml': strToU8(`<w:document><w:body>${body}</w:body></w:document>`),
  'word/styles.xml': strToU8('<w:styles><w:style w:type="paragraph" w:styleId="Ttulo1"><w:name w:val="heading 1"/></w:style></w:styles>'),
  ...extra,
});
const paragraph = text => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;

test('LyX: only a document with images asks for them', async () => {
  const needs = await inspectFileNeeds(lyx(`${graphics('img/foto.png')}\n${graphics('plano.eps')}`), 'lyx');
  assert.deepEqual(needs.images, ['img/foto.png']);
  assert.deepEqual(needs.unsupportedImages, ['plano.eps']);
  const plain = await inspectFileNeeds(lyx('\\begin_layout Standard\nHola\n\\end_layout'), 'lyx');
  assert.deepEqual([plain.images, plain.documents, plain.unsupportedImages], [[], [], []]);
});

test('LaTeX: images and \\input files, not the commented ones', async () => {
  const needs = await inspectFileNeeds(strToU8('\\input{cap1} \\includegraphics[width=3cm]{a}\n% \\includegraphics{no.png}\n50\\% \\includegraphics{b.jpg}'), 'latex');
  assert.deepEqual(needs.documents, ['cap1']);
  assert.deepEqual(needs.images, ['a', 'b.jpg']);
});

test('a .zip is only asked about image formats', async () => {
  const zip = zipSync({ 'main.tex': strToU8('\\includegraphics{a.png}\\includegraphics{b.pdf}') });
  const needs = await inspectFileNeeds(zip, 'latex', true);
  assert.deepEqual([needs.images, needs.unsupportedImages], [[], ['b.pdf']]);
});

test('HTML and Markdown: local images, not those on the Internet, embedded or in code', async () => {
  const html = await inspectFileNeeds(strToU8('<!-- <img src="no.png"> --><img alt="x" src="p_files/a.png"><img src="https://e.org/b.png"><img src="data:image/png;base64,AA">'), 'html');
  assert.deepEqual(html.images, ['p_files/a.png']);
  const md = await inspectFileNeeds(strToU8('![a](img/a.png "t") ![b](https://e.org/b.png) ![c][ref] `![d](d.png)`\n\n```\n![e](e.png)\n```\n\n[ref]: c.png\n[web]: https://e.org\n'), 'markdown');
  assert.deepEqual(md.images, ['img/a.png', 'c.png']);
});

test('Word: old drawings, charts, headings without a style and passwords', async () => {
  const long = paragraph('texto '.repeat(400));
  const needs = await inspectFileNeeds(docx(`${long}<c:chart r:id="c"/>`, { 'word/media/image1.emf': strToU8('x') }), 'docx');
  assert.deepEqual([needs.unsupportedImages, needs.charts, needs.noHeadings], [['image1.emf'], 1, true]);
  const titled = await inspectFileNeeds(docx(`<w:p><w:pPr><w:pStyle w:val="Ttulo1"/></w:pPr></w:p>${long}`), 'docx');
  assert.equal(titled.noHeadings, false);
  assert.equal((await inspectFileNeeds(docx(paragraph('corto')), 'docx')).noHeadings, false);
  assert.equal((await inspectFileNeeds(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), 'docx')).encrypted, true);
});

test('LibreOffice: a picture with a format that can be shown is not reported', async () => {
  const frame = inner => `<draw:frame>${inner}</draw:frame>`;
  const image = href => `<draw:image xlink:href="${href}"/>`;
  const odt = zipSync({
    'content.xml': strToU8(`<office:document-content>${frame(image('Pictures/a.svm') + image('Pictures/a.png'))}${frame(image('Pictures/b.emf'))}${frame(`<draw:object xlink:href="./Object 1"/>${image('./ObjectReplacements/Object 1')}`)}</office:document-content>`),
    'Pictures/a.svm': strToU8('VCLMTF'), 'Pictures/a.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 1, 1, 1, 1, 1, 1, 1]),
    'Pictures/b.emf': strToU8('x'), 'Object 1/content.xml': strToU8('<office:chart>'), 'ObjectReplacements/Object 1': strToU8('VCLMTF'),
  });
  const needs = await inspectFileNeeds(odt, 'odt');
  assert.deepEqual([needs.unsupportedImages, needs.charts], [['b.emf'], 1]);
});

test('a .zip with several Markdown documents says which one is converted', async () => {
  const zip = zipSync({ 'README.md': strToU8('x'), 'tema.md': strToU8('![a](a.tiff)'), 'otros/b.md': strToU8('b') });
  const needs = await inspectFileNeeds(zip, 'markdown', true);
  assert.deepEqual(needs.onlyDocument, { main: 'tema.md', others: ['otros/b.md'] });
  assert.deepEqual([needs.images, needs.unsupportedImages], [[], ['a.tiff']]);
});
