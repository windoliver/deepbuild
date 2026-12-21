import { describe, expect, it } from 'vitest';
import { piece, ROW_ACTIONS, rowsControls } from './fixtures.ts';
import { actionEntry, atStep, criterion, indexByName, named, prebuild, runInput, same, show, type Entry, type JsonObject } from './helpers.ts';

const AC = criterion(12, `One new fixture of physical presses (each face button, each shoulder, both sticks to full tilt up and then right, both triggers to full), given once to the app's row as the platform profile's elements and once to the web's row as standard-mapping indexes, writes one input-track hash. A planted app row that negates a stick's y writes (0, −64) where the web row writes (0, 64) and fails, naming the entry`);

prebuild('deep-input');

interface Physical { app: JsonObject; web: { buttons?: Record<number, number>; axes?: Record<number, number> }; want?: JsonObject }
const index = (button: string): number => indexByName(ROW_ACTIONS, `press_${button}`);
const stick = (s: 'left' | 'right', x: number, y: number): JsonObject => ({ stick: s, x, y });
const trigger = (t: 'l2' | 'r2', value: number): JsonObject => ({ trigger: t, value });

const FACES: [string, string, number][] = [['south', 'buttonA', 0], ['east', 'buttonB', 1], ['west', 'buttonX', 2], ['north', 'buttonY', 3], ['l1', 'leftShoulder', 4], ['r1', 'rightShoulder', 5]];
const STICKS: ['left' | 'right', string, number, number][] = [['left', 'leftThumbstick', 0, 1], ['right', 'rightThumbstick', 2, 3]];
const TRIGGERS: ['l2' | 'r2', string, number][] = [['l2', 'leftTrigger', 6], ['r2', 'rightTrigger', 7]];

const FIXTURE: Physical[] = [
  ...FACES.flatMap(([button, element, at]): Physical[] => [
    { app: { [element]: 1 }, web: { buttons: { [at]: 1 } }, want: actionEntry(index(button)) },
    { app: { [element]: 0 }, web: { buttons: { [at]: 0 } } },
  ]),
  ...STICKS.flatMap(([side, element, x, y]): Physical[] => [
    { app: { [element]: [0, 1] }, web: { axes: { [y]: -1 } }, want: stick(side, 0, 64) },
    { app: { [element]: [1, 0] }, web: { axes: { [x]: 1, [y]: 0 } }, want: stick(side, 64, 0) },
    { app: { [element]: [0, 0] }, web: { axes: { [x]: 0, [y]: 0 } }, want: stick(side, 0, 0) },
  ]),
  ...TRIGGERS.flatMap(([side, element, at]): Physical[] => [
    { app: { [element]: 1 }, web: { buttons: { [at]: 1 } }, want: trigger(side, 32_767) },
    { app: { [element]: 0 }, web: { buttons: { [at]: 0 } }, want: trigger(side, 0) },
  ]),
];
const APART = 10;
const at = (i: number): number => atStep(10 + APART * i);

function ops(row: 'app' | 'web'): JsonObject[] {
  const each = FIXTURE.map((p, i): JsonObject => (row === 'app' ? { op: 'pad', t: at(i), row, elements: p.app } : { op: 'pad', t: at(i), row, buttons: p.web.buttons ?? {}, axes: p.web.axes ?? {} }));
  return [...each, { op: 'advance', t: at(FIXTURE.length) }];
}
const written = (track: Entry[]): Entry[] => track.filter((e) => e.control === 'moves');

describe('#541 criterion 12, redrafted for actions numbered by name (#6075)', () => {
  it(`${AC}: the same physical presses through the app's row and the web's row write the same entries, actions numbered by name, and one input-track hash`, () => {
    expect(['south', 'east', 'west', 'north', 'l1', 'r1'].map(index), 'press_east, press_l1, press_north, press_r1, press_south, press_west in code-point order').toEqual([4, 0, 5, 2, 1, 3]);
    const doc = piece('rows', rowsControls());
    const app = runInput(doc, 60, ops('app'), 'the fixture through the app\'s row');
    const web = runInput(doc, 60, ops('web'), 'the fixture through the web\'s row');
    const a = written(app.track);
    const w = written(web.track);
    const n = Math.max(a.length, w.length);
    for (let i = 0; i < n; i++) {
      const x = a[i];
      const y = w[i];
      expect(x && y && x.t === y.t && same(x.value, y.value), `entry ${i}: the app's row writes ${x ? named(x) : 'nothing'} where the web's row writes ${y ? named(y) : 'nothing'}`).toBe(true);
    }
    const want = FIXTURE.flatMap((p, i) => (p.want ? [{ step: 10 + APART * i, value: p.want }] : []));
    expect(w.length, `the fixture writes ${want.length} entries, got ${w.map(named).join('; ')}`).toBe(want.length);
    want.forEach(({ step, value }, i) => {
      expect(same(w[i]!.value, value) && w[i]!.step === step, `${named(w[i]!)} is ${show(value)} at step ${step}`).toBe(true);
    });
    expect(app.hash, 'the app\'s row and the web\'s row write one input-track hash').toBe(web.hash);
  });
});
