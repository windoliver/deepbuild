import { describe, expect, it } from 'vitest';
import {
  VERDICTS, bakeCall, bakedInTheWebPlayer, bakedOf, brief, expectNoProblems, expectProblemsNaming, hostProblems, logicAnswers, logicDebug, parallelOf, pieceOf, prebuild, titlePrefix,
  type Baked, type JsonObject, type Startup,
} from './helpers.ts';
import { BURNS, blockFuel, burnWrites, programOf, type ProgramName } from '../212/programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(10);
const RUN_LIMIT_MS = 10 * 60_000;
const TEST_LIMIT_MS = 12 * 60_000;
const ITEM = 'burner';
const STEPS = 600;
const BLOCKS = 2;
const BLOCK_CAP = 500_000;
const MOST_A_STEP_AND_JOIN_MAY_HAVE_BESIDE_THE_BLOCKS = 10_000_000 - BLOCKS * BLOCK_CAP;
const WITHIN = 100;
const HEAVY = BURNS.sixHundred.heavyBlock!;

const pieceOfProgram = (program: ProgramName): JsonObject => pieceOf({
  [ITEM]: { program: programOf(program), writes: burnWrites, budget: { fuel: MOST_A_STEP_AND_JOIN_MAY_HAVE_BESIDE_THE_BLOCKS }, checkpoint: { every: 60 }, parallel: parallelOf(BLOCKS, [['out_at', 8]], [], BLOCK_CAP) },
});
const inTheApp = (program: ProgramName, steps: number, startup: Startup): Baked =>
  bakedOf(logicAnswers([bakeCall(pieceOfProgram(program), steps, {}, { arrays: [] })], startup, RUN_LIMIT_MS)[0]!, `${program} (${[startup.verdict, startup.planted].filter(Boolean).join(', ')})`);
const inTheWebPlayer = async (program: ProgramName, steps: number): Promise<Baked> => (await bakedInTheWebPlayer([{ piece: pieceOfProgram(program), steps, what: program }], RUN_LIMIT_MS))[0]!;

function noTrapProblems(baked: Baked, steps: number): string[] {
  const out = baked.traps.map((trap) => `${baked.what}: block ${trap.block} of ${trap.item} trapped ${trap.kind} at step ${trap.step}`);
  const want = Array.from({ length: BLOCKS }, () => blockFuel(BURNS.fourHundred));
  for (let k = 0; k < steps && !out.length; k++) {
    const row = baked.rows.get(k)?.[ITEM];
    if (!row || row.failed || JSON.stringify(row.blocks) !== JSON.stringify(want)) out.push(`${baked.what}, step ${k}: its blocks burn ${brief(row?.blocks ?? null)} fuel${row?.failed ? ' and it failed' : ''}, not ${brief(want)}`);
  }
  return out;
}
function heavyBlockTrap(baked: Baked): { step: number | null; block: number | null; function: number | null; offset: number | null } | string {
  const fuel = baked.traps.filter((trap) => trap.item === ITEM && trap.kind === 'fuel');
  if (baked.traps.length !== 1 || fuel.length !== 1) return `${baked.what}: the bake's traps are ${brief(baked.traps.map((t) => t.raw))}, not one fuel trap`;
  const [trap] = fuel;
  if (trap!.function === null || trap!.offset === null) return `${baked.what}: the fuel trap names no function and offset: ${brief(trap!.raw)}`;
  return { step: trap!.step, block: trap!.block, function: trap!.function, offset: trap!.offset };
}

describe(`${ID} each block counts its own fuel from zero against parallel.fuel, in both forms and in the web player`, () => {
  it(`${ID} 2 blocks of parallel.fuel 500,000 that each burn 400,000 fuel a step run 600 steps with no trap in both forms`, () => {
    expect(Math.abs(blockFuel(BURNS.fourHundred) - 400_000), `each block burns ${blockFuel(BURNS.fourHundred)} fuel, within ${WITHIN} of 400,000`).toBeLessThanOrEqual(WITHIN);
    const problems = VERDICTS.flatMap((verdict) => {
      const baked = inTheApp('burn_400', STEPS, { verdict });
      return [...hostProblems(baked, { verdict, form: verdict }), ...noTrapProblems(baked, STEPS)];
    });
    expectNoProblems(problems, 'two blocks of 400,000 fuel under parallel.fuel 500,000');
  }, TEST_LIMIT_MS);

  it(`${ID} 2 blocks that each burn 400,000 fuel a step run 600 steps with no trap in the web player`, async () => {
    expectNoProblems(noTrapProblems(await inTheWebPlayer('burn_400', STEPS), STEPS), 'two blocks of 400,000 fuel in the web player');
  }, TEST_LIMIT_MS);

  it(`${ID} a block that burns 600,000 traps fuel at the same function and offset in both forms and on the web, naming the block`, async () => {
    expect(Math.abs(blockFuel(BURNS.sixHundred, true) - 600_000), `block ${HEAVY.block} asks for ${blockFuel(BURNS.sixHundred, true)} fuel from step ${HEAVY.fromStep}, within ${WITHIN} of 600,000`).toBeLessThanOrEqual(WITHIN);
    const runs = [...VERDICTS.map((verdict) => inTheApp('burn_600', HEAVY.fromStep + 2, { verdict })), await inTheWebPlayer('burn_600', HEAVY.fromStep + 2)];
    const traps = runs.map(heavyBlockTrap);
    expectNoProblems(traps.filter((trap): trap is string => typeof trap === 'string'), 'each host traps the block once');
    expect(traps.map((trap) => brief(trap)), `one_instance, worker_buffers and the web player each name step ${HEAVY.fromStep}, block ${HEAVY.block} and one function and offset`)
      .toEqual(traps.map(() => brief({ ...(traps[0] as object), step: HEAVY.fromStep, block: HEAVY.block })));
  }, TEST_LIMIT_MS);

  it(`${ID} a planted one-instance stepper that counts every block on one counter traps fuel in block 1 at the first step and fails, naming the block`, () => {
    const planted = inTheApp('burn_400', 3, { verdict: 'one_instance', planted: 'blocks_share_fuel_counter' });
    expectProblemsNaming(noTrapProblems(planted, 3), ['block 1 of burner trapped fuel at step 0'], 'blocks_share_fuel_counter');
  }, TEST_LIMIT_MS);
});
