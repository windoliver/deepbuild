import { describe, expect, it } from 'vitest';
import { actionEntry, atSeconds, criterion, named, none, prebuild, runInput, same, stickEntry, triggerEntry, type InputRun, type JsonObject } from './helpers.ts';
import { ROW_BUTTONS, piece, rowsControls, sixtyHertz } from './fixtures.ts';

const CRITERION = "One new fixture of physical presses (each face button, each shoulder, both sticks to full tilt up and then right, both triggers to full), given once to the app's row as the platform profile's elements and once to the web's row as standard-mapping indexes, writes one input-track hash. A planted app row that negates a stick's y writes (0, −64) where the web row writes (0, 64) and fails, naming the entry";
const AC = criterion(12, CRITERION);

prebuild('deep-input');

interface Physical { what: string; app: JsonObject; web: JsonObject; rest: { app: JsonObject; web: JsonObject } | null; writes: JsonObject[] }
const press = (button: typeof ROW_BUTTONS[number], element: string, index: number): Physical => ({
  what: `the ${button} button pressed`, app: { [element]: 1 }, web: { buttons: { [index]: 1 } }, rest: { app: { [element]: 0 }, web: { buttons: { [index]: 0 } } },
  writes: [actionEntry(ROW_BUTTONS.indexOf(button))],
});
const tilt = (stick: 'left' | 'right', element: string, [x, y]: [number, number]): Physical[] => [
  { what: `the ${stick} stick at full tilt up`, app: { [element]: [0, 1] }, web: { axes: { [x]: 0, [y]: -1 } }, rest: null, writes: [stickEntry(stick, 0, 64)] },
  {
    what: `the ${stick} stick at full tilt right, then let go`, app: { [element]: [1, 0] }, web: { axes: { [x]: 1, [y]: 0 } },
    rest: { app: { [element]: [0, 0] }, web: { axes: { [x]: 0, [y]: 0 } } }, writes: [stickEntry(stick, 64, 0), stickEntry(stick, 0, 0)],
  },
];
const pull = (trigger: 'l2' | 'r2', element: string, index: number): Physical => ({
  what: `the ${trigger} trigger pulled to full, then let go`, app: { [element]: 1 }, web: { buttons: { [index]: 1 } }, rest: { app: { [element]: 0 }, web: { buttons: { [index]: 0 } } },
  writes: [triggerEntry(trigger, 32_767), triggerEntry(trigger, 0)],
});
const PRESSES: Physical[] = [
  press('south', 'buttonA', 0), press('east', 'buttonB', 1), press('west', 'buttonX', 2), press('north', 'buttonY', 3),
  press('l1', 'leftShoulder', 4), press('r1', 'rightShoulder', 5),
  ...tilt('left', 'leftThumbstick', [0, 1]), ...tilt('right', 'rightThumbstick', [2, 3]),
  pull('l2', 'leftTrigger', 6), pull('r2', 'rightTrigger', 7),
];
const FIRST = 1.0;
const APART = 0.5;
const HELD = 0.25;

function given(row: 'app' | 'web'): InputRun {
  const op = (state: JsonObject, at: number): JsonObject => ({ op: 'pad', row, ...(row === 'app' ? { elements: state } : state), t: atSeconds(at) });
  const ops: JsonObject[] = PRESSES.flatMap((p, i) => {
    const at = FIRST + APART * i;
    return [op(p[row], at), ...(p.rest ? [op(p.rest[row], at + HELD)] : [])];
  });
  ops.push({ op: 'advance', t: atSeconds(FIRST + APART * PRESSES.length + 1) });
  return runInput(piece('two-rows', rowsControls(), [sixtyHertz()]), [60], ops, `the physical presses given to the ${row} row`)[0]!;
}

describe(`${AC} one fixture of physical presses through the app's row and the web's row`, () => {
  it(`${AC} each face button, each shoulder, both sticks to full tilt up and then right, and both triggers to full, given to the app's row as the platform profile's elements and to the web's row as standard-mapping indexes, write one input-track hash`, () => {
    const app = given('app');
    const web = given('web');
    const failures: string[] = [];
    const wanted = PRESSES.flatMap((p) => p.writes.map((value) => ({ value, what: p.what })));
    for (const [name, run] of [['app', app], ['web', web]] as const) {
      const entries = run.track.filter((e) => e.control === 'moves');
      wanted.forEach((w, i) => {
        const e = entries[i];
        if (!e || !same(e.value, w.value)) failures.push(`the ${name} row, ${w.what}: entry ${i} is ${e ? named(e) : 'missing'}, want ${JSON.stringify(w.value)}`);
      });
      if (entries.length > wanted.length) failures.push(`the ${name} row writes ${entries.length - wanted.length} entries more: ${entries.slice(wanted.length).map(named).join('; ')}`);
    }
    const length = Math.max(app.track.length, web.track.length);
    const at = Array.from({ length }, (_, i) => i).find((i) => app.track[i]?.t !== web.track[i]?.t || !same(app.track[i]?.value, web.track[i]?.value));
    if (at !== undefined) failures.unshift(`entry ${at}: the app row writes ${app.track[at] ? named(app.track[at]!) : 'nothing'} where the web row writes ${web.track[at] ? named(web.track[at]!) : 'nothing'}`);
    none(failures, 'the two rows of the pad mapping table');
    expect(app.hash, 'the input track\'s hash through the app row equals the hash through the web row').toBe(web.hash);
  });
});
