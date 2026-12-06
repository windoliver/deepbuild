import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judgeLimit } from '../../../scripts/benchmark.mjs';
import { AC2, NODES, PEAK_RSS_PER_PANEL_MB, UPDATE_P95_MS, measuredUnderTimedGrant, releaseRuntime, writeGridPanel } from './helpers.mjs';

test(`AC2 ${AC2}: on #358's 443-node panel the update from invalidation to the typed tree runs at or under 1.93 ms p95 with at most 4 MB peak RSS per panel, judged on the reference Mac`, { timeout: 4 * 3_600_000 }, (t) => {
  if (process.platform !== 'darwin') {
    t.skip(`INCONCLUSIVE: the budget counts only on a reference Mac and peak RSS is read with macOS's /usr/bin/time -l; this is ${process.platform}`);
    return;
  }
  const bin = releaseRuntime();
  const reading = measuredUnderTimedGrant(bin, writeGridPanel());
  const nodes = reading.runs.map((run) => run.nodes);
  assert.ok(nodes.every((n) => n === NODES), `BLOCKED: the benchmark's panel must render ${NODES} nodes, got ${JSON.stringify(nodes)}`);
  const update = judgeLimit({ limit: UPDATE_P95_MS, runs: reading.runs.map((run) => run.updateP95Ms), fingerprint: reading.fingerprint, loads: reading.loads, idle: reading.idle });
  const memory = judgeLimit({ limit: PEAK_RSS_PER_PANEL_MB, runs: reading.runs.map((run) => run.perPanelPeakMb), fingerprint: reading.fingerprint, loads: reading.loads, idle: reading.idle });
  const shown = (name, verdict) => `${name} ${verdict.status}: runs ${JSON.stringify(verdict.runs)} against ${verdict.limit}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  const summary = `${shown('update p95 ms', update)}; ${shown('peak RSS per panel MB', memory)}; loads ${JSON.stringify(reading.loads)}; idle ${JSON.stringify(reading.idle)}; machine ${reading.fingerprint?.model}`;
  t.diagnostic(summary);
  assert.ok(update.status !== 'FAIL' && memory.status !== 'FAIL', `FAIL: ${summary}`);
  assert.ok(update.status !== 'BLOCKED' && memory.status !== 'BLOCKED', `BLOCKED: ${summary}`);
  if (update.status !== 'PASS' || memory.status !== 'PASS') t.skip(`INCONCLUSIVE: ${summary}`);
});
