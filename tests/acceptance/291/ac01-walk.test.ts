import { describe, expect, it } from 'vitest';
import {
  DOC, STEP, Script, TIMEOUT, appendedOf, atSeconds, caught, criterion, fmt, isPress, isRelease, listed, logicOf, named, none, prebuild, presented, putEvidence, runInput,
  runShow, scenario, useTemp, valueAt, valuesAt, yours, type Entry, type LogicStep,
} from './helpers.ts';
import { STEP_METRES, TAG, WALK, walkPiece } from './fixtures.ts';

const CRITERION = "Holding W from t = 2.0 s to 3.0 s on a walk action with `release` and no key repeat writes two entries, a press at step 120 and a release at step 180 of a 60 Hz logic item, the same at 30, 60 and 144 frames a second; a fixture logic that moves a body 0.1 m each step the action is held moves it 6.0 m; and a planted control that writes no release leaves the body walking after 3.0 s and fails, naming the action";
const AC = criterion(1, CRITERION);

prebuild('deep-show', 'deep-input');
const temp = useTemp();

const RATES = [30, 60, 144];
const FROM = 2.0;
const TO = 3.0;
const PRESS_STEP = 120;
const RELEASE_STEP = 180;
const STEPS = 240;
const WALKED = 6.0;
const PLANTED = 'actions_writes_no_release';

function entryFailures(entries: Entry[], what: string): string[] {
  const failures: string[] = [];
  const moves = entries.filter((e) => e.control === 'moves');
  if (moves.length !== 2) failures.push(`${what}: the hold writes ${moves.length} entries (${listed(moves)}), want two: walk's press at step ${PRESS_STEP} and its release at step ${RELEASE_STEP}`);
  const [press, release] = moves;
  if (press && (!isPress(press, WALK) || press.t !== PRESS_STEP * STEP)) failures.push(`${what}: the first entry is ${named(press)}, want the press of the action walk (index ${WALK}) at step ${PRESS_STEP}`);
  if (release && (!isRelease(release, WALK) || release.t !== RELEASE_STEP * STEP)) failures.push(`${what}: the second entry is ${named(release)}, want the release of the action walk {"release":${WALK}} at step ${RELEASE_STEP}`);
  for (const e of moves) if (!yours(e)) failures.push(`${what}: ${named(e)} is not yours with a gesture serial (writer ${e.writer}, serial ${String(e.serial)})`);
  if (press && release && press.serial === release.serial) failures.push(`${what}: the release carries the press's serial ${String(press.serial)}; letting go is a gesture with its own serial`);
  return failures;
}

function walkFailures(steps: LogicStep[], what: string): string[] {
  const failures: string[] = [];
  const x = (k: number): number => valueAt(steps, k, 'body', what);
  if (x(PRESS_STEP - 1) !== 0) failures.push(`${what}: the body is at ${fmt(x(PRESS_STEP - 1))} m at step ${PRESS_STEP - 1}, before W goes down`);
  const last = x(STEPS - 1);
  if (Math.abs(last - WALKED) > 1e-9) failures.push(`the action walk ${last > WALKED ? 'is still held after 3.0 s: the body walks on after 3.0 s and' : 'moved the body less than its hold:'} it is at ${fmt(last)} m at step ${STEPS - 1}, want ${WALKED} m, 0.1 m for each of steps ${PRESS_STEP} to ${RELEASE_STEP - 1}`);
  if (x(RELEASE_STEP + 1) !== last) failures.push(`the action walk is still held after 3.0 s: the body moves from ${fmt(x(RELEASE_STEP + 1))} m at step ${RELEASE_STEP + 1} to ${fmt(last)} m at step ${STEPS - 1}`);
  const reads = steps.filter((s) => s.step >= RELEASE_STEP && s.step <= RELEASE_STEP + 1 && (s.arrays['rules.read'] ?? [])[0] === TAG.release);
  if (reads.length !== 1) failures.push(`the action walk: no step from ${RELEASE_STEP} to ${RELEASE_STEP + 1} reads its release as tag 3; the words read there are ${[RELEASE_STEP, RELEASE_STEP + 1].map((k) => `[${valuesAt(steps, k, 'read', what).join(', ')}]`).join(' and ')}`);
  else if (valuesAt(steps, reads[0]!.step, 'read', what).join() !== [TAG.release, WALK, 0, 0].join()) failures.push(`the action walk: step ${reads[0]!.step} reads its release as [${valuesAt(steps, reads[0]!.step, 'read', what).join(', ')}], want [3, ${WALK}, 0, 0]`);
  return failures;
}

