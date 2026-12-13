import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SMALL, THIRTEEN, brief, buildDeepShow, costCall, everyPassScene, freshFolder, isObject, lookWithAoAndLocalTone, removeFolder, runScenario, showCall, storeInEvidence } from './helpers.mjs';

let built = { bin: '', error: '' };
let folder = '';
beforeAll(() => { folder = freshFolder('bin'); built = buildDeepShow(folder); }, 3_600_000);
afterAll(() => removeFolder(folder));

const within = (a, b) => Math.abs(a - b) <= 0.01 * Math.max(Math.abs(b), 1e-9);

function costRowsFailures(shown, cost) {
  const out = [];
  if (shown.outcome !== 'presented') return [`the every-pass scene at ${SMALL.join(' × ')} is ${String(shown.outcome)}, not presented: ${brief(shown.issues, 2000)}`];
  const rows = Array.isArray(cost.rows) ? cost.rows : [];
  if (!isObject(cost.coverage) || cost.coverage.complete !== true) out.push(`the cost reply holds only part of its rows: ${brief(cost.coverage)}`);
  for (const pass of THIRTEEN) {
    const row = rows.find((r) => isObject(r) && r.pass === pass);
    if (!row) { out.push(`no cost row for ${pass}`); continue; }
    if (typeof row.gpu_ms !== 'number' || !Number.isFinite(row.gpu_ms) || typeof row.gpu_mb !== 'number' || !Number.isFinite(row.gpu_mb)) out.push(`${pass}'s row holds no GPU time and memory: ${brief(row)}`);
    else if (row.gpu_ms <= 0) out.push(`${pass} reads ${row.gpu_ms} ms of GPU time`);
  }
  const totals = isObject(cost.totals) ? cost.totals : {};
  for (const column of ['gpu_ms', 'gpu_mb']) {
    const sum = rows.reduce((s, r) => s + (isObject(r) && typeof r[column] === 'number' ? r[column] : 0), 0);
    if (typeof totals[column] !== 'number' || !within(sum, totals[column])) out.push(`the rows' ${column} sum to ${sum}, not the estimate's ${brief(totals[column])}`);
  }
  return out;
}

describe('AC4 deep_query cost on the scene with every pass on', () => {
  it('AC4 lists each of the 13 passes with the GPU time and memory the estimate charged it, and none of the 13 reads 0', () => {
    expect(built.error, 'deep-show builds').toBe('');
    const evidence = freshFolder('ev');
    const home = freshFolder('home');
    try {
      const sha = storeInEvidence(evidence, Buffer.from(JSON.stringify(lookWithAoAndLocalTone())));
      const run = runScenario(built.bin, evidence, home, [showCall(everyPassScene(SMALL, sha)), costCall()]);
      expect(run.replies?.length, `deep-show run answers both calls: ${brief(run.answer, 2000)} ${run.stderr}`).toBe(2);
      const [shown, cost] = run.replies;
      const rows = Array.isArray(cost.rows) ? cost.rows.filter((r) => isObject(r) && typeof r.pass === 'string') : [];
      console.log(`AC4 query: totals ${brief(cost.totals)}; pass rows ${rows.map((r) => `${r.pass} ${r.gpu_ms} ms ${r.gpu_mb} MB`).join('; ')}`);
      const failures = costRowsFailures(shown, cost);
      expect(failures, `the cost query:\n  ${failures.join('\n  ')}`).toEqual([]);
    } finally {
      removeFolder(evidence);
      removeFolder(home);
    }
  }, 900_000);
});
