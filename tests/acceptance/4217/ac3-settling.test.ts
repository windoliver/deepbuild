import { describe, expect, it } from 'vitest';
import { CHANGE_AT, DOC as DOC856, FIGURE_AFTER, FIGURE_BEFORE, changeFrames, figure, frames as frames856, scenario as scenario856, show as show856 } from '../856/helpers.ts';
import { AC, TIMEOUT, load, runScenario, shown, useBins, useDirs } from './helpers.ts';

const bins = useBins(true);
const dir = useDirs();

interface Drawn { frame: number; settling: boolean; hash: string }

function drawn(bin: string, side: string): { list: Drawn[]; load: number } {
  const sc = scenario856(dir(), [show856(DOC856.a, figure(FIGURE_BEFORE)), changeFrames(figure(FIGURE_AFTER), true)]);
  const a = runScenario(bin, sc, `#856's AC3 on ${side}`);
  expect(a.ok, `#856's AC3 on ${side}: deep-show run takes the scenario: ${shown(a.out)}`).toBe(true);
  expect(a.replies[0]!['outcome'], `#856's AC3 on ${side}: the figure with its 10,000-glyph text is presented: ${shown(a.replies[0])}`).toBe('presented');
  const list = frames856(a.replies[1]!, true, `#856's AC3 on ${side}`).map((f) => ({ frame: f.frame, settling: f.settling, hash: f.pixel_hash! }));
  return { list, load: load() };
}

const settlingOf = (list: Drawn[]): number[] => list.filter((f) => f.settling).map((f) => f.frame);

function differences(base: Drawn[], change: Drawn[]): string[] {
  const out: string[] = [];
  base.forEach((b, k) => {
    const c = change[k]!;
    if (b.settling !== c.settling) out.push(`frame ${k} is ${c.settling ? 'settling' : 'settled'} on the change and ${b.settling ? 'settling' : 'settled'} on the merge base`);
    if (b.hash !== c.hash) out.push(`frame ${k} draws ${c.hash.slice(0, 12)}… on the change and ${b.hash.slice(0, 12)}… on the merge base`);
  });
  return out;
}

describe(`${AC[3]} #856's AC3 reads the same frames settling and the same pixel hashes as on the merge base`, () => {
  it(`${AC[3]} the 180 paced frames of #856's AC3, the text changed at frame ${CHANGE_AT}'s latch, settle in the same frames and draw the same pixel hashes as the merge base's`, () => {
    const base = drawn(bins.base(), 'the merge base');
    const change = drawn(bins.change(), 'the change');
    console.log(`settling frames: merge base ${bins.baseCommit().slice(0, 9)} ${JSON.stringify(settlingOf(base.list))} at load ${base.load.toFixed(2)}; change ${JSON.stringify(settlingOf(change.list))} at load ${change.load.toFixed(2)}`);
    expect(new Set(base.list.map((f) => f.hash)).size, 'the merge base draws the figure before and after its change differently, so the hashes compare something').toBeGreaterThan(1);
    const diff = differences(base.list, change.list);
    expect(diff, `#856's AC3 against the merge base ${bins.baseCommit().slice(0, 9)}:\n  ${diff.slice(0, 20).join('\n  ')}`).toEqual([]);
  }, TIMEOUT);
});
