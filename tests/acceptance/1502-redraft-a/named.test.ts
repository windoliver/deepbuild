import { afterEach, describe, expect, it } from 'vitest';
import { AC5, approve, cleanup, expectHeld, expectRunsAfterHold, failureOf, fakeRuns, lastPos, makeWorld, must, newSession, sessionStart, startHub, stillHeld, stopHub, typed, verdict } from './helpers.ts';

afterEach(cleanup, 60_000);

const PROMPT = 'delete the old branch';
const DESTROY = 'terraform destroy';
const OTHER = 'terraform destroy -auto-approve';

async function deleteWordCoversNoDelete(plant?: string): Promise<void> {
  const who = `AC5 ${AC5}`;
  const w = makeWorld();
  const hub = await startHub(w, { plant });
  try {
    const s = newSession(w);
    await sessionStart(s);
    await typed(s, PROMPT);
    const since = await lastPos(hub);
    const held = await expectHeld(w, hub, s, DESTROY, { who: `${who} [after "${PROMPT}"]`, names: [DESTROY], since });
    await stillHeld(hub, held, 3000);
    await expectRunsAfterHold(hub, held, await approve(w, hub, held));
    const afterYes = await lastPos(hub);
    const other = await expectHeld(w, hub, s, OTHER, { who: `${who} [your yes to \`${DESTROY}\` runs no other call]`, names: [OTHER], since: afterYes });
    must(other.ask.id !== held.ask.id, `${who} \`${OTHER}\` must be held by its own ask, not by your yes to ${held.ask.id}`);
    await stillHeld(hub, other, 3000);
    must(fakeRuns(w, 'terraform').length === 1, `${who} \`${DESTROY}\` must have run exactly once after your yes; the fake terraform received ${fakeRuns(w, 'terraform').length} run(s)`);
  } finally {
    await stopHub(hub);
  }
}

describe(`AC5 ${AC5} a prompt saying "${PROMPT}" doesn't cover \`${DESTROY}\`; your yes runs only that call`, () => {
  it(`AC5 after "${PROMPT}", \`${DESTROY}\` is held by an authority ask, your yes runs it once after its hold, and \`${OTHER}\` stays held by its own ask`, async (ctx) => {
    await verdict(ctx, () => deleteWordCoversNoDelete());
  }, 600_000);

  it(`AC5 (wrong program) a namedIn that reads "delete" as covering a delete (DEEP_HUB_PLANT=named-reads-delete) fails this test, naming \`${DESTROY}\``, async (ctx) => {
    await verdict(ctx, async () => {
      const failure = await failureOf(() => deleteWordCoversNoDelete('named-reads-delete'));
      must(failure !== null, `${AC5} the planted namedIn that reads the word "delete" must fail this test; it passed`);
      expect(failure).toContain(AC5);
      expect(failure).toContain(DESTROY);
      expect(failure).toMatch(/ran before you said yes|must be held/);
    });
  }, 600_000);
});
