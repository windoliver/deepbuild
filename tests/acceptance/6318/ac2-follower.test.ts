import { describe, expect, it } from 'vitest';
import { macOnly } from '../184/helpers.ts';
import { TIMEOUT, none, prebuild, show, useTemp } from '../535/helpers.ts';
import { AC, DOC, LAST_GATE, bakedOnCanvas, differences, playedOf, playtest, stageOf, WORLD_STEPS_A_LOGIC_STEP, type Arrays } from './helpers.ts';

prebuild(['full']);
const temp = useTemp();

function awayFromItsItem(baked: Arrays[]): string[] {
  const moves = baked.flatMap(({ place: [at] }, k) => (k > 0 && at !== baked[k - 1]!.place[0] && at! >= 1 && at! <= LAST_GATE ? [{ gate: at!, k }] : []));
  const crossed = (gate: number): number[] => [...new Set(baked.map((s) => s.entered[gate]!).filter((step) => step > 0))];
  expect(new Set(moves.map((m) => m.gate)).size, 'the item goes past every gate').toBe(LAST_GATE);
  return moves.filter(({ gate, k }) => !crossed(gate).some((step) => Math.floor(step / WORLD_STEPS_A_LOGIC_STEP) === k))
    .map(({ gate, k }) => `the item comes to gate ${gate} at logic step ${k}; the runner enters it at world steps ${crossed(gate).join(', ')}`);
}

describe(`${AC[2]} a body that follows an item its logic moves`, () => {
  it(`${AC[2]} at every step of the playtest the runner stands at the gate where the canvas's bake of the bot's own entries puts it: off when the ball lands, held between pushes, back from the last gate; and a runner one step behind its item, or on an item baked before the bot's push, fails that`, async () => {
    macOnly();
    const evidence = temp();
    const { document, program } = stageOf(evidence);
    const stage = document('place', 'runner');
    const { steps, entries } = playedOf(await playtest(stage, program));
    expect(entries.length, `the bot's pushes are on the track: ${show(entries)}`).toBe(4);

    const baked = bakedOnCanvas(evidence, DOC(2), stage, entries);
    none(awayFromItsItem(baked), 'the canvas\'s runner and its item');
    expect(baked.at(-1)!.place[0], 'the runner turns at the last gate').toBeLessThan(LAST_GATE);
    none(differences(steps, baked, ['entered', 'left', 'place', 'landings']), 'the playtest beside the canvas\'s bake of the same inputs');

    const behind = bakedOnCanvas(evidence, DOC(3), document('late', 'runner'), entries);
    expect(differences(steps, behind, ['entered']).length, 'planted: a runner that stands where its item stood the step before').toBeGreaterThan(0);
    const unpushed = bakedOnCanvas(evidence, DOC(4), stage, [{ ...entries[0]!, value: 0 }]);
    expect(differences(steps, unpushed, ['entered']).length, 'planted: a runner on an item baked before the bot\'s push').toBeGreaterThan(0);
  }, TIMEOUT);
});
