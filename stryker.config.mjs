// Mutation testing, run by hand and now and then (ADR 0015): npm run test:mutation
//
// Stryker changes the code a little at a time (a `<` for a `<=`, a condition for
// `true`, a line removed) and runs the tests after each change. A change that no
// test notices is a gap: the report in reports/mutation/mutation.html lists them.
//
// Only the modules whose tests import them directly are here. Through the
// compiled CLI every mutant costs seconds and most end in a timeout. To try
// another module, set `mutate` and the command to the tests that cover it.
export default {
  testRunner: 'command',
  commandRunner: {
    command: 'node --import tsx --test tests/pdf-import.test.mjs tests/updates.test.ts tests/file-needs.test.mjs',
  },
  mutate: ['src/pdf-markdown.ts', 'src/file-needs.ts', 'cli/updates.ts'],
  // Stryker would add `// @ts-nocheck` to the copied PDF engine, and its test
  // compares that engine with the hash in the manifest. tsx checks no types anyway.
  disableTypeChecks: false,
  ignorePatterns: ['docs', 'dist'],
  reporters: ['html', 'clear-text', 'progress'],
};
