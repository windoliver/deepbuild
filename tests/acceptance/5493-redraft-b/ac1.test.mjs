import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { snapshot } from '../1687/ac3-redraft/graph.mjs';
import { BUILT_CORE, CORE, PROVIDERS, builtReach, builtReader, entryOf, loadedFrom, sourceReach, staleBuilds, startedModules } from './reach.mjs';

const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const LAZY = ['checks-command', 'checks-review'];
const PLANTED_SOURCE = 'packages/hub/src/planted-providers.ts';
const PLANTED_BUILT = 'packages/hub/dist/planted-providers.js';
const named = (crossings) => crossings.map(({ from, spec, to }) => `${from} -> ${spec} (${to})`).sort();

function boundaryOf(world, built) {
  const source = sourceReach(world);
  if (!source.coreFound) throw Error(`BLOCKED: ${CORE} is missing, so the core it names cannot be read`);
  assert.deepEqual(source.unresolved, [], 'BLOCKED: a literal import from the core does not resolve');
  const emitted = builtReach(built);
  assert.deepEqual(emitted.missing, [], `BLOCKED: emitted JavaScript the core reaches is not built; build ${BUILT_CORE} and the packages it imports`);
  return { source, emitted };
}

function assertNoCrossings({ source, emitted }) {
  assert.deepEqual({ source: named(source.crossings), emitted: named(emitted.crossings) }, { source: [], emitted: [] },
    'AC1: the hub core reaches an extension in its source or emitted JavaScript');
}

function assertLazyStart(start) {
  if (!start.loaded.some((url) => url.endsWith('/packages/hub/dist/core.js'))) throw Error('BLOCKED: the start never loaded the hub core, so it is not the hub start');
  assert.deepEqual(loadedFrom(start, root, LAZY), [], 'AC1: the hub start loaded the command or review provider before any check needed it');
}

function withPlantedSource(world) {
  const core = world.texts.get(CORE) ?? '';
  return {
    paths: new Set([...world.paths, PLANTED_SOURCE]),
    texts: new Map([...world.texts,
      [PLANTED_SOURCE, [
        "export { forgeFetch } from '@deepbuild/github';",
        "export type { RubricRule } from '@deepbuild/checks-review';",
        "export const telemetry = () => import('@deepbuild/otlp');",
        "export const controls = () => import('@deepbuild/checks-command');",
      ].join('\n')],
      [CORE, `${core}\nimport './planted-providers.js';\n`]]),
  };
}

function withPlantedBuilt(read) {
  return builtReader(root, new Map([
    [PLANTED_BUILT, [
      "export { forgeFetch } from '@deepbuild/github';",
      "export const rubric = () => import('@deepbuild/checks-review');",
      "export const telemetry = () => import('@deepbuild/otlp');",
      "export const controls = () => import('@deepbuild/checks-command');",
    ].join('\n')],
    [BUILT_CORE, `${read(BUILT_CORE) ?? ''}\nimport './planted-providers.js';\n`],
  ]));
}

test('AC1: the hub core reaches no extension in its source, types and literal dynamic imports counted, or in its emitted JavaScript', (t) => {
  const built = builtReader(root);
  const reach = boundaryOf(snapshot(root), built);
  t.diagnostic(`source modules reached=${reach.source.reached.size}; emitted modules reached=${reach.emitted.reached.size}`);
  t.diagnostic(`providers reached in source: ${[...new Set(reach.source.crossings.map((c) => c.package))].sort().join(', ') || 'none'}`);
  t.diagnostic(`providers reached in emitted JavaScript: ${[...new Set(reach.emitted.crossings.map((c) => c.package))].sort().join(', ') || 'none'}`);
  assert.deepEqual(staleBuilds(root, reach.emitted.reached), [], 'BLOCKED: emitted JavaScript is older than its source; build it again');
  assertNoCrossings(reach);
});

test('AC1: a fresh hub start loads neither the command nor the review provider before a check needs them', { timeout: 900_000 }, async (t) => {
  const start = await startedModules(root);
  t.diagnostic(`threads=${start.threads}; modules loaded=${start.loaded.length}`);
  t.diagnostic(`providers loaded at start: ${[...new Set(loadedFrom(start, root, PROVIDERS).map((file) => file.split('/')[1]))].sort().join(', ') || 'none'}`);
  assertLazyStart(start);
});

test('twin: a hub helper that brings every provider back into the core is rejected in source and emitted JavaScript', (t) => {
  const built = builtReader(root);
  const reach = boundaryOf(withPlantedSource(snapshot(root)), withPlantedBuilt(built));
  const planted = (crossings, from) => [...new Set(crossings.filter((c) => c.from === from).map((c) => c.package))].sort();
  t.diagnostic(`rejected crossings from the planted helper: ${[...named(reach.source.crossings), ...named(reach.emitted.crossings)].filter((line) => line.includes('planted-providers')).join('; ')}`);
  assert.deepEqual(planted(reach.source.crossings, PLANTED_SOURCE), [...PROVIDERS].sort());
  assert.deepEqual(planted(reach.emitted.crossings, PLANTED_BUILT), [...PROVIDERS].sort());
  assert.throws(() => assertNoCrossings(reach), /AC1: the hub core reaches an extension/);
});

test('twin: a hub start that loads the command and review providers eagerly is rejected', { timeout: 900_000 }, async (t) => {
  const start = await startedModules(root, { eager: LAZY.map((name) => entryOf(root, name)) });
  t.diagnostic(`command and review modules the eager start loaded: ${loadedFrom(start, root, LAZY).length}`);
  assert.deepEqual([...new Set(loadedFrom(start, root, LAZY).map((file) => file.split('/')[1]))].sort(), LAZY);
  assert.throws(() => assertLazyStart(start), /AC1: the hub start loaded the command or review provider/);
});
