import { describe, expect, it } from 'vitest';
import {
  DOC, Script, actionEntry, appendedOf, atStep, controlEntries, criterion, ints, isObject, logicOf, named, none, prebuild, presented, putEvidence, runShow, same, scenario, show,
  useTemp, word, type Entry, type JsonObject, type LogicRun,
} from './helpers.ts';
import { CONTEXT_ACTIONS, contextControls, logicItem, piece } from './fixtures.ts';
import { MODE_FLIPS_AT, MODE_WRITES, modeProgram } from './programs.ts';

const CRITERION = "An actions control with contexts walk (W: north, I: inventory) and menu (W: up, Esc: close), picked by a logic array mode: a W press at step 100 with mode 0 writes north's index, the logic sets mode 1 at step 150, and a W press at step 200 writes up's index, the same on replay; two actions holding W in one context are refused at check, naming both; and a planted control that resolves every press in context 0 writes north at step 200 and fails, naming the entry";
const AC = criterion(1, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const STEPS = 260;
const PRESSES = [
  { step: 100, context: 'walk', mode: 0, action: 'north' },
  { step: 200, context: 'menu', mode: 1, action: 'up' },
] as const;
const indexOf = (action: string): number => CONTEXT_ACTIONS.indexOf(action as typeof CONTEXT_ACTIONS[number]);
const actionNamed = (value: unknown): string => {
  const index = isObject(value as JsonObject) ? (value as JsonObject)['action'] : null;
  return typeof index === 'number' && CONTEXT_ACTIONS[index] ? `${CONTEXT_ACTIONS[index]} (index ${index})` : `no action of the control (${show(value, 120)})`;
};

function contextsPiece(evidence: string, walk: JsonObject = {}): JsonObject {
  const program = modeProgram();
  putEvidence(evidence, program.bytes);
  return piece('contexts', contextControls(walk), [logicItem('rules', program, MODE_WRITES, ['moves'])], [program]);
}

interface Play { written: Entry[][]; run: LogicRun }
function play(): Play {
  const evidence = temp();
  const s = new Script();
  const shown = s.present(DOC(1), contextsPiece(evidence));
  const presses = PRESSES.map((p) => s.press('KeyW', 'w', atStep(p.step)));
  const logic = s.logic(DOC(1), STEPS);
  const r = runShow(scenario(evidence, DOC(1), s.calls), 'the contexts fixture played with two W presses');
  presented(r[shown]!, 'the contexts fixture');
  return { written: presses.map((i, n) => appendedOf(r[i]!, `the W press at step ${PRESSES[n]!.step}`)), run: logicOf(r[logic]!, 'the logic run after the presses') };
}
function replay(track: JsonObject[]): LogicRun {
  const evidence = temp();
  const s = new Script();
  const shown = s.present(DOC(2), contextsPiece(evidence));
  const logic = s.logic(DOC(2), STEPS, { track });
  const r = runShow(scenario(evidence, DOC(2), s.calls), 'the recorded track replayed in a fresh process');
  presented(r[shown]!, 'the contexts fixture, for the replay');
  return logicOf(r[logic]!, 'the replay');
}

function readFailures(run: LogicRun, what: string): string[] {
  const failures: string[] = [];
  const reading = run.steps.filter((s) => (s.arrays['rules.count']?.[0] ?? 0) !== 0);
  if (reading.length !== PRESSES.length) failures.push(`${what}: ${reading.length} steps read an entry of moves (steps ${reading.map((s) => s.step).join(', ')}), want ${PRESSES.length}`);
  PRESSES.forEach((p, n) => {
    const s = reading[n];
    if (!s) return;
    const first = ints(run, s.step, 'rules.first');
    if (s.step !== p.step && s.step !== p.step + 1) failures.push(`${what}: the entry of the press at step ${p.step} is read at step ${s.step}`);
    if (!same(first, [0, indexOf(p.action), 0, 0])) failures.push(`${what}: step ${s.step} reads the entry of the press at step ${p.step} as [${first.join(', ')}], want [0, ${indexOf(p.action)}, 0, 0]: tag 0, ${p.action}'s index, repeat 0, 0`);
  });
  return failures;
}

describe(`${AC} contexts a logic array picks`, () => {
  it(`${AC} a W press at step 100 with mode 0 writes north's index, and after the logic sets mode 1 at step 150 a W press at step 200 writes up's index`, () => {
    const { written, run } = play();
    expect([ints(run, MODE_FLIPS_AT - 1, 'rules.mode'), ints(run, MODE_FLIPS_AT, 'rules.mode')], `the fixture's logic holds mode 0 through step ${MODE_FLIPS_AT - 1} and sets mode 1 at step ${MODE_FLIPS_AT}`).toEqual([[0], [1]]);
    const failures: string[] = [];
    PRESSES.forEach((p, n) => {
      const what = `the W press at step ${p.step}, with mode ${p.mode} (context ${p.context})`;
      const entries = written[n]!;
      if (entries.length !== 1) { failures.push(`${what} writes ${entries.length} entries (${entries.map(named).join('; ')}), want one entry holding ${p.action}'s index ${indexOf(p.action)}`); return; }
      const e = entries[0]!;
      if (e.control !== 'moves' || !same(e.value, actionEntry(indexOf(p.action)))) failures.push(`${what}: ${named(e)} holds ${actionNamed(e.value)}, want ${p.action} (index ${indexOf(p.action)}) with repeat 0`);
      if (e.step < p.step || e.step > p.step + 1) failures.push(`${what}: ${named(e)} is stamped outside steps ${p.step} to ${p.step + 1}`);
      if (e.writer !== 'you' || e.serial === null) failures.push(`${what}: ${named(e)} is not stamped as yours with a gesture serial (writer ${e.writer}, serial ${String(e.serial)})`);
    });
    none(failures, 'the entries the two W presses write');
    none(readFailures(run, 'the run'), 'what the logic item read of the two presses');
  });

  it(`${AC} the same on replay: the recorded track read again holds the same two entries, and the logic reads north then up from it`, () => {
    const { run } = play();
    const again = replay(run.track);
    const recorded = controlEntries(run.track, 'moves', 'the recorded track');
    const replayed = controlEntries(again.track, 'moves', 'the replay\'s track');
    expect(replayed.map((e) => ({ t: e.t, value: e.value })), `the replay's track holds the recorded entries of moves (${recorded.map(named).join('; ')}), got ${replayed.map(named).join('; ')}`).toEqual(recorded.map((e) => ({ t: e.t, value: e.value })));
    none(readFailures(again, 'the replay'), 'what the logic item read on replay');
    const differs = run.steps.find((s, i) => !same(s.hash, again.steps[i]?.hash ?? null));
    expect(differs?.step ?? null, 'the first step whose hash differs between the run and its replay').toBeNull();
  });

  it(`${AC} two actions holding W in one context are refused at check, naming both`, () => {
    const evidence = temp();
    const s = new Script();
    const shown = s.present(DOC(3), contextsPiece(evidence, { sprint: { keys: ['KeyW'] } }));
    const r = runShow(scenario(evidence, DOC(3), s.calls), 'north and sprint both holding W in walk');
    const reply = r[shown]!;
    expect(reply['outcome'], `the document whose walk context holds W on north and on sprint is refused at check: ${show(reply, 2000)}`).toBe('refused');
    const errors = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter((i): i is JsonObject => isObject(i) && i['severity'] === 'error');
    const naming = errors.filter((i) => word('north').test(JSON.stringify(i)) && word('sprint').test(JSON.stringify(i)));
    expect(naming.length, `an error names both actions, north and sprint; the errors: ${show(errors, 2000)}`).toBeGreaterThan(0);
  });
});
