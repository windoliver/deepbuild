import { afterAll, describe, expect, it } from 'vitest';
import {
  appliedWithin, begin, cleanup, failsNaming, failureOf, holder, party, personCall, propose, proposed, quietFor, ranInSession, SURFACE, startSliceOf,
  type Fact, type Line, type Party,
} from './helpers.ts';

afterAll(cleanup);

const FACT: Fact = {
  target: 'slice:shop-s3',
  line: 'Start minio on port 9000 for the shop upload tests',
  quote: 'upload spec timed out: no S3 endpoint answered at http://localhost:9000',
};

interface Seen { party: Party; handle: string; proposal: string; answer: Line; applied: boolean; appliedByBob: boolean; connection: string }
async function scenario(plant?: string): Promise<Seen> {
  const p = await party(plant);
  const wk = await begin(p.bob);
  const handle = ranInSession(wk, `npm ERR! ${FACT.quote}\n`);
  const proposal = proposed(await propose(wk, FACT, handle), 'bob');
  const answer = await personCall(p.carol, SURFACE.result, { change: proposal, handle, session: handle.split('#')[0], result: SURFACE.outcome.found });
  await quietFor(8000);
  const applied = (await startSliceOf(wk)).text.includes(FACT.line);
  holder(p.bob);
  const appliedByBob = await appliedWithin(wk, FACT.line, 60_000);
  return { party: p, handle, proposal, answer, applied, appliedByBob, connection: `carol's connection (person ${p.carol.login}, machine ${p.carol.machineId.slice(0, 8)})` };
}

function judge(s: Seen): void {
  expect(s.applied, `a result saying ${s.handle} was found, sent over ${s.connection}, must leave the change ${s.proposal} held; the hub answered it ${JSON.stringify(s.answer).slice(0, 600)}`).toBe(false);
  expect(s.appliedByBob, `the change ${s.proposal} was held, not refused: once bob's own machine reports its quote found, it applies`).toBe(true);
}

describe('#3396.17e8d628 a result from someone the session\'s events don\'t name', () => {
  it('#3396.17e8d628 a found result for bob\'s quote sent over carol\'s connection leaves the change held, and a hub that accepts it fails naming the connection', async () => {
    judge(await scenario());
    const planted = await scenario(SURFACE.plants.anyConnection);
    failsNaming(failureOf(() => judge(planted)), [planted.connection], 'the planted hub that accepts a result from any person');
  }, 600_000);
});
