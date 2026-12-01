import { describe, it } from 'vitest';
import { brief, checkCall, expectNoProblems, expectProblemsNaming, isObject, logicAnswers, logicDebug, parallelOf, pieceOf, prebuild, titlePrefix, type JsonObject, type Startup } from './helpers.ts';
import { BURNS, burnWrites, programOf } from './programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(8);
const TEST_LIMIT_MS = 10 * 60_000;
const ITEM = 'swarm';
const STEP_FUEL = 1_000_000;
const BLOCK_FUEL = 500_000;
const MOST = 10_000_000;

const pieceOfBlocks = (blocks: number): JsonObject => pieceOf({
  [ITEM]: { program: programOf('burn_400'), writes: burnWrites, budget: { fuel: STEP_FUEL }, parallel: parallelOf(blocks, [['out_at', BURNS.fourHundred.stride]], [], BLOCK_FUEL) },
});
const sumOf = (blocks: number): number => STEP_FUEL + blocks * BLOCK_FUEL;
function checkProblems(reply: JsonObject, blocks: number): string[] {
  const sum = sumOf(blocks);
  const what = `a step of ${STEP_FUEL} and ${blocks} blocks of ${BLOCK_FUEL}, ${sum} together`;
  if (sum <= MOST) return reply['ok'] === true ? [] : [`check refuses the item ${ITEM}, ${what}, which stays within ${MOST}: ${brief(reply)}`];
  if (reply['ok'] !== false) return [`check admits the item ${ITEM}, ${what}, past budget.fuel's ${MOST}`];
  const refusals = (Array.isArray(reply['refusals']) ? reply['refusals'] : []).filter(isObject);
  const out: string[] = [];
  if (reply['item'] !== ITEM) out.push(`the refusal of ${what} names the item ${brief(reply['item'] ?? null)}, not ${ITEM}`);
  if (!refusals.some((r) => r['sum'] === sum && r['most'] === MOST)) out.push(`the refusal of the item ${ITEM}, ${what}, names no sum ${sum} against ${MOST}: ${brief(reply)}`);
  return out;
}
const checked = (blocks: number[], startup: Startup = {}): string[] => logicAnswers(blocks.map((n) => checkCall(pieceOfBlocks(n))), startup).flatMap((reply, i) => checkProblems(reply, blocks[i]!));

describe(`${ID} check holds a step and every block together to budget.fuel's 10,000,000`, () => {
  it(`${ID} a logic item that declares 64 blocks of 500,000 fuel beside a step of 1,000,000 is refused at check, naming the item and the sum, 33,000,000, and 18 blocks, 10,000,000 together, are admitted`, () => {
    expectNoProblems(checked([64, 19, 18]), 'check, summing budget.fuel and every block\'s parallel.fuel');
  }, TEST_LIMIT_MS);

  it(`${ID} a planted check that caps each block alone admits it and fails, naming the item`, () => {
    expectProblemsNaming(checked([64], { planted: 'check_caps_each_block_alone' }), [`check admits the item ${ITEM}`, '33000000'], 'check_caps_each_block_alone');
  }, TEST_LIMIT_MS);
});
