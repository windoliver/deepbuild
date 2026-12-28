import { describe, expect, it } from 'vitest';
import { STEP, actionEntry, atSeconds, criterion, named, none, prebuild, runInput, same, type Entry, type InputRun } from './helpers.ts';
import { piece, repeatControls, sixtyHertz } from './fixtures.ts';

const CRITERION = "Holding W from t = 2.0 s to 3.0 s on an action with key_repeat {delay 0.1 s, rate 10 Hz} writes 10 entries, the press at step 120 and repeats 1 to 9 at steps 126, 132 and so on to 174 of a 60 Hz logic item, the same at 30, 60 and 144 frames a second; and a planted repeat timed by frames stamps its entries at other steps at 30 than at 144 frames a second and fails, naming the first entry that differs";
const AC = criterion(2, CRITERION);

prebuild('deep-input');

const RATES = [30, 60, 144];
const HELD_FROM = 2.0;
const HELD_TO = 3.0;
const DELAY = 0.1;
const RATE = 10;
const STEP_RATE = 60;
const PRESS_STEP = HELD_FROM * STEP_RATE;
const REPEATS = 9;
const WANTED = [PRESS_STEP, ...Array.from({ length: REPEATS }, (_, i) => Math.ceil((HELD_FROM + DELAY + i / RATE) * STEP_RATE - 1e-9))];
const NORTH = 0;

function hold(): InputRun[] {
  const doc = piece('key-repeat', repeatControls(), [sixtyHertz()]);
  const ops = [
    { op: 'key', code: 'KeyW', key: 'w', phase: 'down', t: atSeconds(HELD_FROM) },
    { op: 'key', code: 'KeyW', key: 'w', phase: 'up', t: atSeconds(HELD_TO) },
    { op: 'advance', t: atSeconds(HELD_TO + 0.5) },
  ];
  return runInput(doc, RATES, ops, 'W held from 2.0 s to 3.0 s on north, key_repeat {delay 0.1 s, rate 10 Hz}');
}
const entryText = (e: Entry | undefined): string => (e ? named(e) : 'no entry');

describe(`${AC} key repeat stamped at logic steps`, () => {
  it(`${AC} holding W from 2.0 s to 3.0 s writes 10 entries, the press at step 120 and repeats 1 to 9 at steps 126, 132 and so on to 174, the same at 30, 60 and 144 frames a second`, () => {
    expect(WANTED, 'the steps the criterion gives: 120, then 126 to 174 by sixes').toEqual([120, 126, 132, 138, 144, 150, 156, 162, 168, 174]);
    const runs = hold();
    const failures: string[] = [];
    for (const run of runs) {
      const entries = run.track.filter((e) => e.control === 'moves');
      if (entries.length !== WANTED.length) failures.push(`at ${run.fps} frames a second the hold writes ${entries.length} entries (steps ${entries.map((e) => e.step).join(', ')}), want ${WANTED.length}`);
      WANTED.forEach((step, k) => {
        const e = entries[k];
        if (!e) return;
        if (e.t !== step * STEP || !same(e.value, actionEntry(NORTH, k))) failures.push(`at ${run.fps} frames a second entry ${k} is ${named(e)}, want ${k === 0 ? 'the press' : `repeat ${k}`} of north (index ${NORTH}) at step ${step}`);
      });
    }
    const [slow, , fast] = runs;
    const at = Array.from({ length: Math.max(slow!.track.length, fast!.track.length) }, (_, i) => i).find((i) => slow!.track[i]?.t !== fast!.track[i]?.t || !same(slow!.track[i]?.value, fast!.track[i]?.value));
    if (at !== undefined) failures.unshift(`the first entry that differs between 30 and 144 frames a second is entry ${at}: at 30, ${entryText(slow!.track[at])}; at 144, ${entryText(fast!.track[at])}`);
    none(failures, 'the entries of the held key at the three frame rates');
  });
});
