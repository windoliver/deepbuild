import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, Script, appendedOf, atStep, criterion, named, none, prebuild, presented, runShow, same, scenario, triggerEntry, useTemp, yours, type Entry, type JsonObject } from './helpers.ts';
import { piece, triggerControls } from './fixtures.ts';
import { exportBundle, useWeb, type FixturePad } from './web.ts';

const CRITERION = "Through the input seam's test backend, `r2` held at 0.25 writes one trigger entry of 8,192 and nothing more until it moves, and at 0.03, inside the 0.05 dead zone, writes 0; the web player's gamepad backend gives the same entries for the same test pad; and a planted control that reads the trigger as a button writes 32,767 at 0.25 and fails, naming the entry";
const AC = criterion(5, CRITERION);

prebuild('deep-show');
const temp = useTemp();
const web = useWeb();

const HELD = 0.25;
const INSIDE = 0.03;
const FULL = 32_767;
const WANTED: JsonObject[] = [triggerEntry('r2', Math.round(FULL * HELD)), triggerEntry('r2', 0)];
const document = (): JsonObject => piece('trigger', triggerControls());

interface Backend { held: Entry[]; again: Entry[][]; inside: Entry[] }
function throughTestBackend(): Backend {
  const evidence = temp();
  const s = new Script();
  const shown = s.present(DOC(1), document());
  const pull = (value: number, step: number): number => s.input({ type: 'pad', trigger: 'r2', value }, atStep(step));
  const held = pull(HELD, 60);
  const again = [70, 80, 90].map((step) => pull(HELD, step));
  const inside = pull(INSIDE, 120);
  const r = runShow(scenario(evidence, DOC(1), s.calls), 'the trigger fixture through the input seam\'s test backend');
  presented(r[shown]!, 'the trigger fixture');
  return {
    held: appendedOf(r[held]!, 'r2 held at 0.25'), again: again.map((i) => appendedOf(r[i]!, 'r2 read again at 0.25')), inside: appendedOf(r[inside]!, 'r2 at 0.03'),
  };
}

const WEB_PAD: FixturePad = {
  id: 'Fixture pad 541 (STANDARD GAMEPAD Vendor: 0541 Product: 0005)', mapping: 'standard',
  changes: [{ frame: 30, buttons: { 7: HELD } }, { frame: 90, buttons: { 7: INSIDE } }],
};

describe(`${AC} analog triggers`, () => {
  it(`${AC} through the test backend, r2 held at 0.25 writes one trigger entry of 8,192 and nothing more until it moves, and at 0.03, inside the 0.05 dead zone, writes 0`, () => {
    expect(WANTED, 'round(32,767 × 0.25) is 8,192, and 0 inside the dead zone').toEqual([{ trigger: 'r2', value: 8192 }, { trigger: 'r2', value: 0 }]);
    const b = throughTestBackend();
    const failures: string[] = [];
    const one = (entries: Entry[], wanted: JsonObject, what: string): void => {
      if (entries.length !== 1) { failures.push(`${what} writes ${entries.length} entries (${entries.map(named).join('; ')}), want one trigger entry ${JSON.stringify(wanted)}`); return; }
      if (entries[0]!.control !== 'moves' || !same(entries[0]!.value, wanted)) failures.push(`${what}: ${named(entries[0]!)}, want the trigger entry ${JSON.stringify(wanted)}`);
    };
    one(b.held, WANTED[0]!, 'r2 held at 0.25');
    b.again.forEach((entries, i) => { if (entries.length) failures.push(`reading ${i + 2} of r2 still at 0.25 writes ${entries.map(named).join('; ')}, want nothing`); });
    one(b.inside, WANTED[1]!, 'r2 at 0.03, inside the 0.05 dead zone');
    none(failures, 'the trigger fixture through the test backend');
    for (const e of [...b.held, ...b.inside]) yours(e, 'the test backend\'s trigger');
  });

  it(`${AC} the web player's gamepad backend gives the same entries for the same test pad`, async () => {
    const b = throughTestBackend();
    const app = [...b.held, ...b.again.flat(), ...b.inside].map((e) => e.value);
    const out = join(temp(), 'bundle');
    exportBundle(temp(), DOC(2), document(), [], out, 'the trigger fixture');
    const page = await web.open(out, 'the trigger fixture in the web player');
    const played = await page.play([WEB_PAD], 150, 'the same test pad as the page\'s standard-mapping pad, button 7 at 0.25 then 0.03');
    const entries = played.entries.filter((e) => e.control === 'moves');
    expect(entries.map((e) => e.value), `the web player writes ${entries.map(named).join('; ') || 'nothing'}; the test backend wrote ${JSON.stringify(app)}`).toEqual(WANTED);
    expect(app, 'the test backend\'s entries for the same pad').toEqual(WANTED);
    for (const e of entries) yours(e, 'the web player\'s gamepad backend');
  });
});
