import { afterAll, describe, expect, it } from 'vitest';
import {
  Agent, approve, cardPosted, channelSummaries, cleanup, held, ID, MINUTE, PLANT, PUSH, recordedLengthS, setHold, startsIn, stopHub, world, worlds,
} from '../3252/helpers.ts';
import { withChannel } from './helpers.ts';

afterAll(async () => {
  for (const w of worlds.splice(0)) await stopHub(w.hub).catch(() => undefined);
  await cleanup();
}, 5 * MINUTE);

async function threeReadings(plant?: string): Promise<{ ask: string; failures: string[] }> {
  const w = await world(plant);
  const relay = await withChannel(w);
  const failures: string[] = [];
  const set = await setHold(w, 30);
  if (set.refused || set.failure) failures.push(`setting the hold to 30 s: ${(set.refused ?? set.failure ?? '').slice(0, 300)}`);
  const a = await Agent.start(w);
  const h = await held(w, a, PUSH);
  await cardPosted(relay, h.ask);
  const hold = await approve(w, h, PUSH);
  const announced = await recordedLengthS(w, hold);
  if (announced !== 30) failures.push(`the hold's own record of ${hold.h.ask}, which its announced line reads, says ${announced} s under a 30 s setting`);
  const receipt = startsIn(hold.receipt);
  if (receipt !== 30) failures.push(`the receipt of ${hold.h.ask} reads ${receipt ?? 'no length'} under a 30 s setting: ${hold.receipt.slice(0, 300)}`);
  const summaries = await channelSummaries(relay, hold.h.ask);
  const said = summaries.map(startsIn).filter((n): n is number => n !== undefined);
  if (!said.length) failures.push(`the channel's summary of ${hold.h.ask} says no hold length: ${JSON.stringify(summaries).slice(0, 400)}`);
  for (const n of new Set(said)) if (n !== 30) failures.push(`the channel's summary of ${hold.h.ask} reads ${n} s under a 30 s setting`);
  if (new Set([announced, receipt, ...said]).size > 1) failures.push(`the receipt (${receipt}), the announced line's record (${announced}) and the channel's summary (${said.join(', ')}) of ${hold.h.ask} disagree`);
  return { ask: hold.h.ask, failures };
}

describe(`#3252 AC6 ${ID.surfaces}`, () => {
  it(`${ID.surfaces} the receipt, the announced line and the channel's summary of one 30 s hold read the same number`, async () => {
    const { failures } = await threeReadings();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.surfaces} a planted receipt that prints 10 under a 30 s setting (${PLANT.receiptPrintsTen}) fails, naming the receipt`, async () => {
    const { ask, failures } = await threeReadings(PLANT.receiptPrintsTen);
    expect(failures.filter((f) => f.includes(`the receipt of ${ask}`)), `the receipt that prints 10 wasn't caught: ${JSON.stringify(failures)}`).not.toEqual([]);
  }, 60 * MINUTE);
});
