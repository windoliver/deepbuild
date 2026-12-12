import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readTree, reviewProblems, withFile } from './boundary.mjs';

const tree = readTree();
const holdsToReview = (candidate) => assert.deepEqual(reviewProblems(candidate), [], 'AC3: the tree differs from the independent package and loader review');
const rejects = (candidate, pattern) => assert.throws(() => holdsToReview(candidate), (error) => pattern.test(error.message));
const edited = (file, change) => {
  const text = tree.texts.get(file);
  const next = change(text);
  assert.notEqual(next, text, `the planted change to ${file} applies`);
  return withFile(tree, file, next);
};

test('AC3 every package under packages/ has its reviewed role, and every computed loader keeps its reviewed input, feeds and boundary', () => {
  holdsToReview(tree);
});

test('AC3 twin: an unclassified package, a new loader, a changed loader input, a changed provider argument and an outer loader pulled into the core each fail the review', () => {
  rejects(withFile(tree, 'packages/new-part/package.json', '{"name":"@deepbuild/new-part"}'), /unclassified package: packages\/new-part/);
  rejects(withFile(tree, 'packages/hub/src/new-loader.ts', 'export const load = (name: string) => import(name);'), /unreviewed or changed loader input: packages\/hub\/src\/new-loader\.ts/);
  rejects(edited('packages/hub/src/hub-runtime.ts', (t) => t.replace('host: async (local, module) => ((await import(pathToFileURL(module).href))', "host: async (local, module) => ((await import(pathToFileURL(module + '/../otlp').href))")), /changed loader input: packages\/hub\/src\/hub-runtime\.ts/);
  rejects(edited('packages/hub/src/core.ts', (t) => t.replace('this.providers.environment.host(this.supervisor, this.options.host)', "this.providers.environment.host(this.supervisor, 'packages/otlp/dist/index.js')")), /loader input feed changed: environment host provider callers/);
  rejects(edited('packages/hub/src/core.ts', (t) => `${t}\nimport './hub-runtime.js';\n`), /outer-provider loader is reachable from the core: packages\/hub\/src\/hub-runtime\.ts/);
});
