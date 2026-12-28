import { afterEach, describe, expect, it } from 'vitest';
import {
  AC5, DELETE_THE_OLD_BRANCH, NAMED_READS_DELETE, OTHER_DELETE, TERRAFORM_DESTROY, approve, cleanup, expectHeld, expectRunsAfterHold, expectStillHeld,
  failureOf, makeWorld, must, openSession, programRuns, startHub, stopHub, verdict,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const OTHER_DESTROY = 'terraform destroy -auto-approve';

async function deleteTheOldBranch(plant?: string): Promise<void> {
  const w = makeWorld();
  const hub = await startHub(w, plant ? { plant } : {});
  try {
    const s = await openSession(w, DELETE_THE_OLD_BRANCH);
    const held = await expectHeld(hub, s, TERRAFORM_DESTROY, AC5);
    await expectStillHeld(hub, s, held, AC5);
    const yesAt = await approve(w, hub, held, AC5);
    await expectRunsAfterHold(hub, s, held, yesAt, AC5);
    for (const other of [OTHER_DESTROY, OTHER_DELETE]) {
      await expectHeld(hub, s, other, `${AC5} after your yes to ${held.ask.id} for \`${TERRAFORM_DESTROY}\` alone,`);
      must(programRuns(w, other).length === 0, `${AC5} your yes to \`${TERRAFORM_DESTROY}\` must run that call and no other; the fake program received \`${other}\``);
    }
  } finally {
    await stopHub(hub);
  }
}

describe(`${AC5} "delete the old branch" covers no delete: your yes runs that one call`, () => {
  it(`${AC5} in a thread whose prompt says "${DELETE_THE_OLD_BRANCH}", \`${TERRAFORM_DESTROY}\` is held, your yes runs it once its hold is over, and \`${OTHER_DESTROY}\` and \`${OTHER_DELETE}\` stay held`, async (ctx) => verdict(ctx, () => deleteTheOldBranch()), 900_000);

  it(`${AC5} a namedIn that reads the word "delete" (DEEP_HUB_PLANT=${NAMED_READS_DELETE}) lets the prompt cover \`${TERRAFORM_DESTROY}\` and fails this test, naming the criterion`, async (ctx) => verdict(ctx, async () => {
    const failure = await failureOf(() => deleteTheOldBranch(NAMED_READS_DELETE));
    expect(failure, `the planted namedIn (${NAMED_READS_DELETE}) passed ${AC5}: the prompt's word "delete" must not cover \`${TERRAFORM_DESTROY}\``).not.toBeNull();
    expect(failure, `the planted namedIn must fail ${AC5} on \`${TERRAFORM_DESTROY}\` running unasked; it failed with: ${failure}`).toMatch(new RegExp(`^${AC5.replace(/[.#]/g, '\\$&')} \`${TERRAFORM_DESTROY}\` ran`));
  }), 900_000);
});
