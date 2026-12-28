import { describe, expect, it } from 'vitest';
import { CENTRE, FLICKS, Script, TIMEOUT, atSeconds, cameraOf, criterion, none, poseText, presented, runShow, scenario, turnBetween, useShow, useTemp, type Pose, type V2 } from './helpers.ts';
import { TURN, turntable } from './fixtures.ts';

const CRITERION = 'A drag released at 600 px/s with `fling {decay: 0.3}` turns the azimuth as a₀ + v·τ·(1 − e^(−t/τ)) within 1e-6°, and the pose 0.5 s after release is bit-identical at 30, 60 and 144 Hz. A planted per-frame lerp (factor 0.05) differs between 30 and 144 Hz and fails, naming both poses. A new press stops the fling at once';
const AC = criterion(1, CRITERION);

const bin = useShow();
const temp = useTemp();
const TAU = 0.3;
const PX_PER_S = 600;
const V = PX_PER_S * TURN;
const STEP = FLICKS / 120;
const STEP_PX = PX_PER_S / 120;
const MOVES = 12;
const PRESS_AT = 127 * STEP;
const RELEASE_AT = PRESS_AT + (MOVES + 1) * STEP;
const SIXTH = 1 / 6;
const AFTER = [SIXTH, 2 * SIXTH, 0.5, 1, 2];
const HALF_SECOND = AFTER.indexOf(0.5);
const RATES = [30, 60, 144];
const flung = (a0: number, sign: number, t: number): number => a0 + sign * V * TAU * (1 - Math.exp(-t / TAU));

interface Released { down: Pose; up: Pose; sign: number; after: Pose[]; pressed?: { at: Pose; later: Pose[] } }
function release(hz: number, pressAgainAfter?: number): Released {
  const f = turntable(1, { fling: { decay: TAU } });
  const s = new Script();
  const shown = s.present(f.id, f.document);
  const down = s.down(CENTRE, PRESS_AT);
  for (let k = 1; k <= MOVES; k++) s.move([CENTRE[0] + STEP_PX * k, CENTRE[1]], PRESS_AT + k * STEP);
  const up = s.up([CENTRE[0] + STEP_PX * (MOVES + 1), CENTRE[1]], RELEASE_AT);
  const again = pressAgainAfter === undefined ? -1 : s.down([CENTRE[0] + STEP_PX * (MOVES + 1), CENTRE[1]] as V2, RELEASE_AT + atSeconds(pressAgainAfter));
  const reads = (pressAgainAfter === undefined ? AFTER : [pressAgainAfter + 0.5, pressAgainAfter + 1]).map((t) => s.scope(RELEASE_AT + atSeconds(t)));
  const what = `AC1 a drag released at 600 px/s on a ${hz} Hz display${pressAgainAfter === undefined ? '' : `, pressed again ${pressAgainAfter.toFixed(4)} s after`}`;
  const r = runShow(bin(), scenario(temp(), f.id, s.calls, { hz }), what);
  presented(r[shown], `${what}: the crate with fling {decay: 0.3}`);
  const d = cameraOf(r[down], `${what}: the press`);
  const u = cameraOf(r[up], `${what}: the release`);
  const turned = turnBetween(d.azimuth, u.azimuth);
  expect(Math.abs(Math.abs(turned) - STEP_PX * (MOVES + 1) * TURN), `${what}: the drag itself turns ${STEP_PX * (MOVES + 1)} px × ${TURN}°/px before it is released, from ${d.azimuth} to ${u.azimuth}`).toBeLessThan(1e-9);
  const after = reads.map((i, k) => cameraOf(r[i], `${what}: ${k}`));
  return { down: d, up: u, sign: Math.sign(turned), after, ...(again >= 0 ? { pressed: { at: cameraOf(r[again], `${what}: the second press`), later: after } } : {}) };
}

describe(`${AC} a drag released at 600 px/s with fling {decay: 0.3}`, () => {
  it(`${AC} the azimuth after release follows a₀ + v·τ·(1 − e^(−t/τ)) within 1e-6° and the pose 0.5 s after release is bit-identical at 30, 60 and 144 Hz`, () => {
    const runs = RATES.map((hz) => ({ hz, run: release(hz) }));
    const failures: string[] = [];
    const [slow, , fast] = runs;
    const a = JSON.stringify(slow!.run.after[HALF_SECOND]!.raw);
    const b = JSON.stringify(fast!.run.after[HALF_SECOND]!.raw);
    if (a !== b) failures.push(`the pose 0.5 s after release differs between 30 Hz and 144 Hz: at 30 Hz ${poseText(slow!.run.after[HALF_SECOND]!)}; at 144 Hz ${poseText(fast!.run.after[HALF_SECOND]!)}`);
    for (const { hz, run } of runs) {
      if (JSON.stringify(run.after[HALF_SECOND]!.raw) !== a) failures.push(`the pose 0.5 s after release at ${hz} Hz is ${poseText(run.after[HALF_SECOND]!)}, not the 30 Hz pose ${poseText(slow!.run.after[HALF_SECOND]!)}`);
      AFTER.forEach((t, k) => {
        const want = flung(run.up.azimuth, run.sign, t);
        const got = run.after[k]!.azimuth;
        if (!(Math.abs(turnBetween(want, got)) <= 1e-6)) failures.push(`at ${hz} Hz, ${t.toFixed(4)} s after release the azimuth is ${got}°, want a₀ + v·τ·(1 − e^(−t/τ)) = ${run.up.azimuth} ${run.sign < 0 ? '−' : '+'} ${V}·${TAU}·(1 − e^(−${t.toFixed(4)}/${TAU})) = ${want}°`);
      });
    }
    none(failures, 'AC1 the fling after a 600 px/s release');
  }, TIMEOUT);

  it(`${AC} a new press 1/6 s after release stops the fling at once, holding the pose it had reached`, () => {
    const run = release(60, SIXTH);
    const want = flung(run.up.azimuth, run.sign, SIXTH);
    const held = run.pressed!;
    const failures: string[] = [];
    if (!(Math.abs(turnBetween(want, held.at.azimuth)) <= 1e-6)) failures.push(`at the new press, 1/6 s after release, the azimuth is ${held.at.azimuth}°, want the fling's ${want}°`);
    held.later.forEach((p, k) => {
      if (JSON.stringify(p.raw) !== JSON.stringify(held.at.raw)) failures.push(`${[0.5, 1][k]} s after the new press the pose is ${poseText(p)}, not the pose at the press ${poseText(held.at)}`);
    });
    none(failures, 'AC1 a new press stops the fling');
  }, TIMEOUT);
});
