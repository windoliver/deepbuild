import assert from 'node:assert/strict';
import test from 'node:test';
import { AC, checkCore, checkWithModules, envelope, refusedAt, shown } from './helpers.mjs';

const BUILDS = [
  ['in the core\'s own build, which holds no canvas module and so no motion module', checkCore],
  ['in a build that holds the motion module', checkWithModules],
];

for (const [build, check] of BUILDS) {
  for (const [name, seed] of [['-1', -1], ['"x"', 'x']]) {
    test(`${AC.ac5} seed ${name} is refused naming seed by the core check ${build}`, { timeout: 3_600_000 }, () => {
      const [result, good] = check([
        envelope('closed-seed-wrong', { seed }),
        envelope('closed-seed-good', { seed: 7 }),
      ]);
      assert.deepEqual(refusedAt(good, 'seed').at, [], `seed 7 raises nothing at seed: ${shown(good.issues)}`);
      const { hit } = refusedAt(result, 'seed');
      assert.ok(hit, `seed: ${name} is refused at seed; the check returned ${shown(result.issues)}`);
      assert.equal(result.ok, false, 'a refused document does not check clean');
    });
  }
}
