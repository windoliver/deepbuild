import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DOC, Script, actionEntry, appendedOf, atStep, criterion, named, none, prebuild, presented, runShow, same, scenario, stickEntry, useTemp, yours, type Entry, type JsonObject,
  type JsonValue,
} from './helpers.ts';
import { padControls, piece } from './fixtures.ts';
import { exportBundle, useWeb, type FixturePad } from './web.ts';

const CRITERION = "Through the input seam's test backend, a pad's south button mapped to an action writes that action's entry with a gesture serial, and a left stick held at (0.5, −0.25) writes one stick entry (32, −16) and nothing more until it moves; at (0.1, 0.1), inside the 0.2 dead zone, it writes (0, 0); a synthetic button event from another process carries no serial and is refused; and the web player's gamepad backend gives the same entries for the same test pad";
const AC = criterion(3, CRITERION);

prebuild('deep-show');
const temp = useTemp();
const web = useWeb();

const JUMP = 0;
const HELD: [number, number] = [0.5, -0.25];
const INSIDE: [number, number] = [0.1, 0.1];
const WANTED: JsonObject[] = [actionEntry(JUMP), stickEntry('left', 32, -16), stickEntry('left', 0, 0)];
const document = (): JsonObject => piece('pad', padControls());

interface Backend { press: Entry[]; release: Entry[]; held: Entry[]; again: Entry[][]; inside: Entry[]; synthetic: Entry[][] }
function throughTestBackend(): Backend {
  const evidence = temp();
  const s = new Script();
  const shown = s.present(DOC(1), document());
  const pad = (fields: JsonObject, step: number): number => s.input({ type: 'pad', ...fields }, atStep(step));
  const press = pad({ button: 'south', value: 1 }, 60);
  const release = pad({ button: 'south', value: 0 }, 66);
  const held = pad({ stick: 'left', value: HELD }, 120);
  const again = [130, 140, 150].map((step) => pad({ stick: 'left', value: HELD }, step));
  const inside = pad({ stick: 'left', value: INSIDE }, 180);
  const synthetic = [pad({ button: 'south', value: 1, source: 'synthetic' }, 240), pad({ button: 'south', value: 0, source: 'synthetic' }, 246)];
  const r = runShow(scenario(evidence, DOC(1), s.calls), 'the pad fixture through the input seam\'s test backend');
  presented(r[shown]!, 'the pad fixture');
  const of = (i: number, what: string): Entry[] => appendedOf(r[i]!, what);
  return {
    press: of(press, 'the south press'), release: of(release, 'the south release'), held: of(held, 'the left stick at (0.5, -0.25)'),
    again: again.map((i) => of(i, 'the left stick read again at (0.5, -0.25)')), inside: of(inside, 'the left stick at (0.1, 0.1)'),
    synthetic: synthetic.map((i) => of(i, 'the synthetic south press')),
  };
}
function one(entries: Entry[], value: JsonValue, what: string, failures: string[]): void {
  if (entries.length !== 1) { failures.push(`${what} writes ${entries.length} entries (${entries.map(named).join('; ')}), want one holding ${JSON.stringify(value)}`); return; }
  const e = entries[0]!;
  if (e.control !== 'moves' || !same(e.value, value)) failures.push(`${what}: ${named(e)}, want the value ${JSON.stringify(value)} on moves`);
  if (e.writer !== 'you' || e.serial === null) failures.push(`${what}: ${named(e)} carries no gesture serial of yours (writer ${e.writer}, serial ${String(e.serial)})`);
}
const nothing = (entries: Entry[], what: string, failures: string[]): void => { if (entries.length) failures.push(`${what} writes ${entries.map(named).join('; ')}, want nothing`); };

const WEB_PAD: FixturePad = {
  id: 'Fixture pad 541 (STANDARD GAMEPAD Vendor: 0541 Product: 0003)', mapping: 'standard',
  changes: [
    { frame: 30, buttons: { 0: 1 } }, { frame: 36, buttons: { 0: 0 } },
    { frame: 60, axes: { 0: HELD[0], 1: -HELD[1] } },
    { frame: 120, axes: { 0: INSIDE[0], 1: -INSIDE[1] } },
  ],
};

describe(`${AC} pad buttons and sticks through the input seam's backends`, () => {
  it(`${AC} through the test backend, south writes its action's entry with a gesture serial, the stick at (0.5, -0.25) writes one entry (32, -16) and nothing more until it moves, (0.1, 0.1) writes (0, 0), and a synthetic press is refused`, () => {
    const b = throughTestBackend();
    const failures: string[] = [];
    one(b.press, WANTED[0]!, 'the pad\'s south button, mapped to jump', failures);
    nothing(b.release, 'letting south go, on an action with no release', failures);
    one(b.held, WANTED[1]!, 'the left stick held at (0.5, -0.25)', failures);
    b.again.forEach((entries, i) => nothing(entries, `reading ${i + 2} of the left stick still at (0.5, -0.25)`, failures));
    one(b.inside, WANTED[2]!, 'the left stick at (0.1, 0.1), inside the 0.2 dead zone', failures);
    b.synthetic.forEach((entries) => nothing(entries, 'a synthetic south event from another process, which carries no serial', failures));
    none(failures, 'the pad fixture through the test backend');
  });

  it(`${AC} the web player's gamepad backend gives the same entries for the same test pad`, async () => {
    const b = throughTestBackend();
    const app = [...b.press, ...b.held, ...b.again.flat(), ...b.inside].map((e) => e.value);
    const out = join(temp(), 'bundle');
    exportBundle(temp(), DOC(2), document(), [], out, 'the pad fixture');
    const page = await web.open(out, 'the pad fixture in the web player');
    const played = await page.play([WEB_PAD], 180, 'the same test pad as the page\'s standard-mapping pad');
    const entries = played.entries.filter((e) => e.control === 'moves');
    expect(entries.map((e) => e.value), `the web player writes ${entries.map(named).join('; ') || 'nothing'}; the test backend wrote ${JSON.stringify(app)}`).toEqual(WANTED);
    expect(app, 'the test backend\'s entries for the same pad').toEqual(WANTED);
    for (const e of entries) yours(e, 'the web player\'s gamepad backend');
  });
});
