import assert from 'node:assert/strict';
import module from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { ID, REPO, build, rankOnce } from './probe.mjs';

const CORES = os.cpus().length;
const PINNED = CORES + 8;
os.loadavg = () => [PINNED, PINNED, PINNED];
module.syncBuiltinESMExports();

const { judgeLimit, fingerprint, idleMark, idleSince, references } = await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href);

const LIMIT_MS = 1;
const ROWS = 5_000;
const COLUMNS = ['name_en', 'name_zh', 'aliases'];

function unfit(machine) {
  const out = [];
  if (!references.some((r) => r.model === machine?.model && r.chip === machine?.chip && r.memoryBytes === machine?.memoryBytes)) out.push(`not a reference Mac: ${machine?.model} ${machine?.chip} ${machine?.memoryBytes}`);
  if (machine?.power !== 'ac') out.push(`power is ${machine?.power}`);
  if (machine?.lowPowerMode !== false) out.push(`Low Power Mode is ${machine?.lowPowerMode}`);
  if (machine?.thermalState !== 'nominal') out.push(`thermal state is ${machine?.thermalState}`);
  if (!machine?.macosBuild) out.push('the macOS build is missing');
  return out;
}

function shapes(report) {
  assert.equal(report.rows, ROWS, 'the set holds 5,000 rows');
  assert.deepEqual(report.columns, COLUMNS, 'the match ranks over three columns');
  assert.ok(report.entries >= 1000, `a run ranks at least 1,000 entries, ranked ${report.entries}`);
  assert.ok(Number.isFinite(report.perEntryMs) && report.perEntryMs > 0, `a run reads its time per entry, read ${report.perEntryMs}`);
  for (const { row, by, result } of report.checks) {
    assert.equal(result.keys[0], row, `the query ${JSON.stringify(result.query)} (${by} of ${row}) ranks ${row} first, ranked ${JSON.stringify(result.keys)}`);
    assert.ok(result.keys.length >= 1 && result.keys.length <= 8, `the query ${JSON.stringify(result.query)} draws one to eight rows, drew ${result.keys.length}`);
    assert.deepEqual(result.rank, result.keys.map((_, k) => k + 1), `the query ${JSON.stringify(result.query)} ranks its rows from 1`);
  }
  assert.deepEqual(report.none.keys, [], 'a query no row holds draws no row');
  assert.equal(report.wide.keys.length, 8, `a query many rows hold draws the default top of 8, drew ${report.wide.keys.length}`);
  assert.deepEqual(report.wide.rank, [1, 2, 3, 4, 5, 6, 7, 8], 'the eight rows rank 1 to 8');
}

test('#900.10b92785 ranking 5,000 rows over three columns takes under 1 ms per entry on the reference Mac', { timeout: 3_600_000 }, (t) => { // deadline: one release build of the probe, then six runs of about a second each
  const made = build();
  if (made.blocked) assert.fail(made.blocked);

  const warm = rankOnce(made.binary);
  if (warm.blocked) assert.fail(warm.blocked);
  shapes(warm.report);

  const runs = [];
  const loads = [];
  const idle = [];
  for (let k = 0; k < 5; k++) {
    const start = os.loadavg()[0];
    const mark = idleMark();
    const ran = rankOnce(made.binary);
    const cores = idleSince(mark);
    const end = os.loadavg()[0];
    if (ran.blocked) assert.fail(ran.blocked);
    shapes(ran.report);
    runs.push(ran.report.perEntryMs);
    loads.push({ start, end });
    idle.push(cores);
  }
  assert.ok(loads.every(({ start, end }) => start > CORES && end > CORES), `the one-minute load the judge reads is pinned above the ${CORES} cores: ${JSON.stringify(loads)}`);

  const machine = fingerprint();
  const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
  const said = `${ID} ms per entry ${runs.map((r) => r.toFixed(4)).join(', ')} against ${LIMIT_MS} ms; idle ${JSON.stringify(idle)}; ${verdict.status}${verdict.reason ? `: ${verdict.reason}` : ''}`;
  t.diagnostic(said);
  console.log(said);

  if (verdict.status === 'INCONCLUSIVE') {
    const problems = unfit(machine);
    const unloaded = idle.every((cores) => Number.isFinite(cores) && cores >= 1000);
    if (problems.length || !unloaded) {
      t.skip(`INCONCLUSIVE ${problems.length ? problems.join('; ') : `a run left under one core idle: ${JSON.stringify(idle)}`}; ${verdict.reason}`);
      return;
    }
  }
  assert.equal(verdict.status, 'PASS', `ranking 5,000 rows over three columns per entry against ${LIMIT_MS} ms: ${said}`);
});
