import { describe, expect, it } from 'vitest';
import { DOC, Script, actionEntry, appendedOf, arr, atStep, criterion, named, none, obj, prebuild, presented, runShow, same, scenario, show, useTemp, type Entry, type JsonObject, type Layout } from './helpers.ts';
import { piece, walkControls } from './fixtures.ts';

const CRITERION = "Through the input seam's test backend, the physical W key writes walk under US, AZERTY and Russian layouts alike, and the keymap check labels it Z under AZERTY; a planted resolver that matches the produced character writes nothing under the Russian layout and fails, naming the action";
const AC = criterion(4, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const WALK = 0;
const LAYOUTS: { layout: Layout; name: string; produces: string; label: string }[] = [
  { layout: 'us', name: 'US', produces: 'w', label: 'W' },
  { layout: 'azerty', name: 'AZERTY', produces: 'z', label: 'Z' },
  { layout: 'ru', name: 'Russian', produces: 'ц', label: 'Ц' },
];

interface Under { written: Entry[]; chords: JsonObject[] }
function under(layout: Layout, produces: string, n: number): Under {
  const evidence = temp();
  const s = new Script();
  const shown = s.present(DOC(n), piece('walk', walkControls()));
  const press = s.press('KeyW', produces, atStep(60));
  const keymap = s.keymap();
  const r = runShow(scenario(evidence, DOC(n), s.calls, { layout }), `the walk fixture under the ${layout} layout`);
  presented(r[shown]!, 'the walk fixture');
  const chords = arr(r[keymap]!['chords'], `the keymap check's chords under ${layout} (${show(r[keymap], 600)})`).map((c, i) => obj(c, `chords[${i}]`));
  return { written: appendedOf(r[press]!, `the physical W key under ${layout}`), chords };
}

describe(`${AC} action chords name physical keys`, () => {
  it(`${AC} the physical W key writes walk under US, AZERTY and Russian layouts alike`, () => {
    const failures: string[] = [];
    LAYOUTS.forEach((l, n) => {
      const { written } = under(l.layout, l.produces, n + 1);
      const what = `the action walk: the physical W key under the ${l.name} layout, where it produces "${l.produces}",`;
      if (written.length !== 1) { failures.push(`${what} writes ${written.length} entries (${written.map(named).join('; ')}), want one holding walk's index ${WALK}`); return; }
      if (written[0]!.control !== 'moves' || !same(written[0]!.value, actionEntry(WALK))) failures.push(`${what} writes ${named(written[0]!)}, want walk (index ${WALK}) with repeat 0`);
    });
    none(failures, 'the physical W key under the three layouts');
  });

  it(`${AC} the keymap check labels the chord Z under AZERTY, the current layout's label`, () => {
    const failures: string[] = [];
    LAYOUTS.slice(0, 2).forEach((l, n) => {
      const { chords } = under(l.layout, l.produces, n + 11);
      const row = chords.find((c) => c['control'] === 'moves' && c['action'] === 'walk');
      if (!row) { failures.push(`under ${l.name} the keymap check lists no chord of the action walk: ${show(chords, 800)}`); return; }
      if (row['chord'] !== 'KeyW' || row['label'] !== l.label) failures.push(`under ${l.name} the keymap check shows walk's chord ${String(row['chord'])} labelled "${String(row['label'])}", want KeyW labelled "${l.label}"`);
    });
    none(failures, 'the keymap check\'s label for walk\'s chord');
    expect(LAYOUTS[1]!.label, 'AZERTY\'s label for the physical W key, as the criterion gives it').toBe('Z');
  });
});
