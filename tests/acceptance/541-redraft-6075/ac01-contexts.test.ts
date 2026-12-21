import { describe, expect, it } from 'vitest';
import { CONTEXT_ACTIONS, contextControls, logicItem, piece } from './fixtures.ts';
import {
  actionEntry, appendedOf, atStep, criterion, DOC, indexByName, ints, isObject, logicOf, named, prebuild, presented, putEvidence, runShow, same, scenario,
  Script, show, useTemp, word, type JsonObject,
} from './helpers.ts';
import { MODE_FLIPS_AT, MODE_WRITES, modeProgram } from './programs.ts';

const AC = criterion(1, `An actions control with contexts walk (W: north, I: inventory) and menu (W: up, Esc: close), picked by a logic array mode: a W press at step 100 with mode 0 writes north's index, the logic sets mode 1 at step 150, and a W press at step 200 writes up's index, the same on replay; two actions holding W in one context are refused at check, naming both; and a planted control that resolves every press in context 0 writes north at step 200 and fails, naming the entry`);

const NORTH = indexByName(CONTEXT_ACTIONS, 'north');
const UP = indexByName(CONTEXT_ACTIONS, 'up');
const STEPS = 300;

prebuild('deep-show');
const temp = useTemp();

function played(evidence: string): { appended: ReturnType<typeof appendedOf>[]; record: ReturnType<typeof logicOf>; replay: ReturnType<typeof logicOf> } {
  const program = modeProgram();
  putEvidence(evidence, program.bytes);
  const doc = DOC(1);
  const document = piece('contexts', contextControls(), [logicItem('rules', program, MODE_WRITES, ['moves'])], [program]);
  const s = new Script();
  const shown = s.present(doc, document);
  const first = s.press('KeyW', 'w', atStep(100));
  const second = s.press('KeyW', 'w', atStep(200));
  const recorded = s.logic(doc, STEPS);
  const replies = runShow(scenario(evidence, doc, s.calls), 'the contexts fixture');
  presented(replies[shown]!, 'the contexts fixture');
  const record = logicOf(replies[recorded]!, 'the record');
  const again = new Script();
  const reshown = again.present(doc, document);
  const replayed = again.logic(doc, STEPS, { track: record.track });
  const replayReplies = runShow(scenario(evidence, doc, again.calls), 'the replay in a fresh replica');
  presented(replayReplies[reshown]!, 'the contexts fixture in the replay');
  return {
    appended: [appendedOf(replies[first]!, 'the W press at step 100'), appendedOf(replies[second]!, 'the W press at step 200')],
    record,
    replay: logicOf(replayReplies[replayed]!, 'the replay'),
  };
}

describe('#541 criterion 1, redrafted for actions numbered by name (#6075)', () => {
  it(`${AC}: a W press writes north's index (by name) under mode 0 and up's index under mode 1, read alike by the logic item on replay`, () => {
    expect([NORTH, UP], 'north and up as code-point order of close, inventory, north, up numbers them').toEqual([2, 3]);
    const { appended, record, replay } = played(temp());
    expect(ints(record, MODE_FLIPS_AT - 1, 'rules.mode', 'the record'), 'mode is 0 the step before the logic flips it').toEqual([0]);
    expect(ints(record, MODE_FLIPS_AT, 'rules.mode', 'the record'), 'the logic sets mode 1 at step 150').toEqual([1]);
    const want = [{ step: 100, index: NORTH, name: 'north' }, { step: 200, index: UP, name: 'up' }];
    want.forEach(({ step, index, name }, i) => {
      const got = appended[i]!.filter((e) => e.control === 'moves');
      expect(got.length, `the W press at step ${step} writes one entry, got ${got.map(named).join('; ') || 'none'}`).toBe(1);
      expect(same(got[0]!.value, actionEntry(index)), `${named(got[0]!)} holds ${name}'s index ${index}`).toBe(true);
      expect(got[0]!.step, `${named(got[0]!)} is stamped at step ${step}`).toBe(step);
    });
    for (const [run, what] of [[record, 'the record'], [replay, 'the replay']] as const) {
      for (const { step, index, name } of want) {
        expect(ints(run, step, 'rules.first', what), `${what}: the logic item reads ${name}'s index ${index} at step ${step}`).toEqual([0, index, 0, 0]);
      }
    }
    const hashes = (run: typeof record): unknown[] => run.steps.map((s) => s.hash);
    expect(same(hashes(replay), hashes(record)), 'the replay steps to the record\'s hashes').toBe(true);
  });

  it(`${AC}: two actions holding W in one context are refused at check, naming both`, () => {
    const evidence = temp();
    const program = modeProgram();
    putEvidence(evidence, program.bytes);
    const doc = DOC(2);
    const s = new Script();
    const shown = s.present(doc, piece('shared-w', contextControls({ sprint: { keys: ['KeyW'] } }), [logicItem('rules', program, MODE_WRITES, ['moves'])], [program]));
    const reply = runShow(scenario(evidence, doc, s.calls), 'the shared-W fixture')[shown]!;
    expect(reply['outcome'], `the document whose walk context holds W on north and on sprint is refused at check: ${show(reply, 2000)}`).toBe('refused');
    const issues = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter(isObject) as JsonObject[];
    const naming = issues.filter((i) => i['severity'] === 'error' && word('north').test(show(i, 4000)) && word('sprint').test(show(i, 4000)));
    expect(naming.length, `an error issue names both north and sprint: ${show(issues, 2000)}`).toBeGreaterThan(0);
  });
});
