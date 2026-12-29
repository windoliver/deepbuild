import assert from 'node:assert/strict';
import test from 'node:test';
import { LIMIT, builds, proof, reading, repositoryForRuns, runThrough } from './helpers.mjs';

const USES = "import { aSecond, note, spend, untilStopped } from '../tools/notes.mjs';\n";
const PROOF_OF_1000_SECONDS = `${USES}note('proof starts');
spend(1_000);
await aSecond();
note('proof ends');
console.log('PASS before: each test fails on a wrong program');
`;

test('#6506.10c6cd9d a run whose checkout lists 39 wrong programs and whose proof step runs in a tree that lists 20 reads BLOCKED at 4440 s and does not run the proof', LIMIT, (t) => {
  const box = repositoryForRuns(t, 39, { listedAtHead: 20, onHead: { 'scripts/proof.mjs': PROOF_OF_1000_SECONDS } });
  const ran = runThrough(box, 'i47fewer', [builds, proof(4440)]);
  assert.equal(ran.state, 'BLOCKED', `the count was not taken again from the proof's own tree${ran.shown}`);
  assert.match(ran.result, /\b(?:3600|4440)\b|wrong program|past the testing hour/, `the run is BLOCKED for another reason than the proof's bound${ran.shown}`);
  assert.ok(!ran.notes.includes('proof starts'), `the proof ran${ran.shown}`);
});

test('#6506.80f51002 once the hour is spent, a test and a lane before the proof and a lane after it read INCONCLUSIVE and do not run, while the proof runs through 1000 s of its longer bound', LIMIT, (t) => {
  const box = repositoryForRuns(t, 39, { onHead: {
    'scripts/spends.mjs': `${USES}note('spends');\nspend(3_600);\nuntilStopped();\n`,
    'scripts/late.mjs': `${USES}note('a late lane ran');\n`,
    'tests/late.test.mjs': `import test from 'node:test';\n${USES}note('a late test ran');\ntest('passes', () => {});\n`,
    'scripts/proof.mjs': PROOF_OF_1000_SECONDS,
  } });
  const ran = runThrough(box, 'i47late', [
    builds, reading('spends-the-hour', 'lane', ['node', 'scripts/spends.mjs'], 3600),
    reading('late-test', 'test', ['node', '--test', 'tests/late.test.mjs'], 60), reading('late-lane', 'lane', ['node', 'scripts/late.mjs'], 60),
    proof(4440), reading('lane-after-proof', 'lane', ['node', 'scripts/late.mjs'], 60),
  ]);
  const { 'spends-the-hour': spender, ...states } = ran.states;
  assert.deepEqual(states, { builds: 'PASS', 'late-test': 'INCONCLUSIVE', 'late-lane': 'INCONCLUSIVE', proof: 'PASS', 'lane-after-proof': 'INCONCLUSIVE' }, `steps after the spent hour read other states${ran.shown}`);
  assert.deepEqual(ran.notes, ['builds', 'spends', 'proof starts', 'proof ends'], `other steps ran than the build, the one that spends the hour and the proof${ran.shown}`);
});

test('#6506.2687f7c8 a proof step still at work past the hour and stopped at its bound of 4440 s reads INCONCLUSIVE, though it printed a PASS line', LIMIT, (t) => {
  const box = repositoryForRuns(t, 39, { onHead: { 'scripts/proof.mjs': `${USES}note('proof starts');
console.log('PASS guard: no check is weakened');
spend(4_000);
await aSecond();
note('at work past the hour');
spend(440);
for (let second = 0; second < 10; second++) await aSecond();
note('at work past its bound');
untilStopped();
` } });
  const ran = runThrough(box, 'i47longer', [builds, proof(4440)]);
  assert.deepEqual(ran.states, { builds: 'PASS', proof: 'INCONCLUSIVE' }, `the proof stopped at its longer bound reads otherwise${ran.shown}`);
  assert.deepEqual(ran.notes, ['builds', 'proof starts', 'at work past the hour'], `the proof was not stopped at its longer bound${ran.shown}`);
});
