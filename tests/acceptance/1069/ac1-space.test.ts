import { describe, expect, it } from 'vitest';
import { AC, GAP_COURSE, RATE, SEED, jumper, spaceIface } from './fixtures.ts';
import { TIMEOUT, logicBin, prebuild } from './helpers.ts';
import { keep, lockPlay, playtest, refusedBeforeAnyRun, stage, word } from './stage.ts';

prebuild(() => { logicBin(); });

const NAMES_FORM = /(^|[^0-9A-Za-z_.])space (form|interface)($|[^0-9A-Za-z_])/;

describe(`${AC[1]} the jumper plays only the side form`, () => {
  it(`${AC[1]} a playtest that names the jumper on a space interface is refused at check before any run, naming the space form or the jumper`, async () => {
    const s = await stage();
    const at = keep({ course: GAP_COURSE, pos: 'vec3' });
    const play = await lockPlay(spaceIface(GAP_COURSE));
    const from = s.plays.length;
    const r = await playtest(s, { piece: at, bots: [jumper(0, ['gap'])], runs: 2, seed: SEED, span: { steps: RATE }, play });
    const said = refusedBeforeAnyRun(r, s, from, 'the jumper on a space interface');
    expect(NAMES_FORM.test(said) || word('jumper').test(said), `the refusal names the space form or the jumper: ${said}`).toBe(true);
  }, TIMEOUT);
});
