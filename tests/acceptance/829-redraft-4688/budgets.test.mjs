import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DOCS, exportScenario, foldCheckScenario, popupDocument } from './book.mjs';

const ID = '#829.bc21281b';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const BIN = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'release', 'deep-show');
const CORES = os.cpus().length;
const PLANTED_LOAD = CORES + 16;
const FOLD_LIMIT_MS = 2000;
const EXPORT_LIMIT_S = 10;
const RUN_FLOOR_MS = 400;
const MACHINE = /none of Mac|power \(mains\) is|Low Power Mode is|thermal state is|macOS build is missing/;

os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
const { fingerprint, idleMark, idleSince, judgeLimit } = await import('../../../scripts/benchmark.mjs');

function deepShow(scenario) {
  const ran = spawnSync(BIN, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 120_000 }); // deadline: one deep-show run of a fixture is far under two minutes; a hung one is stopped
  const line = (ran.stdout ?? '').trim().split('\n')[0];
  assert.equal(ran.status, 0, `${ID} deep-show run exited ${ran.status ?? ran.signal}: ${(ran.stderr ?? '').slice(-2000)}`);
  return JSON.parse(line);
}

function requireBinary() {
  if (!existsSync(BIN)) throw Error(`${ID} BLOCKED: no release deep-show at ${BIN}; build it first: cargo build --locked --release -p deep-show --bin deep-show`);
}

function fiveRuns(op) {
  const started = performance.now();
  op();
  const warm = performance.now() - started;
  const reps = Math.max(1, Math.ceil(RUN_FLOOR_MS / warm));
  const runs = [];
  for (let n = 0; n < 5; n++) {
    const start = os.loadavg()[0];
    const mark = idleMark();
    const t0 = performance.now();
    for (let r = 0; r < reps; r++) op();
    const each = (performance.now() - t0) / reps;
    const idle = idleSince(mark);
    runs.push({ ms: each, idle, load: { start, end: os.loadavg()[0] } });
  }
  return { reps, runs };
}

function judged(t, what, limit, readings, { reps, runs }) {
  const loads = runs.map((run) => run.load);
  const idle = runs.map((run) => run.idle);
  assert.ok(loads.every(({ start, end }) => start > CORES && end > CORES), `${ID} the planted one-minute load ${PLANTED_LOAD} is not what the runs read: ${JSON.stringify(loads)}`);
  const machine = fingerprint();
  const verdict = judgeLimit({ limit, runs: readings, fingerprint: machine, loads, idle });
  const shown = `${ID} ${what}: five runs of ${reps} each, ${readings.map((r) => r.toFixed(3)).join(', ')} against ${limit}, idle ${JSON.stringify(idle)} thousandths of a core, load ${JSON.stringify(loads)} on ${CORES} cores, machine ${JSON.stringify(machine)}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(shown);
  const unfit = MACHINE.test(verdict.reason ?? '');
  const loaded = idle.some((cores) => cores === null || !(cores >= 1000));
  if (verdict.status === 'INCONCLUSIVE' && (unfit || loaded)) {
    t.skip(`INCONCLUSIVE ${shown}`);
    return;
  }
  assert.equal(verdict.status, 'PASS', shown);
}

test(`${ID} the fold check on a spread with ten cards runs in under 2 s on the reference Mac`, { timeout: 1_800_000 }, (t) => { // deadline: a warm-up and five runs of a few checks each, far under 30 minutes
  requireBinary();
  const folder = mkdtempSync(join(os.tmpdir(), 'deep-829-redraft-fold-'));
  try {
    const evidence = join(folder, 'evidence');
    const ten = popupDocument('A spread with ten cards', [10], evidence);
    assert.equal(ten.cards.length, 10);
    const scenario = foldCheckScenario(evidence, ten);
    const check = () => {
      const answer = deepShow(scenario);
      const row = answer.replies?.[1]?.requirements?.[0];
      assert.equal(answer.ok, true, `${ID} the fold check's run: ${JSON.stringify(answer).slice(0, 2000)}`);
      assert.equal(row?.result, 'PASS', `${ID} the fold check on ${DOCS.spread}: ${JSON.stringify(row ?? answer.replies?.[1]).slice(0, 2000)}`);
    };
    const timed = fiveRuns(check);
    judged(t, 'fold check of a ten-card spread, ms per check', FOLD_LIMIT_MS, timed.runs.map((run) => run.ms), timed);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test(`${ID} a six-spread book with 40 cards exports its dieline in under 10 s on the reference Mac`, { timeout: 3_600_000 }, (t) => { // deadline: a warm-up and five runs of book exports, far under an hour
  requireBinary();
  const folder = mkdtempSync(join(os.tmpdir(), 'deep-829-redraft-export-'));
  try {
    const evidence = join(folder, 'evidence');
    const book = popupDocument('A six-spread book with 40 cards', [7, 7, 7, 7, 6, 6], evidence);
    assert.equal(book.spreads.length, 6);
    assert.equal(book.cards.length, 40);
    let count = 0;
    const exportOnce = () => {
      const out = join(folder, `book-${count++}.pdf`);
      const answer = deepShow(exportScenario(evidence, book, out));
      const reply = answer.replies?.[1];
      assert.equal(answer.ok, true, `${ID} the export's run: ${JSON.stringify(answer).slice(0, 2000)}`);
      assert.equal(reply?.outcome, 'exported', `${ID} the dieline export of ${DOCS.book}: ${JSON.stringify(reply).slice(0, 2000)}`);
      const placed = (reply.receipt?.sheets ?? []).flatMap((sheet) => sheet.pieces ?? []).map((piece) => piece.card).sort();
      assert.deepEqual(placed, [...book.cards].sort(), `${ID} each of the 40 cards is on the sheets once`);
      assert.ok(statSync(out).size > 0, `${ID} the exported file ${out} is empty`);
      rmSync(out, { force: true });
    };
    const timed = fiveRuns(exportOnce);
    judged(t, 'dieline export of a six-spread, 40-card book, s per export', EXPORT_LIMIT_S, timed.runs.map((run) => run.ms / 1000), timed);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
