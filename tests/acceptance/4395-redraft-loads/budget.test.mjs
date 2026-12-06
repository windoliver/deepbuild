import assert from 'node:assert/strict';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { AC1, connectedHub, thirtyDayRecord } from './helpers.mjs';
import { REPO } from './fixture.mjs';

const LIMIT_MS = 2;
const WARM = 50;
const PER_RUN = 400;

const p95Of = (samples) => [...samples].sort((a, b) => a - b)[Math.ceil(0.95 * samples.length) - 1];

async function fiveRuns(request, method, idleMark, idleSince) {
  for (let k = 0; k < WARM; k++) await request(method, {});
  const runs = [], loads = [], idle = [];
  for (let run = 0; run < 5; run++) {
    const start = loadavg()[0];
    const mark = idleMark();
    const samples = [];
    for (let k = 0; k < PER_RUN; k++) {
      const began = performance.now();
      await request(method, {});
      samples.push(performance.now() - began);
    }
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0] });
    runs.push(p95Of(samples));
  }
  return { runs, loads, idle };
}

for (const method of ['inbox.read', 'sessions.read']) {
  test(`AC1 ${AC1}: on the 30-day record (100k events, 5k claims, 2k asks), ${method} answers in under ${LIMIT_MS} ms at p95 on a reference Mac`, { timeout: 1_800_000 }, async (t) => {
    const { judgeLimit, idleMark, idleSince, fingerprint } = await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href);
    const { home } = await thirtyDayRecord(t);
    const { request } = await connectedHub(t, home);
    const { runs, loads, idle } = await fiveRuns(request, method, idleMark, idleSince);
    const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: fingerprint(), loads, idle });
    if (verdict.status === 'BLOCKED') throw Error(`BLOCKED: ${verdict.reason}`);
    if (verdict.status === 'INCONCLUSIVE') {
      t.skip(`INCONCLUSIVE: ${verdict.reason}; p95 runs ${JSON.stringify(runs)} ms, loads ${JSON.stringify(loads)}, idle ${JSON.stringify(idle)}`);
      return;
    }
    assert.equal(verdict.status, 'PASS', `${method} p95 over five runs of ${PER_RUN} reads: ${JSON.stringify(runs)} ms against ${LIMIT_MS} ms: ${verdict.reason ?? ''}`);
  });
}
