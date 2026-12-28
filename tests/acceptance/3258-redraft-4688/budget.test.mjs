import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { after, test } from 'node:test';
import { READING, audit, bannerAudit, bannerScene, binaries, boxesAudit, particles } from './helpers.mjs';

const ID = '#3258.7ba56287';
const RUNS = 5;
const CORES = os.cpus().length;
const PINNED = 2 * CORES + 1;
const machineLoad = os.loadavg;
os.loadavg = () => [PINNED, PINNED, PINNED];
syncBuiltinESMExports();
const { fingerprint, idleMark, idleSince, judgeLimit } = await import(new URL('../../../scripts/benchmark.mjs', import.meta.url).href);

let built = null;
const bins = () => (built ??= binaries());
after(() => {
  if (built) rmSync(built.dir, { recursive: true, force: true });
});

function ratio(k, call) {
  const { change, base } = bins();
  const order = k % 2 ? ['change', 'base', 'base', 'change'] : ['base', 'change', 'change', 'base'];
  const sums = { change: 0, base: 0 };
  for (const side of order) sums[side] += audit(side === 'change' ? change : base, call).ms;
  return sums.change / sums.base;
}

function sides(call) {
  const { change, base, sha, first } = bins();
  const mine = audit(change, call).reply;
  const theirs = audit(base, call).reply;
  assert.equal(typeof mine.readings?.through, 'number', `this build's audit gives the through reading: ${JSON.stringify(mine.readings)}`);
  assert.equal(theirs.readings?.through, undefined, `the merge base ${sha} (parent of ${first}, which adds ${READING}) has no through reading: ${JSON.stringify(theirs.readings)}`);
}

const shown = (idle) => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

function judged(t, what, limit, call) {
  sides(call);
  ratio(0, call);
  const runs = [];
  const loads = [];
  const idle = [];
  const real = [];
  for (let k = 1; k <= RUNS; k++) {
    const start = os.loadavg()[0];
    const realStart = machineLoad()[0];
    const mark = idleMark();
    runs.push(ratio(k, call));
    idle.push(idleSince(mark));
    loads.push({ start, end: os.loadavg()[0] });
    real.push(`${realStart.toFixed(1)}-${machineLoad()[0].toFixed(1)}`);
  }
  const machine = fingerprint();
  const verdict = judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  const probe = judgeLimit({ limit: 1, runs: runs.map(() => 0), fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle });
  const fit = probe.status === 'PASS' && idle.every((c) => c !== null && c >= 1000);
  const told = `${what}: five runs ${runs.map((r) => r.toFixed(4)).join(', ')} against ${limit} (this build over the merge base ${bins().sha}), cores idle over each ${shown(idle)} of ${CORES}, the load the judge read pinned at ${PINNED}, the machine's own ${real.join(', ')}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  t.diagnostic(told);
  assert.notEqual(verdict.status, 'FAIL', told);
  if (fit) {
    assert.equal(verdict.status, 'PASS', `on a fit reference Mac with a core or more idle over every run, the judge must decide: ${told}`);
    return;
  }
  if (verdict.status !== 'PASS') t.skip(`INCONCLUSIVE ${told}`);
}

// deadline: two cold release builds of deep-physics, then twelve 10 s audits a side
test(`${ID} the audit of #524's 280-particle banner over 10 s takes under 1.5 times as long as the merge base's, judged on each run's idle cores with the load pinned above the cores`, { timeout: 1_080_000 }, (t) => {
  const scene = bannerScene();
  assert.equal(particles(scene), 280, 'the banner lab holds 280 particles');
  judged(t, "the banner's 10 s audit", 1.5, bannerAudit(scene));
});

// deadline: the builds if the first test didn't make them, then twelve 10 s audits a side
test(`${ID} the audit of a world with no soft body over 10 s takes no longer than the merge base's, within 2%, judged on each run's idle cores with the load pinned above the cores`, { timeout: 1_080_000 }, (t) => {
  const call = boxesAudit();
  assert.equal(Object.keys(call.world.soft ?? {}).length, 0, 'the world holds no soft body');
  judged(t, 'the 10 s audit of 200 boxes and no soft body', 1.02, call);
});
