import { describe, expect, it } from 'vitest';
import {
  VERDICTS, bakeCall, bakedInTheWebPlayer, bakedOf, brief, expectNoProblems, hostProblems, logicAnswers, logicDebug, parallelOf, pieceOf, prebuild, titlePrefix,
  type Baked, type JsonObject, type Startup,
} from '../212-redraft-3975/helpers.ts';
import { burnWrites } from '../212/programs.ts';
import { BURNS_AT_ADR_0096, blockFuelAtAdr0096, programOf } from './programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(10);
const RUN_LIMIT_MS = 10 * 60_000;
const TEST_LIMIT_MS = 12 * 60_000;
const ITEM = 'burner';
const STEPS = 600;
const BLOCKS = 2;
const BLOCK_CAP = 500_000;
const BUDGET_FUEL = 10_000_000;
const MOST_A_STEP_AND_JOIN_MAY_HAVE_BESIDE_THE_BLOCKS = BUDGET_FUEL - BLOCKS * BLOCK_CAP;
const WITHIN = 100;
const BLOCK_FUEL = blockFuelAtAdr0096(BURNS_AT_ADR_0096.fourHundred);

const piece = (): JsonObject => pieceOf({
  [ITEM]: { program: programOf('burn_400_at_adr_0096'), writes: burnWrites, budget: { fuel: MOST_A_STEP_AND_JOIN_MAY_HAVE_BESIDE_THE_BLOCKS }, checkpoint: { every: 60 }, parallel: parallelOf(BLOCKS, [['out_at', 8]], [], BLOCK_CAP) },
});
const inTheApp = (startup: Startup): Baked =>
  bakedOf(logicAnswers([bakeCall(piece(), STEPS, {}, { arrays: [] })], startup, RUN_LIMIT_MS)[0]!, `burn_400_at_adr_0096 (${startup.verdict})`);

function noTrapProblems(baked: Baked): string[] {
  const out = baked.traps.map((trap) => `${baked.what}: block ${trap.block} of ${trap.item} trapped ${trap.kind} at step ${trap.step}`);
  const want = Array.from({ length: BLOCKS }, () => BLOCK_FUEL);
  for (let k = 0; k < STEPS && !out.length; k++) {
    const row = baked.rows.get(k)?.[ITEM];
    if (!row || row.failed || JSON.stringify(row.blocks) !== JSON.stringify(want)) out.push(`${baked.what}, step ${k}: its blocks burn ${brief(row?.blocks ?? null)} fuel${row?.failed ? ' and it failed' : ''}, not ${brief(want)}, each counted from zero at ADR 0094, 0095 and 0096's units`);
  }
  return out;
}

describe(`${ID} each block counts its own fuel from zero against parallel.fuel at ADR 0096's units, in both forms and in the web player`, () => {
  it(`${ID} 2 blocks of parallel.fuel 500,000 that each burn 400,000 fuel a step at ADR 0096's units run 600 steps with no trap in both forms`, () => {
    expect(Math.abs(BLOCK_FUEL - 400_000), `each block burns ${BLOCK_FUEL} fuel at ADR 0096's units, within ${WITHIN} of 400,000`).toBeLessThanOrEqual(WITHIN);
    const problems = VERDICTS.flatMap((verdict) => {
      const baked = inTheApp({ verdict });
      return [...hostProblems(baked, { verdict, form: verdict }), ...noTrapProblems(baked)];
    });
    expectNoProblems(problems, 'two blocks of 400,000 fuel under parallel.fuel 500,000');
  }, TEST_LIMIT_MS);

  it(`${ID} 2 blocks that each burn 400,000 fuel a step at ADR 0096's units run 600 steps with no trap in the web player`, async () => {
    const [baked] = await bakedInTheWebPlayer([{ piece: piece(), steps: STEPS, what: 'burn_400_at_adr_0096' }], RUN_LIMIT_MS);
    expectNoProblems(noTrapProblems(baked!), 'two blocks of 400,000 fuel in the web player');
  }, TEST_LIMIT_MS);
});
