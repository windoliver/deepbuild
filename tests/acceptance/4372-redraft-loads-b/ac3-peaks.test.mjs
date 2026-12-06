import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fingerprint, judgeLimit } from '../../../scripts/benchmark.mjs';
import { assembleCrowd, buildReleaseGpu, buildReleasePlayBake, dropBakePeak, swarmAboveFloor } from './peaks.mjs';

const dir = mkdtempSync(join(tmpdir(), 'redraft-4372-peaks-'));
let crowd;
before(() => {
  buildReleaseGpu();
  buildReleasePlayBake();
  crowd = assembleCrowd(dir);
});
after(() => rmSync(dir, { recursive: true, force: true }));

function judged(t, runs, loads, idle) {
  const verdict = judgeLimit({ limit: 200, runs, fingerprint: fingerprint(), loads, idle });
  t.diagnostic(JSON.stringify({ ...verdict, loads, idle }));
  assert.notEqual(verdict.status, 'FAIL', verdict.reason);
  assert.notEqual(verdict.status, 'BLOCKED', verdict.reason);
  if (verdict.status === 'INCONCLUSIVE') return t.skip(`INCONCLUSIVE: ${verdict.reason}`);
  assert.equal(verdict.status, 'PASS');
}

function fiveRuns(read) {
  const runs = [], loads = [], idle = [];
  read();
  for (let k = 0; k < 5; k++) {
    const { mb, load, idle: cores } = read();
    runs.push(mb);
    loads.push(load);
    idle.push(cores);
  }
  return { runs, loads, idle };
}

test('AC3 #4372.7fb08c63: #3903 view3d drawing a fed 100,000-slot instancer peaks under 200 MB above deep-gpu\'s floor on the reference Mac', (t) => {
  const { runs, loads, idle } = fiveRuns(() => swarmAboveFloor(dir, crowd));
  judged(t, runs, loads, idle);
});

test('AC3 #4372.7fb08c63: #4305 800-body 1,200-step drop bake peaks under 200 MB resident on the reference Mac', (t) => {
  const { runs, loads, idle } = fiveRuns(() => dropBakePeak());
  judged(t, runs, loads, idle);
});
