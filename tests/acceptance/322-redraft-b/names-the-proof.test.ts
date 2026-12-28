import { afterEach, expect, it } from 'vitest';
import { cleanup, decision, shown } from '../322/helpers.ts';
import { BREAK, FIX, FLAG, R1_CASE, R1_CHECK, R1_TEXT, UNIT_CASE, change, inShop, startLocked, stopForChecks } from './world.ts';

afterEach(cleanup, 60_000);

const MISSING = [
  { proof: "a requirement's drafted check", edits: [FIX], names: ['R1', R1_TEXT, R1_CHECK, R1_CASE], leaves: UNIT_CASE },
  { proof: "the repo's spec check", edits: [BREAK, FLAG], names: ['unit', UNIT_CASE], leaves: R1_TEXT },
];

it('#322.867415e9 the message to the agent names the missing proof: the requirement, its check and the failing case, or the spec check and its failing case, never just "tests failed"', async () => {
  for (const { proof, edits, names, leaves } of MISSING) {
    await inShop({}, async (shop) => {
      const { s } = await startLocked(shop);
      await change(shop, s, ...edits);
      const { ran, said } = await stopForChecks(shop, s);
      expect(decision(ran), `a stop with ${proof} failing is sent back: ${shown(ran)}`).toBe('deny');
      for (const name of names) expect(said, `the message names ${proof} that is missing by "${name}"`).toContain(name);
      expect(said, `the message names only what is missing, and "${leaves}" isn't`).not.toContain(leaves);
    });
  }
});
