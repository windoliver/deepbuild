import test from 'node:test';
import { caught } from './planted.mjs';
import { holds, pulleyProblems, readSpike } from './spike.mjs';

const AC1 = 'AC1 #4242.d9c21a5f';

test(`${AC1} the report's table gives each of the rope, force and coupling ways at 2:1, 5:1 and 20:1 its heavy weight's acceleration and error against 3.270, 6.540 and 8.876 m/s², its string's greatest stretch in mm and its energy drift as a share of the weight's fall, each worked from a run at 120 Hz and 4 substeps on Rapier 0.36.1 whose world and probe source are attached`, () => {
  const { spike, problems } = readSpike();
  holds(AC1, problems);
  holds(AC1, pulleyProblems(spike));
});

test('planted for AC1: a missing run, an acceleration the samples do not give, a stretch the report hides, gravity off the fixture, a world at 60 Hz and a probe on another Rapier are caught', () => {
  caught(pulleyProblems, ({ record }) => { record.pulley = record.pulley.filter((run) => !(run.way === 'coupling' && run.m1 === 20)); }, /the coupling run at 20:1 is in the record 0 times/);
  caught(pulleyProblems, (spike) => { spike.report = spike.report.replace(/^\| rope \| 2:1 \| [\d.]+ \|/m, '| rope | 2:1 | 3.270 |'); }, /no row for the rope run at 2:1 giving its acceleration 3\.172/);
  caught(pulleyProblems, (spike) => { spike.report = spike.report.replace(/^(\| rope \| 5:1 \|(?: [^|]+ \|){3}) [\d.]+ \|/m, '$1 0.00 |'); }, /no row for the rope run at 5:1 .* greatest stretch 6\.\d\d mm/);
  caught(pulleyProblems, ({ record }) => { record.g = 9.8; }, /the force run at 2:1 has the answer 3\.2667 m\/s² from its masses and g 9\.8, not the issue's 3\.270/);
  caught(pulleyProblems, ({ files, record }) => { files.set(record.pulley[0].world, JSON.stringify({ step_rate: 60, substeps: 4 })); }, /steps at 60 Hz and 4 substeps, not 120 Hz and 4/);
  caught(pulleyProblems, ({ files }) => { files.set('spikes/4242/Cargo.lock', '[[package]]\nname = "rapier3d"\nversion = "0.35.0"\n'); }, /pins rapier3d 0\.35\.0, not 0\.36\.1 alone/);
});
