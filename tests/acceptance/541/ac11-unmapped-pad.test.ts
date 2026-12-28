import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, criterion, named, prebuild, same, show, useTemp } from './helpers.ts';
import { piece, sixteenControls } from './fixtures.ts';
import { exportBundle, raisedOf, useWeb, type FixturePad, type PadChange, type Played } from './web.ts';

const CRITERION = "A second new fixture pad whose `mapping` is the empty string, with every button pressed and both sticks swept over 600 steps, writes no entry: the input track's hash equals a run with no pad. It raises one `control.pad_unmapped` reading naming the pad, and still one after the pad disconnects and connects again, and a standard pad beside it writes what it writes alone. A planted backend that reads pads by index writes south's action at the first press and fails, naming the step";
const AC = criterion(11, CRITERION);

prebuild('deep-show');
const temp = useTemp();
const web = useWeb();

const STEPS = 600;
const FRAMES = 620;
const FIRST_PRESS = 30;
const GONE_AT = 300;
const BACK_AT = 330;
const UNMAPPED_ID = 'Fixture pad 541, no mapping (Vendor: 0541 Product: 0011)';
const STANDARD_ID = 'Fixture pad 541 (STANDARD GAMEPAD Vendor: 0541 Product: 0012)';

const everyButton: PadChange[] = Array.from({ length: 17 }, (_, button) => [
  { frame: FIRST_PRESS + 30 * button, buttons: { [button]: 1 } }, { frame: FIRST_PRESS + 30 * button + 12, buttons: { [button]: 0 } },
]).flat();
const SWEEP_FROM = 45;
const sweep: PadChange[] = Array.from({ length: (STEPS - SWEEP_FROM) / 10 }, (_, i) => {
  const turn = (2 * Math.PI * i) / 24;
  return { frame: SWEEP_FROM + 10 * i, axes: { 0: Math.cos(turn), 1: Math.sin(turn), 2: Math.sin(turn), 3: Math.cos(turn) } };
});
const script = (): PadChange[] => [...everyButton, ...sweep].filter((c) => c.frame <= STEPS);
const unmapped = (more: PadChange[] = []): FixturePad => ({ id: UNMAPPED_ID, mapping: '', changes: [...script(), ...more] });
const standard = (): FixturePad => ({ id: STANDARD_ID, mapping: 'standard', changes: script() });

async function played(pads: FixturePad[], what: string): Promise<Played> {
  const out = join(temp(), 'bundle');
  exportBundle(temp(), DOC(1), piece('sixteen', sixteenControls()), [], out, 'the sixteen-button fixture');
  const page = await web.open(out, `the sixteen-button fixture in the web player, ${what}`);
  return page.play(pads, FRAMES, what);
}

describe(`${AC} a pad the page doesn't report as standard`, () => {
  it(`${AC} a pad whose mapping is the empty string, with every button pressed and both sticks swept over 600 steps, writes no entry: the input track's hash equals a run with no pad; it raises one control.pad_unmapped reading naming the pad, and still one after it disconnects and connects again`, async () => {
    const noPad = await played([], 'with no pad');
    const alone = await played([unmapped([{ frame: GONE_AT, connected: false }, { frame: BACK_AT, connected: true }])], 'with the unmapped pad, which disconnects at step 300 and connects again at step 330');
    const first = alone.entries[0];
    expect(first ? `the unmapped pad writes ${named(first)}, at step ${first.step}; its first press is button 0 at step ${FIRST_PRESS}` : null, 'the unmapped pad writes no entry').toBeNull();
    expect(alone.hash, 'the input track\'s hash with the unmapped pad equals the hash of the run with no pad').toBe(noPad.hash);
    expect(raisedOf(noPad, 'with no pad').filter((r) => r['reading'] === 'control.pad_unmapped'), 'with no pad, no control.pad_unmapped reading').toEqual([]);
    const raised = raisedOf(alone, 'with the unmapped pad').filter((r) => r['reading'] === 'control.pad_unmapped');
    expect(raised.length, `one control.pad_unmapped reading a session, still one after the pad disconnects and connects again: ${show(raised, 800)}`).toBe(1);
    expect(raised[0]!['id'], 'control.pad_unmapped names the pad as the page names it').toBe(UNMAPPED_ID);
  });

  it(`${AC} a standard pad beside the unmapped one writes what it writes alone`, async () => {
    const alone = await played([standard()], 'with the standard pad alone');
    const beside = await played([unmapped(), standard()], 'with the unmapped pad at index 0 and the standard pad beside it at index 1');
    expect(alone.entries.length, 'the standard pad alone, every button pressed and both sticks swept, writes entries').toBeGreaterThan(16);
    const at = alone.entries.findIndex((e, i) => beside.entries[i]?.t !== e.t || beside.entries[i]?.control !== e.control || !same(beside.entries[i]?.value, e.value));
    const differs = at >= 0 ? at : beside.entries.length > alone.entries.length ? alone.entries.length : -1;
    expect(
      differs < 0 ? null : `entry ${differs}: alone the standard pad writes ${alone.entries[differs] ? named(alone.entries[differs]!) : 'nothing more'}; beside the unmapped pad the track holds ${beside.entries[differs] ? `${named(beside.entries[differs]!)}, at step ${beside.entries[differs]!.step}` : 'nothing'}`,
      'the standard pad writes the same entries beside the unmapped pad as alone',
    ).toBeNull();
    expect(beside.hash, 'the input track\'s hash beside the unmapped pad equals the standard pad\'s alone').toBe(alone.hash);
    expect(raisedOf(beside, 'beside').filter((r) => r['reading'] === 'control.pad_unmapped').map((r) => r['id']), 'the unmapped pad beside the standard one raises its one reading').toEqual([UNMAPPED_ID]);
  });
});
