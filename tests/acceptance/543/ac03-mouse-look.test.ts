import { describe, expect, it } from 'vitest';
import {
  DOC, LOCK_SURFACE, Script, TIMEOUT, appendedOf, atStep, criterion, heldText, lockOf, logicOf, lookFailures, looksOn, named, none, num, numbersAt, prebuild, presented, runInput,
  runShow, scenario, trackOf, transcriptText, useTemp, type JsonObject,
} from './helpers.ts';
import { lookDoc, lookOnlyDoc } from './fixtures.ts';

const CRITERION = "Mouse look, through the input seam's test backend: on an actions control with look, a press in the view locks the pointer and writes no entry; motions of (3.5, −1.25) px and (0.5, 0) px stamped on one step of a 60 Hz logic item write one look entry (64, −20), which the logic reads as tag 2, 0, 64 and −20; the same recorded motions replayed at 30, 60 and 120 frames a second give one track hash; and a planted look that rounds each step's sum to whole px writes (64, −16) and fails, naming the entry";
const AC = criterion(3, CRITERION);

prebuild('deep-show', 'deep-input');
const temp = useTemp();

const D = DOC(1);
const CENTRE: [number, number] = [240, 120];
const LOCK_STEP = 280;
const K = 300;
const MOTIONS: [number, number][] = [[3.5, -1.25], [0.5, 0]];
const WANT = { dx: 64, dy: -20 };
const sixteenths = (px: number): number => Math.round(px * 16);
const RATES = [30, 60, 120];

describe(`${AC} mouse look through the input seam's test backend`, () => {
  it(`${AC} on an actions control with look, a press in the view locks the pointer and writes no entry; motions of (3.5, −1.25) px and (0.5, 0) px stamped on one step of a 60 Hz logic item write one look entry (64, −20), which the logic reads as tag 2, 0, 64 and −20`, () => {
    expect([MOTIONS.reduce((a, m) => a + sixteenths(m[0]), 0), MOTIONS.reduce((a, m) => a + sixteenths(m[1]), 0)], 'each motion rounded to 1/16 px, then summed').toEqual([WANT.dx, WANT.dy]);
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, lookDoc(evidence));
    const press = s.click(CENTRE, atStep(LOCK_STEP));
    const locked = s.lock();
    s.motion([0, 0], atStep(K - 10));
    s.motion(MOTIONS[0]!, atStep(K + 0.25));
    s.motion(MOTIONS[1]!, atStep(K + 0.5));
    const track = s.track(D, atStep(K + 6));
    const logic = s.logic(D, K + 20);
    const r = runShow(scenario(evidence, [{ doc: D }], s.calls), 'the look piece with a press and two motions on step 300', LOCK_SURFACE);
    presented(r[shown]!, 'the look piece, class work_product');

    const failures: string[] = [];
    for (const [i, what] of [[press, 'the press in the view'], [press + 1, 'its release']] as const) {
      for (const e of appendedOf(r[i]!, what)) failures.push(`${what} writes ${named(e)}; the press that locks the pointer writes no entry`);
    }
    const state = lockOf(r[locked]!, 'after the press');
    if (state.held?.control !== 'moves' || state.held.panel !== 'p1') failures.push(`after the press in the view the pointer is ${heldText(state)}, want locked to moves in p1`);
    const serial = num(r[press]!['serial'], 'the press\'s serial');
    const lock = state.transcript[0];
    if (state.transcript.length !== 1 || lock?.event !== 'lock' || lock.cause !== 'press' || lock.control !== 'moves' || lock.serial !== serial || lock.t !== s.atOf(press)) failures.push(`the transcript after the press is ${transcriptText(state)}, want one lock of moves by the press, at the press's flick with its serial ${serial}`);
    const held = trackOf(r[track]!, 'the track after step 300');
    failures.push(...lookFailures(looksOn(held.entries, 'moves'), [{ ...WANT, step: K }], 'motions (3.5, −1.25) and (0.5, 0) px on step 300'));
    const others = held.entries.filter((e) => !looksOn([e], 'moves').length);
    if (others.length) failures.push(`the track also holds ${others.map(named).join('; ')}`);
    none(failures, 'the lock and the look entry');

    const steps = logicOf(r[logic]!, 'the logic run');
    const reading = steps.filter((st) => (st.arrays['rules.count']?.[0] ?? 0) !== 0);
    expect(reading.map((st) => st.step).filter((k) => k < K || k > K + 2), 'the steps outside 300 to 302 that read an entry of moves').toEqual([]);
    expect(reading.length, `one step reads the look entry (steps ${reading.map((st) => st.step).join(', ') || 'none'})`).toBe(1);
    expect(numbersAt(steps, reading[0]!.step, 'rules.first'), `step ${reading[0]!.step} reads the look entry's 16 B as tag 2, 0, dx 64 and dy −20`).toEqual([2, 0, 64, -20]);
  }, TIMEOUT);

  it(`${AC} the same recorded motions replayed at 30, 60 and 120 frames a second give one track hash`, () => {
    const more: [number, [number, number]][] = [[K + 2 + 1 / 3, [1.25, 0.5]], [K + 3 + 2 / 3, [-2, 0.75]]];
    const ops: JsonObject[] = [
      { op: 'look', delta: MOTIONS[0]!, t: atStep(K + 0.25) }, { op: 'look', delta: MOTIONS[1]!, t: atStep(K + 0.5) },
      ...more.map(([k, delta]) => ({ op: 'look', delta, t: atStep(k) })),
      { op: 'advance', t: atStep(K + 30) },
    ];
    const want = [{ ...WANT, step: K }, { dx: 20, dy: 8, step: K + 2 }, { dx: -32, dy: 12, step: K + 3 }];
    const runs = runInput(lookOnlyDoc(), RATES, ops, 'the recorded motions');
    const failures: string[] = [];
    runs.forEach((run) => failures.push(...lookFailures(looksOn(run.track, 'moves'), want, `at ${run.fps} frames a second`)));
    for (const run of runs.slice(1)) {
      const a = runs[0]!;
      if (run.hash === a.hash) continue;
      const k = Array.from({ length: Math.max(a.track.length, run.track.length) }, (_, j) => j).find((j) => JSON.stringify(a.track[j]) !== JSON.stringify(run.track[j]));
      failures.push(k === undefined
        ? `the track hashes differ at ${a.fps} and ${run.fps} frames a second (${a.hash}, ${run.hash}) with the same entries`
        : `entry ${k} differs: at ${a.fps} frames a second ${a.track[k] ? named(a.track[k]!) : 'no entry'}, at ${run.fps} ${run.track[k] ? named(run.track[k]!) : 'no entry'}`);
    }
    none(failures, 'the recorded motions at 30, 60 and 120 frames a second');
  }, TIMEOUT);
});
