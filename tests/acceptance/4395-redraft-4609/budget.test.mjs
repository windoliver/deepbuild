import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { COUNTS, CRITERION, REPO, SPAN_DAYS, control, recordCounts, remove, seed, startHub, stopHub, tempHome, unbuilt } from './helpers.mjs';

const { fingerprint, idleMark, idleSince, judgeLimit } = await import(join(REPO, 'scripts', 'benchmark.mjs'));

const LIMIT_MS = 2;
const RUNS = 5;
const CALLS = 200;
const WARM_UP = 50;
const RUN_FLOOR_MS = 120;
const METHODS = ['inbox.read', 'sessions.read'];

const home = tempHome();
let hub = null;
let blocked = unbuilt();
let counts = null;

before(async () => {
  if (blocked) return;
  const now = Date.now();
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true });
  await seed(join(root, 'ledger.db'), now);
  counts = recordCounts(join(root, 'ledger.db'));
  const wrong = Object.entries(COUNTS).filter(([key, want]) => counts[key] !== want).map(([key, want]) => `${key} ${counts[key]}, not ${want}`);
  if (counts.days < SPAN_DAYS - 1 || counts.days > SPAN_DAYS) wrong.push(`${counts.days.toFixed(2)} days, not ${SPAN_DAYS}`);
  if (wrong.length) {
    blocked = `BLOCKED: the seeded record isn't the 30-day synthetic record (${wrong.join('; ')})`;
    return;
  }
  hub = await startHub(home);
}, { timeout: 3_600_000 });

after(async () => {
  if (hub) await stopHub(hub);
  remove(home);
});

const p95 = (times) => [...times].sort((a, b) => a - b)[Math.ceil(0.95 * times.length) - 1];

async function run(call, method) {
  const loadStart = loadavg()[0];
  const mark = idleMark();
  const times = [];
  for (let k = 0; k < CALLS; k++) {
    const at = performance.now();
    await call(method);
    times.push(performance.now() - at);
  }
  while (performance.now() - mark.at < RUN_FLOOR_MS) await call(method);
  return { value: p95(times), idle: idleSince(mark), loads: { start: loadStart, end: loadavg()[0] } };
}

test(`${CRITERION} on a 30-day record of 100,000 events, 5,000 claims and 2,000 asks, inbox.read and sessions.read each answer a cli connection's call in under 2 ms at p95`, async (t) => {
  assert.equal(blocked, null, blocked ?? '');
  const readings = await control(hub, async (call) => {
    const inbox = await call('inbox.read');
    const sessions = await call('sessions.read');
    assert.ok(Array.isArray(inbox.asks) && inbox.asks.length > 0, `inbox.read lists the open asks of the record: ${JSON.stringify(inbox).slice(0, 300)}`);
    assert.ok(JSON.stringify(sessions).includes('/work/w'), `sessions.read lists the record's sessions: ${JSON.stringify(sessions).slice(0, 300)}`);
    const out = {};
    for (const method of METHODS) {
      for (let k = 0; k < WARM_UP; k++) await call(method);
      out[method] = [];
      for (let k = 0; k < RUNS; k++) out[method].push(await run(call, method));
    }
    return out;
  });
  const machine = fingerprint();
  const judged = METHODS.map((method) => ({
    method,
    ...judgeLimit({
      limit: LIMIT_MS,
      runs: readings[method].map((reading) => reading.value),
      fingerprint: machine,
      loads: readings[method].map((reading) => reading.loads),
      idle: readings[method].map((reading) => reading.idle),
    }),
  }));
  const told = judged.map((v) => `${v.method}: p95 per run ${v.runs.map((x) => x.toFixed(3)).join(', ')} ms against ${LIMIT_MS} ms, ${v.status}${v.reason ? ` (${v.reason})` : ''}`).join('; ');
  t.diagnostic(`${told}; cores idle per run ${METHODS.map((m) => readings[m].map((r) => (r.idle === null ? 'unread' : (r.idle / 1000).toFixed(2))).join(', ')).join(' | ')}; loads ${readings[METHODS[0]].map((r) => `${r.loads.start.toFixed(1)}-${r.loads.end.toFixed(1)}`).join(', ')}`);
  console.log(told);
  const failed = judged.filter((v) => v.status === 'FAIL');
  assert.equal(failed.length, 0, `${failed.map((v) => v.method).join(' and ')} over ${LIMIT_MS} ms at p95: ${told}`);
  if (judged.some((v) => v.status !== 'PASS')) return t.skip(`INCONCLUSIVE: ${told}; this is not a pass`);
});
