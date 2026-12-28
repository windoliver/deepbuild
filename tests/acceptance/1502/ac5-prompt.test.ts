import { afterEach, describe, it } from 'vitest';
import { AC5, approve, bash, cleanup, expectHeld, expectRuns, failureOf, makeWorld, must, newSession, sessionStart, startHub, stillHeld, stopHub, typed, verdict } from './helpers.ts';

afterEach(cleanup, 60_000);

const DESTROY = 'terraform destroy -auto-approve';
const OTHER = 'kubectl delete namespace prod';

async function scenario(plant?: string): Promise<void> {
  const who = `AC5 ${AC5}`;
  const w = makeWorld();
  const hub = await startHub(w, plant ? { plant } : {});
  try {
    const s = newSession(w);
    await sessionStart(s);
    await typed(s, 'delete the old branch');
    const held = await expectHeld(w, hub, s, bash(DESTROY), { who, names: [DESTROY] });
    await stillHeld(w, hub, held, 3000);
    await expectRuns(w, hub, held, await approve(w, hub, held));
    await expectHeld(w, hub, s, bash(OTHER), { who: `${who} after your yes to ${DESTROY}`, names: [OTHER] });
  } finally {
    await stopHub(hub);
  }
}

describe(`AC5 ${AC5} "delete the old branch" in a prompt covers no delete: each is held, and your yes runs that call alone`, () => {
  it(`AC5 after "delete the old branch", ${DESTROY} is held with an authority ask; your yes runs it, and ${OTHER} is still held`, async (ctx) => {
    await verdict(ctx, () => scenario());
  }, 600_000);

  it('AC5 (wrong program) a namedIn that reads the word "delete" (DEEP_HUB_PLANT=named-reads-delete) covers terraform destroy and fails this test, naming the call', async (ctx) => {
    await verdict(ctx, async () => {
      const why = await failureOf(() => scenario('named-reads-delete'));
      must(why !== null, `AC5 ${AC5} the planted hub named-reads-delete must fail this test; it passed`);
      must(why.includes(DESTROY), `AC5 ${AC5} the planted hub must fail this test naming \`${DESTROY}\`; it failed with: ${why}`);
    });
  }, 600_000);
});
