import test from 'node:test';
import { caught } from './planted.mjs';
import { fixtureProblems, holds, readSpike } from './spike.mjs';

const AC4 = 'AC4 #4284.898dc042';

test(`${AC4} float and integer steps on the GPU read free fall 4.905 m and projectile 10.19 m within 1%, bounce 0.81 m and slide 3.186 m within 3%; float steps repeat on one machine as same_machine, integer steps hash equal on both machines' GPUs and the CPU native and wasm32 as exact`, () => {
  const { record, problems } = readSpike();
  holds(AC4, problems);
  holds(AC4, fixtureProblems(record));
});

test('planted for AC4: a fixture past its tolerance, float steps that do not repeat, integer hashes that differ on wasm32, a class claimed stronger, or no second machine is caught', () => {
  caught(fixtureProblems, ({ record }) => { record.gpu.fixtures.find((r) => r.fixture === 'projectile' && r.steps === 'float').measured_m = 10.19 * 1.012; }, /projectile in float steps on gpu of reference reads 10\.31\d* m, not 10\.19 m within 1%/);
  caught(fixtureProblems, ({ record }) => { record.gpu.fixtures.find((r) => r.fixture === 'bounce' && r.steps === 'float').hashes = ['f1', 'f2']; }, /bounce in float steps on gpu of reference doesn't repeat/);
  caught(fixtureProblems, ({ record }) => { record.gpu.fixtures.find((r) => r.fixture === 'slide' && r.on === 'cpu_wasm32').hashes = ['other']; }, /slide in integer steps hashes differently/);
  caught(fixtureProblems, ({ record }) => { record.gpu.fixtures.find((r) => r.fixture === 'free_fall' && r.steps === 'float').class = 'exact'; }, /free_fall in float steps on gpu of reference computes as exact, not same_machine/);
  caught(fixtureProblems, ({ record }) => { record.machines.second = { blocked: 'no second machine with a GPU beside the reference Mac17,10' }; }, /second machine is BLOCKED: no second machine with a GPU/, 'BLOCKED');
});
