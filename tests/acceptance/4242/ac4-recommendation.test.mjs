import test from 'node:test';
import { caught } from './planted.mjs';
import { holds, readSpike, recommendationProblems } from './spike.mjs';

const AC4 = 'AC4 #4242.842971e1';

test(`${AC4} the record recommends one way, drafted as the following task with its document fields, a caps() sentence the backend doesn't yet declare and its kit fixtures, or none with why, and the design's line that these joints run only in kinematic mode is confirmed or put to the owner for change`, () => {
  const { spike, problems } = readSpike();
  holds(AC4, problems);
  holds(AC4, recommendationProblems(spike));
});

test('planted for AC4: a recommended way that confirms the kinematic-only line, a draft with no box to tick, a draft without its caps() sentence, a caps() sentence already declared, a misquoted design line and none recommended with no why are caught', () => {
  caught(recommendationProblems, ({ record }) => { record.design_line = { line: record.design_line.line, call: 'confirmed' }; }, /the coupling way is recommended, so the design line .* can't stay/);
  caught(recommendationProblems, ({ files }) => { files.set('docs/spikes/4242/draft.md', files.get('docs/spikes/4242/draft.md').replace(/- \[ \] /g, '- ')); }, /has no ### Acceptance criteria with a box to tick/);
  caught(recommendationProblems, ({ files }) => { files.set('docs/spikes/4242/draft.md', files.get('docs/spikes/4242/draft.md').replace(/caps\(\) declares: .*/, 'caps() changes.')); }, /the draft doesn't hold the caps\(\) sentence/);
  caught(recommendationProblems, ({ record }) => { record.recommendation.caps = 'It runs gear, rack, pulley and path joints only in kinematic mode.'; }, /the recommended caps\(\) sentence is one .* already declares at main/);
  caught(recommendationProblems, ({ record }) => { record.design_line.line = 'Gear joints run only in kinematic mode'; }, /the design line "Gear joints run only in kinematic mode" is not in/);
  caught(recommendationProblems, ({ record }) => { record.recommendation = { way: null }; record.design_line = { line: record.design_line.line, call: 'confirmed' }; }, /recommends no way and gives no why/);
});
