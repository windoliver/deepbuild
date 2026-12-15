import { describe, expect, it } from 'vitest';
import { HIDDEN_FROM, HIDDEN_SLOT, SCOUTS, above, stage, unitAt, writeBattle } from './fixtures.ts';
import {
  AC, TIMEOUT, bandsOf, barsOf, binOf, clickPicks, frameAt, framesOf, iconOnly, none, prebuild, requireMetal, runView, topCentre, useTemp, viewCall,
} from './helpers.ts';

prebuild(['deep-gpu']);
const temp = useTemp();
const HEIGHT = 2500;
const FOV = 40;
const FROM = HIDDEN_FROM - 2;
const TO = HIDDEN_FROM + 1;
const SEEN_SLOT = HIDDEN_SLOT + 1;
const centreOf = (slot: number): [number, number] => { const [x, y, z] = unitAt(SCOUTS, slot); return topCentre(x, y, z, HEIGHT, FOV); };

describe(`${AC[3]} icons and bars under this copy's seen bit`, () => {
  it(`${AC[3]} a unit hidden by its seen bit on this copy draws no icon and no bar, and a click on its last position hits nothing`, () => {
    requireMetal();
    const out = temp();
    const s = stage(out, 'scouts');
    const [reply] = runView(binOf('deep-gpu'), out, [viewCall({
      doc: writeBattle(out, 'scouts', s, 'scouts', above(HEIGHT, FOV), true), assets: s.assets, from: FROM, frames: TO - FROM + 1,
      evaluate: ['items/army/bands', 'items/health/bars'],
      clicks: [{ frame: HIDDEN_FROM - 1, at: centreOf(HIDDEN_SLOT) }, { frame: TO, at: centreOf(HIDDEN_SLOT) }, { frame: TO, at: centreOf(SEEN_SLOT) }],
    })], 'AC3 the scouts');
    const frames = framesOf(reply!, 'the scouts');
    const failures: string[] = [];
    for (let k = FROM; k <= TO; k++) {
      const f = frameAt(frames, k, 'the scouts');
      const icon = bandsOf(f, 'army', 'the scouts')[HIDDEN_SLOT];
      const bar = barsOf(f, 'health', 'the scouts')[HIDDEN_SLOT];
      const seen = k < HIDDEN_FROM;
      const drawsIcon = icon !== null && icon !== undefined && icon.icon !== null;
      const drawsBar = bar !== null && bar !== undefined && bar.shown;
      if (seen && !(icon && iconOnly(icon))) failures.push(`step ${k}: army#${HIDDEN_SLOT}.1, seen by player 1, draws ${icon ? icon.bands.join(' and ') : 'nothing'}, not its icon`);
      if (seen && !drawsBar) failures.push(`step ${k}: army#${HIDDEN_SLOT}.1, seen by player 1 at hp 0.5, draws no health bar`);
      if (!seen && drawsIcon) failures.push(`step ${k}: army#${HIDDEN_SLOT}.1, hidden by its seen bit on this copy, draws its icon`);
      if (!seen && drawsBar) failures.push(`step ${k}: army#${HIDDEN_SLOT}.1, hidden by its seen bit on this copy, draws its health bar`);
    }
    const before = clickPicks(frameAt(frames, HIDDEN_FROM - 1, 'the scouts'));
    const after = clickPicks(frameAt(frames, TO, 'the scouts'));
    expect(before[0], `a click on army#${HIDDEN_SLOT}.1's icon at step ${HIDDEN_FROM - 1}, while seen, picks it`).toBe(`army#${HIDDEN_SLOT}.1`);
    expect(after[1], `a click on army#${SEEN_SLOT}.1's icon at step ${TO} picks it`).toBe(`army#${SEEN_SLOT}.1`);
    if (after[0] !== null) failures.push(`step ${TO}: a click on army#${HIDDEN_SLOT}.1's last position hits ${after[0]}`);
    none(failures, 'the hidden unit\'s icon, bar and pick');
  }, TIMEOUT);
});
