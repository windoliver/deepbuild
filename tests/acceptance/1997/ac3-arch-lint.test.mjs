import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { REPO, canvasLint, inconclusive, plantedTree, probe, wasmTable } from './drive.mjs';
import { PLANTED_SKY_LINE, PLANTED_SKY_SOURCE, archProblems, lintFindingsFor, plantedLintProblems, scopeProblems, sha256 } from './judges.mjs';

const AC = 'AC3 #1997.8a4b28f2';
const TIMEOUT = 120 * 60_000;
const CRATES = ['deep-canvas', 'deep-canvas-scene3d', 'deep-scene3d-render', 'deep-codecs', 'deep-gpu-layer'];
const SKY = 'crates/deep-canvas-scene3d/src/sky.rs';

const none = (problems, what) => assert.equal(problems.length, 0, `${what}:\n  ${problems.join('\n  ')}`);

test(`${AC} the table's results hash the same on arm64, x86_64 and wasm32`, { timeout: TIMEOUT }, async () => {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') inconclusive(`this machine is ${process.platform} ${process.arch}; the run needs an arm64 Mac with Rosetta`);
  const arm = (await probe('table', { triple: 'aarch64-apple-darwin' })).text;
  const x86 = (await probe('table', { triple: 'x86_64-apple-darwin', arch: 'x86_64' })).text;
  const wasm = await wasmTable();
  none(archProblems({ arm64: sha256(arm), x86_64: sha256(x86), wasm32: sha256(wasm) }), 'the table across architectures');
});

test(`${AC} the canvas lint reaches each of these crates, and its findings there are zero or each listed in scripts/known-failures.json with an issue`, { timeout: TIMEOUT }, async () => {
  const lines = await canvasLint();
  const known = JSON.parse(readFileSync(join(REPO, 'scripts/known-failures.json'), 'utf8'));
  const unlisted = lintFindingsFor(lines, CRATES).filter((l) => {
    const key = l.replace(/^(\w+) /, '').replace(/(\.\w+):\d+(?::\d+)?/g, '$1');
    return !(known.lint?.[key] && known.lintIssues?.[key]);
  });
  none([...scopeProblems(lines, CRATES), ...unlisted], 'the canvas lint over these crates');
});

test(`${AC} a planted decode through the platform's power in a scene source is refused by the canvas lint, naming the file and line`, { timeout: TIMEOUT }, async () => {
  const { root, before } = plantedTree(SKY, PLANTED_SKY_SOURCE);
  try {
    none(plantedLintProblems(await canvasLint(root, join(root, 'target')), SKY, before + PLANTED_SKY_LINE), 'the planted powf in sky.rs');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
