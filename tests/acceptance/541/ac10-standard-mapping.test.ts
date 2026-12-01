import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, criterion, isObject, named, none, prebuild, same, show, stickEntry, triggerEntry, useTemp, type Entry, type JsonObject } from './helpers.ts';
import { BUTTONS, piece, sixteenControls } from './fixtures.ts';
import { exportBundle, useWeb, type FixturePad, type PadChange } from './web.ts';

const CRITERION = "In the web player in headless Chrome, with the page's pad list supplied by the test as one new fixture pad whose `mapping` is `standard`, and a new fixture context that binds each of the 16 pad buttons to its own action: buttons 0 to 5 and 8 to 15, pressed one at a time 10 steps apart, write the actions of south, east, west, north, l1, r1, select, start, l3, r3, up, down, left and right in that order; axis 1 at −1 writes the left stick as (0, 64) and axis 3 at 1 writes the right stick as (0, −64); and button 7 at a value of 1 writes r2's trigger as 32,767. A planted backend that passes the page's axes through writes (0, −64) for the left stick and fails, and a planted table with west and north swapped fails at the third press, each naming the step";
const AC = criterion(10, CRITERION);

prebuild('deep-show');
const temp = useTemp();
const web = useWeb();

const PRESSED = [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 14, 15];
const FIRST_PRESS = 30;
const APART = 10;
const HELD = 5;
const LEFT_UP_AT = 200;
const RIGHT_DOWN_AT = 220;
const R2_AT = 240;
const FRAMES = 270;
const LEAD = 2;
const pressAt = (n: number): number => FIRST_PRESS + APART * n;

const changes: PadChange[] = [
  ...PRESSED.flatMap((button, n) => [{ frame: pressAt(n), buttons: { [button]: 1 } }, { frame: pressAt(n) + HELD, buttons: { [button]: 0 } }]),
  { frame: LEFT_UP_AT, axes: { 1: -1 } }, { frame: LEFT_UP_AT + HELD, axes: { 1: 0 } },
  { frame: RIGHT_DOWN_AT, axes: { 3: 1 } }, { frame: RIGHT_DOWN_AT + HELD, axes: { 3: 0 } },
  { frame: R2_AT, buttons: { 7: 1 } }, { frame: R2_AT + HELD, buttons: { 7: 0 } },
];
const PAD: FixturePad = { id: 'Fixture pad 541 (STANDARD GAMEPAD Vendor: 0541 Product: 0010)', mapping: 'standard', changes };

const actionOf = (e: Entry): number | null => (isObject(e.value) && typeof e.value['action'] === 'number' ? e.value['action'] : null);
const actionName = (index: number | null): string => (index !== null && BUTTONS[index] ? `${BUTTONS[index]}'s action (index ${index})` : 'no action');
const within = (e: Entry, frame: number): boolean => Number.isInteger(e.step) && e.step >= frame && e.step <= frame + LEAD;
const firstIn = (entries: Entry[], frame: number, holds: (v: JsonObject) => boolean): Entry | undefined => entries.find((e) => e.step >= frame && e.step < frame + HELD + LEAD && isObject(e.value) && holds(e.value));

describe(`${AC} the web row: the Gamepad standard mapping`, () => {
  it(`${AC} buttons 0 to 5 and 8 to 15, pressed one at a time 10 steps apart, write the actions of south, east, west, north, l1, r1, select, start, l3, r3, up, down, left and right in that order; axis 1 at -1 writes the left stick (0, 64), axis 3 at 1 the right stick (0, -64), and button 7 at 1 writes r2's trigger as 32,767`, async () => {
    expect(PRESSED.map((b) => BUTTONS[b]), 'the buttons the criterion names, by standard-mapping index').toEqual(['south', 'east', 'west', 'north', 'l1', 'r1', 'select', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right']);
    const out = join(temp(), 'bundle');
    exportBundle(temp(), DOC(1), piece('sixteen', sixteenControls()), [], out, 'the sixteen-button fixture');
    const page = await web.open(out, 'the sixteen-button fixture in the web player');
    const played = await page.play([PAD], FRAMES, 'the standard-mapping fixture pad');
    const entries = played.entries.filter((e) => e.control === 'moves');
    const presses = entries.filter((e) => actionOf(e) !== null && e.step < LEFT_UP_AT);
    const failures: string[] = [];
    PRESSED.forEach((button, n) => {
      const what = `press ${n + 1}, button ${button} at step ${pressAt(n)}`;
      const e = presses[n];
      if (!e) { failures.push(`${what}: no entry; the presses wrote ${presses.length} action entries`); return; }
      if (actionOf(e) !== button) failures.push(`${what}: ${named(e)} holds ${actionName(actionOf(e))}, want ${actionName(button)}`);
      if (!within(e, pressAt(n))) failures.push(`${what}: ${named(e)} is stamped outside steps ${pressAt(n)} to ${pressAt(n) + LEAD}`);
      if (n > 0 && presses[n - 1] && e.step - presses[n - 1]!.step !== APART) failures.push(`${what}: ${named(e)} is ${e.step - presses[n - 1]!.step} steps after press ${n}'s entry, want ${APART}`);
    });
    if (presses.length > PRESSED.length) failures.push(`the ${PRESSED.length} presses wrote ${presses.length} action entries: ${presses.slice(PRESSED.length).map(named).join('; ')}`);
    const stick = (name: 'left' | 'right', frame: number, y: number, axis: string): void => {
      const e = firstIn(entries, frame, (v) => v['stick'] === name);
      if (!e || !same(e.value, stickEntry(name, 0, y))) failures.push(`${axis} at step ${frame}: the ${name} stick wrote ${e ? named(e) : 'nothing'}, want (0, ${y})`);
    };
    stick('left', LEFT_UP_AT, 64, 'axis 1 at -1');
    stick('right', RIGHT_DOWN_AT, -64, 'axis 3 at 1');
    const pulled = firstIn(entries, R2_AT, (v) => v['trigger'] === 'r2');
    if (!pulled || !same(pulled.value, triggerEntry('r2', 32_767))) failures.push(`button 7 at a value of 1 at step ${R2_AT}: r2's trigger wrote ${pulled ? named(pulled) : 'nothing'}, want 32767; the entries from step ${R2_AT}: ${show(entries.filter((e) => e.step >= R2_AT).map((e) => e.value), 400)}`);
    none(failures, 'the standard-mapping pad in the web player');
  });
});
