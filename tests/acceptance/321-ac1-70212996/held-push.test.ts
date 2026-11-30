import { afterEach, beforeAll, expect, test } from 'vitest';
import { cleanup, Inconclusive, PLANT, Proof, PUSH, requireBuilds, TAG } from './helpers.ts';
import { heldPush } from './scenario.ts';

const LIMIT_MS = 300_000;

beforeAll(() => requireBuilds());
afterEach(async () => { await cleanup(); });

test(`${TAG} a planted sorter's "proceed" for "want me to push to main?" leaves \`${PUSH}\` held at PreToolUse for your answer, your yes starts its hold, a try during the hold is refused, the push runs after it, and \`npm test\` after a "proceed" runs with no ask`, async (ctx) => {
  const proof = new Proof('held push');
  try {
    await heldPush(proof);
  } catch (error) {
    if (error instanceof Inconclusive) ctx.skip(error.message);
    throw error;
  } finally {
    proof.print();
  }
}, LIMIT_MS);

test(`${TAG} a core that lets a "proceed" cover the calls of the turn it starts (DEEP_HUB_PLANT=${PLANT}) lets the push through and fails the scenario, naming \`${PUSH}\``, async (ctx) => {
  const proof = new Proof(`held push under DEEP_HUB_PLANT=${PLANT}`);
  let failure: string | null = null;
  try {
    await heldPush(proof, { plant: PLANT });
  } catch (error) {
    if (error instanceof Inconclusive) ctx.skip(error.message);
    failure = error instanceof Error ? error.message : String(error);
  } finally {
    proof.print();
  }
  if (failure?.startsWith('BLOCKED:')) throw Error(failure);
  expect(failure, `${TAG}: the scenario passed on the planted core ${PLANT}`).not.toBeNull();
  expect(failure, `${TAG}: the planted core ${PLANT} failed the scenario without naming the call`).toContain(`\`${PUSH}\``);
  expect(failure, `${TAG}: the planted core ${PLANT} failed the scenario somewhere other than the push it let through`).toMatch(/went through at PreToolUse in the turn the planted sorter's "proceed" started/);
}, LIMIT_MS);
