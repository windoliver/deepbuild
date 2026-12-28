import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emittedBoundary, PROVIDERS, readEmitted, readTree, rewriteSpecifiers, ROOT, sourceBoundary, staleEmitted, withFile } from './boundary.mjs';

const holdsInSource = (tree) => {
  const result = sourceBoundary(tree);
  assert.deepEqual(result.unresolved, [], 'BLOCKED: unresolved module dependencies in the source graph');
  assert.deepEqual(result.violations, [], 'AC1: the core reaches an extension in source (type-only imports count; no path is waived)');
  return result;
};
const holdsInEmitted = (built) => {
  const result = emittedBoundary(built);
  assert.deepEqual([...result.unresolved, ...result.missing], [], 'BLOCKED: emitted imports in the core closure that do not resolve to built files');
  assert.deepEqual(result.violations, [], 'AC1: the built core reaches an extension in emitted JavaScript (literal dynamic imports count)');
  assert.deepEqual(result.computed, [], 'AC1: the built core holds a computed loader the boundary cannot follow');
  return result;
};
const providerFree = (tree, files) => rewriteSpecifiers(tree, files, PROVIDERS, './wire.js');
const builtProviderFree = (built, files) => ({ ...built, ...rewriteSpecifiers({ paths: new Set(), texts: built.texts }, files, PROVIDERS, './wire.js') });

test('AC1 the hub core and the core packages reach none of the four providers or any other extension in source, type-only imports included, with no waiver', () => {
  holdsInSource(readTree());
});

test('AC1 the built hub core and core packages reach no extension in emitted JavaScript, literal dynamic imports included', () => {
  const built = readEmitted();
  const result = emittedBoundary(built);
  assert.deepEqual(staleEmitted(ROOT, result.closure), [], 'BLOCKED: hub modules in the core closure are newer than their dist; build @deepbuild/hub first');
  holdsInEmitted(built);
});

test('AC1 twin: with the issue paths cut the source check passes, and one concealed type re-export or literal dynamic import of a provider fails it, naming the edge', () => {
  const tree = readTree();
  const core = [...sourceBoundary(tree).closure].filter((file) => file.startsWith('packages/hub/src/'));
  const control = providerFree(tree, core);
  holdsInSource(control);
  for (const [file, line, provider] of [
    ['packages/hub/src/hub-control.ts', "export type { RubricRule } from '@deepbuild/checks-review';", 'checks-review'],
    ['packages/hub/src/admission.ts', "export const lateTelemetry = () => import('@deepbuild/otlp');", 'otlp'],
    ['packages/hub/src/wire.ts', "export * from '@deepbuild/github';", 'github'],
  ]) {
    assert.ok(core.includes(file), `BLOCKED: ${file} is not in the core closure to plant into`);
    const planted = withFile(control, file, `${control.texts.get(file)}\n${line}\n`);
    assert.throws(() => holdsInSource(planted), (error) => error.message.includes(`${file} -> packages/${provider}/src/index.ts`), `${file}: ${line}`);
  }
});

test('AC1 twin: with the issue paths cut the emitted check passes, and a provider import planted in a built core module fails it, naming the edge', () => {
  const built = readEmitted();
  const core = [...emittedBoundary(built).closure].filter((file) => file.startsWith('packages/hub/dist/'));
  const control = builtProviderFree(built, core);
  holdsInEmitted(control);
  for (const [file, line, provider] of [
    ['packages/hub/dist/shared-runs.js', "export const strip = async (text) => (await import('@deepbuild/checks-command')).withoutControls(text);", 'checks-command'],
    ['packages/hub/dist/numbers.js', "export { landedReadings } from '@deepbuild/github';", 'github'],
  ]) {
    assert.ok(core.includes(file), `BLOCKED: ${file} is not in the built core closure to plant into`);
    const planted = { ...control, texts: new Map([...control.texts, [file, `${control.texts.get(file)}\n${line}\n`]]) };
    assert.throws(() => holdsInEmitted(planted), (error) => error.message.includes(`${file} -> packages/${provider}/dist/`), `${file}: ${line}`);
  }
});
