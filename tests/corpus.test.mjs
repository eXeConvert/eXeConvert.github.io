// Projects as eXeLearning writes them, and broken ones, from the shared corpus
// (ADR 0015): https://github.com/ateeducacion/elpx-test-corpus
// The other tests only read the .elpx this converter makes, which hold nothing
// but text. Without the corpus next to the repository, or in ELPX_CORPUS, these
// are skipped. The tests marked `todo` are what the corpus found and is not
// fixed yet: they fail without failing the run, and lose the mark once fixed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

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
async function toMarkdown(id) {
  const { file } = cases.find(item => item.id === id);
  const output = join(dir, `${id.replace(/\W+/g, '_')}.md`);
  try {
    await run(process.execPath, [cli, join(corpus, file), output], {
      timeout: 120000, env: { ...process.env, EXECONVERT_NO_UPDATE_CHECK: '1' },
    });
    return { markdown: await readFile(output, 'utf8') };
  } catch (error) {
    return { error: error.killed ? 'timeout' : error.stderr || String(error) };
  }
}

// eXeLearning opens these two and the converter does not: see the last test.
const wrapped = ['edge/wrapped-in-folder', 'edge/nested-package'];

test('what eXeLearning opens is converted, and nothing ends in a crash', { skip, concurrency: availableParallelism() }, async t => {
  await Promise.all(cases.map(({ id, expected }) => t.test(id, async () => {
    const { markdown, error } = await toMarkdown(id);
    if (error === undefined) {
      assert.notEqual(markdown.trim(), '');
      return;
    }
    assert.notEqual(error, 'timeout');
    assert.doesNotMatch(error, /^\s+at .+:\d+:\d+\)?$/m, 'an error with its message, not a stack trace');
    assert.ok(!expected.opens || wrapped.includes(id), `eXeLearning opens it: ${error.trim()}`);
  })));
});

test('a content.xml that is not XML is an error, not an empty document', { skip, todo: 'linkedom gives no parsererror' }, async () => {
  for (const id of ['invalid/malformed-xml', 'invalid/empty-content-xml']) {
    assert.ok((await toMarkdown(id)).error, id);
  }
});

test('the questions of a quiz reach the document', { skip, todo: 'only htmlView is read, and they are in jsonProperties' }, async () => {
  assert.match((await toMarkdown('valid/quiz-trueorfalse')).markdown, /Water boils at 100 °C/);
});

test('a project inside a folder, or inside another .zip, is opened', { skip, todo: 'content.xml is only looked for at the root' }, async () => {
  for (const id of wrapped) assert.equal((await toMarkdown(id)).error, undefined, id);
});
