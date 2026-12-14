import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, criterion, isFirstPressOf, isReleaseOf, isRepeatOf, listed, none, prebuildShow, release, same, stick, trigger, useTemp, type Entry } from './helpers.ts';
import { JUMP, LAST_STEP, LOST_AT, PRESSED_AT, RATES, foldProgram, heldPiece, heldThenLost } from './fixtures.ts';
import { exportBundle, useWeb } from './web.ts';

const CRITERION = 'With focus unchanged, hold south on pad 0 for a release-enabled action with repeats, fully tilt the left stick and pull the right trigger. First observe the pad missing at step 30. The track at 30 contains one release for that action, one left-stick (0, 0) and one right-trigger 0. No repeats from that press occur later. Another empty poll adds nothing.';
const AC = criterion(1, CRITERION);

prebuildShow();
const temp = useTemp();
const web = useWeb();

const AT_LOSS = [release(JUMP), stick('left', 0, 0), trigger('r2', 0)];
const sorted = (entries: Entry[]): string[] => entries.map((e) => JSON.stringify(e.value)).sort();

function lossFailures(entries: Entry[], hz: number): string[] {
  const failures: string[] = [];
  const at = (k: number): Entry[] => entries.filter((e) => e.step === k);
  if (!entries.some((e) => isFirstPressOf(e, JUMP) && e.step === PRESSED_AT)) failures.push(`${hz} Hz: south held from step ${PRESSED_AT} writes no press of jump there; the track holds ${listed(entries)}`);
  if (!entries.some((e) => isRepeatOf(e, JUMP) && e.step < LOST_AT)) failures.push(`${hz} Hz: jump's held south writes no repeat before step ${LOST_AT}; the track holds ${listed(entries)}`);
  if (!same(sorted(at(LOST_AT)), AT_LOSS.map((v) => JSON.stringify(v)).sort())) failures.push(`${hz} Hz: the track at step ${LOST_AT}, where pad 0 is first observed missing, holds ${listed(at(LOST_AT))}; want exactly one release of jump, one left stick (0, 0) and one r2 trigger 0`);
  const later = entries.filter((e) => e.step > LOST_AT);
  if (later.some((e) => isRepeatOf(e, JUMP))) failures.push(`${hz} Hz: repeats of the lost press after step ${LOST_AT}: ${listed(later.filter((e) => isRepeatOf(e, JUMP)))}`);
  if (later.length) failures.push(`${hz} Hz: the empty polls after step ${LOST_AT} write ${listed(later)}; want nothing`);
  if (entries.filter((e) => isReleaseOf(e, JUMP)).length !== 1) failures.push(`${hz} Hz: the track holds ${entries.filter((e) => isReleaseOf(e, JUMP)).length} releases of jump; want one`);
  return failures;
}

describe(`${AC} a held standard pad that goes missing`, () => {
  it(`${AC} at 30, 60 and 120 Hz display schedules the track at step 30 holds one release of jump, a left stick (0, 0) and an r2 trigger 0, and nothing after`, async () => {
    const out = join(temp(), 'bundle');
    const program = foldProgram();
    exportBundle(temp(), DOC(1), heldPiece(program), [program], [], out, 'the held-actions fixture');
    const tracks = new Map<number, Entry[]>();
    const failures: string[] = [];
    for (const hz of RATES) {
      const page = await web.open(out, `the held-actions fixture at ${hz} Hz`);
      await page.start([heldThenLost()], hz);
      await page.runTo(LAST_STEP, `${hz} Hz`);
      const played = await page.probe(`${hz} Hz, step ${LAST_STEP}`);
      tracks.set(hz, played.entries);
      failures.push(...lossFailures(played.entries, hz));
    }
    none(failures, 'pad 0 lost at step 30 while holding south, the left stick and r2');
    const key = (entries: Entry[]): string[] => entries.map((e) => `${e.t} ${e.control} ${JSON.stringify(e.value)}`);
    for (const hz of RATES) expect(key(tracks.get(hz)!), `the track at ${hz} Hz equals the track at 60 Hz: the observation step stays fixed`).toEqual(key(tracks.get(60)!));
  });
});
