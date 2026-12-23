// Projects as eXeLearning writes them, and broken ones, from the shared corpus
// (ADR 0015): https://github.com/ateeducacion/elpx-test-corpus
// The other tests only read the .elpx this converter makes, which hold nothing
// but text. Without the corpus next to the repository, or in ELPX_CORPUS, these
// are skipped. What the corpus finds and is not fixed yet is written as a `todo`
// test: it fails without failing the run, and loses the mark once fixed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';

const run = promisify(execFile);
const cli = resolve(import.meta.dirname, '../dist/cli/cli/execonvert.js');
const corpus = resolve(process.env.ELPX_CORPUS || join(import.meta.dirname, '../../elpx-test-corpus'), 'corpus');
const skip = existsSync(join(corpus, 'index.json'))
  ? false
  : 'no corpus: clone elpx-test-corpus next to this repository, or set ELPX_CORPUS';
const cases = skip ? [] : JSON.parse(readFileSync(join(corpus, 'index.json'), 'utf8')).cases;
const dir = await mkdtemp(join(tmpdir(), 'execonvert-corpus-'));
test.after(() => rm(dir, { recursive: true, force: true }));

// Markdown only: the three exports share the reading of the project and its
// HTML, and this is the cheapest. A crash that only the .docx or .odt writer
// has would not show here.
async function toMarkdown(id, ...options) {
  const { file } = cases.find(item => item.id === id);
  const output = join(dir, `${[id, ...options].join('_').replace(/\W+/g, '_')}.md`);
  try {
    const { stderr } = await run(process.execPath, [cli, join(corpus, file), output, ...options], {
      timeout: 120000, env: { ...process.env, EXECONVERT_NO_UPDATE_CHECK: '1' },
    });
    return { markdown: await readFile(output, 'utf8'), stderr };
  } catch (error) {
    return { error: error.killed ? 'timeout' : error.stderr || String(error) };
  }
}

test('what eXeLearning opens is converted, and nothing ends in a crash', { skip, concurrency: availableParallelism() }, async t => {
  await Promise.all(cases.map(({ id, expected }) => t.test(id, async () => {
    const { markdown, error } = await toMarkdown(id);
    if (error === undefined) {
      assert.notEqual(markdown.trim(), '');
      return;
    }
    assert.notEqual(error, 'timeout');
    assert.doesNotMatch(error, /^\s+at .+:\d+:\d+\)?$/m, 'an error with its message, not a stack trace');
    assert.ok(!expected.opens, `eXeLearning opens it: ${error.trim()}`);
  })));
});

test('a content.xml that is not XML is an error, not an empty document', { skip }, async () => {
  for (const id of ['invalid/malformed-xml', 'invalid/empty-content-xml']) {
    assert.ok((await toMarkdown(id)).error, id);
  }
});

test('the questions of the activities reach the document, without the answers', { skip }, async () => {
  const quiz = (await toMarkdown('valid/quiz-trueorfalse')).markdown;
  assert.match(quiz, /Water boils at 100 °C[^\n]*\n\n\s*-\s+☐ True\n\s*-\s+☐ False/);

  const { markdown, stderr } = await toMarkdown('valid/all-idevices');
  assert.match(markdown, /☐ A storm/, 'form');
  assert.match(markdown, /The tool that measures temperature|A tool that measures temperature/, 'a scrambled game');
  assert.match(markdown, /water turns into ……………/, 'the gaps of a text');
  assert.doesNotMatch(markdown, /Three of the answers are right|You can only save the score once/, 'neither feedback nor messages of the game');
  assert.match(stderr, /Puzzle/, 'what cannot go in a document is told');
  assert.equal((await toMarkdown('valid/all-idevices', '--no-update-check')).markdown, markdown, 'the same each time');
});

test('in a .docx each option of a question is a paragraph of its own', { skip }, async () => {
  const output = join(dir, 'quiz.docx');
  await run(process.execPath, [cli, join(corpus, cases.find(item => item.id === 'valid/quiz-trueorfalse').file), output], {
    env: { ...process.env, EXECONVERT_NO_UPDATE_CHECK: '1' },
  });
  const xml = strFromU8(unzipSync(await readFile(output))['word/document.xml']);
  const paragraphs = xml.split('</w:p>').map(text => text.replace(/<[^>]+>/g, '').trim());
  assert.ok(paragraphs.includes('• ☐ True') && paragraphs.includes('• ☐ False'), paragraphs.join('|'));
});

test('what is hidden or kept for teachers only goes out when asked for', { skip }, async () => {
  const student = await toMarkdown('valid/visibility');
  assert.match(student.markdown, /Open me[\s\S]*Shown/);
  assert.doesNotMatch(student.markdown, /Answers|^Hidden$|Hidden page|Work in progress/m);
  assert.match(student.stderr, /--include-hidden/);

  const teacher = await toMarkdown('valid/visibility', '--include-hidden');
  for (const text of ['Answers: 1b, 2a.', 'Hidden page', 'Work in progress']) assert.ok(teacher.markdown.includes(text), text);
  assert.doesNotMatch(teacher.stderr, /--include-hidden/);
});

test('a project inside a folder, or inside another .zip, is opened', { skip }, async () => {
  assert.match((await toMarkdown('edge/nested-package')).markdown, /Inside a zip/);
  assert.equal((await toMarkdown('edge/wrapped-in-folder')).error, undefined);
});

test('inspect reads an .elp, and marks the hidden pages', { skip }, async () => {
  const inspect = async id => (await run(process.execPath, [cli, 'inspect', join(corpus, cases.find(item => item.id === id).file), '--json'], {
    env: { ...process.env, EXECONVERT_NO_UPDATE_CHECK: '1' },
  })).stdout;
  const legacy = JSON.parse(await inspect('edge/legacy-elp'));
  assert.equal(legacy.pages.length, 6);
  assert.equal(legacy.exeVersion, null);
  assert.deepEqual(JSON.parse(await inspect('valid/visibility')).pages.map(page => page.hidden), [false, true]);
});
