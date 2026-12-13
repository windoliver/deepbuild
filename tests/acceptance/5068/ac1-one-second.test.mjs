import assert from 'node:assert/strict';
import { loadavg } from 'node:os';
import { before, describe, test } from 'node:test';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';
import { STAGES } from '../4393/stages.mjs';
import { ID, ONE_THREAD, builtDeepShow, startupMs } from './helpers.mjs';

const TIMEOUT = 3 * 3_600_000;
const LIMIT_MS = 1_000;
const STAGE = 'deep-show scene3d build, 10,000 items';

describe(`${ID[1]} a deep-show run of the #4393 sceneOf10k scenario on one thread`, () => {
  before(() => { builtDeepShow(); }, { timeout: TIMEOUT });

  test(`${ID[1]} the deep_show call of the 10,000-item scene takes under 1 s at DEEP_THREADS=1 on a reference Mac`, () => {
    const env = ONE_THREAD();
    const once = () => STAGES[STAGE](env).ms - startupMs(env);
    once();
    const runs = [], idle = [], loads = [];
    for (let k = 0; k < 5; k++) {
      const start = loadavg()[0], mark = idleMark();
      runs.push(once());
      idle.push(idleSince(mark));
      loads.push({ start, end: loadavg()[0] });
    }
    const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: fingerprint(), loads, idle });
    const shown = `deep_show call ms at DEEP_THREADS=1 (stage time less an empty run's): ${runs.map((x) => x.toFixed(0)).join(', ')} against ${LIMIT_MS}; load ${JSON.stringify(loads)}; idle cores ‰ ${JSON.stringify(idle)}`;
    console.log(`${verdict.status} ${shown}${verdict.reason ? `: ${verdict.reason}` : ''}`);
    assert.equal(verdict.status, 'PASS', `${verdict.status}: ${shown}${verdict.reason ? `: ${verdict.reason}` : ''}`);
  }, { timeout: TIMEOUT });
});