function walked(planted?: string): { steps: LogicStep[]; press: Entry[]; release: Entry[] } {
  const evidence = temp();
  const { document, programs } = walkPiece();
  for (const p of programs) putEvidence(evidence, p.bytes);
  const s = new Script();
  const shown = s.present(DOC(1), document);
  const down = s.key('KeyW', 'down', atSeconds(FROM));
  const up = s.key('KeyW', 'up', atSeconds(TO));
  const logic = s.logic(DOC(1), STEPS);
  const r = runShow(scenario(evidence, [{ doc: DOC(1) }], s.calls, planted ? { planted } : {}), `W held from ${FROM} s to ${TO} s on walk${planted ? `, planted ${planted}` : ''}`, planted ? `knows the planted program ${planted} (README: Wrong programs)` : '');
  presented(r[shown]!, 'the walk fixture');
  return { steps: logicOf(r[logic]!, 'the logic run'), press: appendedOf(r[down]!, 'W down'), release: appendedOf(r[up]!, 'W up') };
}

describe(`${AC} a held walk action`, () => {
  it(`${AC} holding W from t = 2.0 s to 3.0 s writes two entries, a press at step 120 and a release at step 180, the same at 30, 60 and 144 frames a second`, () => {
    expect([FROM * 60, TO * 60], 'the steps of a 60 Hz logic item at 2.0 s and 3.0 s').toEqual([PRESS_STEP, RELEASE_STEP]);
    const { document } = walkPiece();
    const ops = [
      { op: 'key', code: 'KeyW', key: 'w', phase: 'down', t: atSeconds(FROM) },
      { op: 'key', code: 'KeyW', key: 'w', phase: 'up', t: atSeconds(TO) },
      { op: 'advance', t: atSeconds(TO + 0.5) },
    ];
    const runs = runInput(document, RATES, ops, 'W held from 2.0 s to 3.0 s on walk with release');
    const failures = runs.flatMap((run) => entryFailures(run.track, `at ${run.fps} frames a second`));
    const hashes = runs.map((run) => run.hash);
    if (new Set(hashes).size !== 1) failures.push(`the track hashes differ between the frame rates: ${runs.map((run) => `${run.fps}: ${run.hash}`).join(', ')}`);
    none(failures, 'the entries of the held walk action');
  }, TIMEOUT);

  it(`${AC} a fixture logic that moves a body 0.1 m each step walk is held moves it 6.0 m`, () => {
    expect(STEP_METRES * (RELEASE_STEP - PRESS_STEP), 'the criterion\'s arithmetic: 60 steps of 0.1 m').toBeCloseTo(WALKED, 9);
    const { steps, press, release } = walked();
    const failures = [...entryFailures([...press, ...release], 'in the app'), ...walkFailures(steps, 'the logic run')];
    none(failures, 'the body the held walk action moves');
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a control that writes no release leaves the body walking after 3.0 s and fails, naming the action`, () => {
    const { steps } = walked(PLANTED);
    const failures = walkFailures(steps, `planted ${PLANTED}`);
    caught(failures, /the action walk is still held after 3\.0 s/, `planted ${PLANTED}`);
    expect(valueAt(steps, STEPS - 1, 'body', 'planted'), `planted ${PLANTED}: the body walks on after 3.0 s, past ${WALKED} m`).toBeGreaterThan(WALKED + 1);
  }, TIMEOUT);
});
