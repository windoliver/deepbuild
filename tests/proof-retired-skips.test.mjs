import assert from 'node:assert/strict';
import test from 'node:test';
import { criterionId, line, proof, repo, show } from './acceptance/569/helpers.mjs';

const N = 93581;
const C = ['Half a number is it divided by two'];
const [held] = C.map((text) => criterionId(N, text));
const draft = `tests/acceptance/${N}/old.test.mjs`;
const redraft = `tests/acceptance/${N}-redraft/half.test.mjs`;
const retiredId = `${draft} › ${held} the old reading of a half`;
const judgedId = `${draft} › ${held} the old file still halves eight`;
const oldFile = `import assert from 'node:assert/strict';\nimport { it } from 'node:test';\nimport { half } from '../../../src/cart.mjs';\n\nit('${held} the old reading of a half', () => {\n  assert.equal(half(8), 5);\n});\n\nit('${held} the old file still halves eight', () => {\n  assert.equal(half(8), 4);\n});\n`;
const newFile = `import assert from 'node:assert/strict';\nimport { it } from 'node:test';\nimport { half } from '../../../src/cart.mjs';\n\nit('${held} halves a number', () => {\n  assert.equal(half(6), 3);\n});\n`;
const skips = (entry) => `${JSON.stringify({ failures: {}, lint: {}, timing: [], skips: [entry] }, null, 2)}\n`;

function scene(t, entry) {
  return repo(t, {
    base: { 'src/cart.mjs': 'export const half = (n) => n;\n' },
    issues: { [N]: C },
    commits: [{
      files: { 'src/cart.mjs': 'export const half = (n) => n / 2;\n', [draft]: oldFile, [redraft]: newFile, 'scripts/known-failures.json': skips(entry) },
      message: `Fix half\n\nCloses #${N}`,
    }],
  });
}

test('a test whose skips entry names its redraft is retired from before and trace, while the rest of its file is still judged', (t) => {
  const result = proof(scene(t, { id: retiredId, note: '', reason: `retired by its redraft ${redraft}`, approval: `#${N}`, redraft }), ['before', 'trace']);
  assert.ok(result.lines.some((text) => text === `before: ${retiredId}: LISTED, retired by its redraft ${redraft}`), `the retired test was not listed\n${show(result)}`);
  assert.ok(!result.lines.some((text) => /^(FAIL|INCONCLUSIVE|BLOCKED) before:/.test(text) && text.includes(retiredId)), `the retired test was judged\n${show(result)}`);
  line(result, ['PASS'], 'before', judgedId);
  line(result, ['PASS'], 'before', `${redraft} › ${held} halves a number`);
  line(result, ['PASS'], 'trace', `Closes #${N}`);
  assert.equal(result.status, 0, show(result));
});

test('a skips entry with no redraft, or one naming another test, retires nothing', (t) => {
  const unnamed = proof(scene(t, { id: retiredId, note: '', reason: 'gated on the opt-in variable DEEP_FIXTURE', approval: `#${N}` }), ['before', 'trace']);
  line(unnamed, ['FAIL'], 'before', retiredId, 'fails on the change');
  const other = proof(scene(t, { id: `${draft} › ${held} the old reading`, note: '', reason: `retired by its redraft ${redraft}`, approval: `#${N}`, redraft }), ['before', 'trace']);
  line(other, ['FAIL'], 'before', retiredId, 'fails on the change');
});

test('a retired test whose tag names no criterion of the issue still fails trace', (t) => {
  const stale = criterionId(N, 'Half a number is it divided by three');
  const scenery = repo(t, {
    base: { 'src/cart.mjs': 'export const half = (n) => n;\n' },
    issues: { [N]: C },
    commits: [{
      files: { 'src/cart.mjs': 'export const half = (n) => n / 2;\n', [draft]: oldFile.replace(`it('${held} the old reading`, `it('${stale} the old reading`), [redraft]: newFile, 'scripts/known-failures.json': skips({ id: `${draft} › ${stale} the old reading of a half`, note: '', reason: `retired by its redraft ${redraft}`, approval: `#${N}`, redraft }) },
      message: `Fix half\n\nPart of #${N}`,
    }],
  });
  const result = proof(scenery, ['before', 'trace']);
  line(result, ['FAIL'], 'trace', stale, 'names no criterion', 'retired');
});
