import { describe, expect, it } from 'vitest';
import {
  CRITERIA, FLOOR, GB, LIGHT_KIND, MB, REMOVES_JOB_OUTPUT, TIMEOUT, ask, bakeCall, cacheCall, caught, diskBytes, jobOutputFailures,
  keysListed, none, removedKeys, seekCall, session, show, useBins, useTemp, type JsonObject,
} from './helpers.ts';

const ID = CRITERIA[2];
const HELD = 2.1 * GB;
const ROOM = HELD - FLOOR;
const JOB_KEY = '579f1654c5c0000000000000000000a1';
const JOB_BYTES = 90 * MB;
const bins = useBins([undefined, REMOVES_JOB_OUTPUT]);
const temp = useTemp();

const held = (extra: JsonObject): JsonObject => ({ ...extra, hold_free: HELD });
const putJobOutput = (store: string): JsonObject =>
  held({ call: 'put', store, kind: LIGHT_KIND, key: JOB_KEY, bytes: JOB_BYTES, rebuild: 'job' });

interface FloorRun { failures: string[]; listing: JsonObject; seek: JsonObject; bake: JsonObject }

async function jobOutputThenBake(bin: string, store: string): Promise<FloorRun> {
  const s = session(bin);
  try {
    const failures: string[] = [];
    const put = await s.call(putJobOutput(store));
    expect([put['ok'], put['written']], `the light job's output is written: ${show(put)}`).toEqual([true, true]);
    const bake = await s.call(held(bakeCall(0, store, { pad_to: 30 * MB })));
    const seek = await s.call(held(seekCall(0, store, 600)));
    const listing = await s.call(cacheCall(store));
    const disk = diskBytes(store);
    if (disk > ROOM) failures.push(`the store takes ${disk} bytes, past the floor's room of ${ROOM}`);
    return { failures, listing, seek, bake };
  } finally {
    s.stop();
  }
}

describe(`${ID} with the volume's free space held at 2.1 GB, writes remove cache entries before crossing the 2 GB floor, never a job's output`, () => {
  it(`${ID} a write that would leave the volume under 2 GB removes the least recently read cache entries first and never writes past the floor`, async () => {
    const store = temp();
    const s = session(bins.bin());
    const failures: string[] = [];
    const keys: string[] = [];
    try {
      for (const r of [0, 1, 2]) {
        const reply = await s.call(held(bakeCall(r, store, { pad_to: 30 * MB })));
        expect([reply['ok'], reply['written']], `revision ${r}'s 30 MB bake fits above the floor: ${show(reply)}`).toEqual([true, true]);
        expect(removedKeys(reply), `revision ${r}'s bake removes nothing`).toEqual([]);
        keys.push(String(reply['key']));
      }
      await s.call(held(seekCall(0, store, 300)));
      for (const [r, gone] of [[3, 1], [4, 2]] as const) {
        const reply = await s.call(held(bakeCall(r, store, { pad_to: 30 * MB })));
        expect([reply['ok'], reply['written']], `revision ${r}'s bake is written once room is made: ${show(reply)}`).toEqual([true, true]);
        expect(removedKeys(reply), `revision ${r}'s bake removes revision ${gone}'s, the least recently read`).toEqual([keys[gone]]);
        keys.push(String(reply['key']));
        const disk = diskBytes(store);
        if (disk > ROOM) failures.push(`after revision ${r}'s bake the store takes ${disk} bytes, past the floor's room of ${ROOM}`);
      }
      expect(keysListed(await s.call(cacheCall(store))), 'the store keeps revisions 0, 3 and 4').toEqual([keys[0]!, keys[3]!, keys[4]!].sort());
    } finally {
      s.stop();
    }
    none(failures, 'no write crosses the 2 GB floor');
  }, TIMEOUT);

  it(`${ID} with only the light job's irradiance bake left, the new entry isn't written, its result is rebuilt when next needed, and the job's output stays`, async () => {
    const got = await jobOutputThenBake(bins.bin(), temp());
    expect([got.bake['ok'], got.bake['written']], `the bake isn't written past the floor: ${show(got.bake)}`).toEqual([true, false]);
    expect(removedKeys(got.bake), 'the bake removes nothing: the job\'s output is all there is').toEqual([]);
    expect([got.seek['ok'], got.seek['simulated']], `the next seek rebuilds the bake by simulating: ${show(got.seek)}`).toEqual([true, true]);
    const free = temp();
    const [, reference] = ask(bins.bin(), [bakeCall(0, free), seekCall(0, free, 600)]);
    expect(got.seek['pixel_hash'], 'the rebuilt frame is the frame with no hold, by pixel hash').toBe(reference?.['pixel_hash']);
    none(jobOutputFailures(got.listing, JOB_KEY), 'the job\'s output stays');
    expect(keysListed(got.listing), 'only the job\'s output is kept').toEqual([JOB_KEY]);
    none(got.failures, 'no write crosses the 2 GB floor');
  }, TIMEOUT);

  it(`${ID} a planted manifest that removes the job's output to make room fails, naming it`, async () => {
    const got = await jobOutputThenBake(bins.bin(REMOVES_JOB_OUTPUT), temp());
    const failures = jobOutputFailures(got.listing, JOB_KEY);
    caught(failures, 'the job\'s output under test-cache-removes-job-output');
    expect(failures[0], 'the failure names the job\'s output').toContain(JOB_KEY);
  }, TIMEOUT);
});
