import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { cleanup, OLD_SESSIONS, replayedStates, TAG, writeRecordBeforeCodes } from './helpers.ts';

let states: Record<string, string | undefined> = {};

beforeAll(async () => {
  states = await replayedStates(await writeRecordBeforeCodes());
}, 300_000);

afterAll(cleanup, 60_000);

describe(`${TAG} a record written before reading codes, replayed, reads each session's state as the merge base did`, () => {
  for (const o of OLD_SESSIONS) {
    test(`${TAG} ${o.name}: ${o.what}; its readings recorded as words alone, it reads ${o.mergeBase} after the replay`, () => {
      expect(states[o.name], `session ${o.name} (${o.what}) read ${states[o.name] ?? 'no row'} after the replay, where the merge base read ${o.mergeBase}; all: ${JSON.stringify(states)}`).toBe(o.mergeBase);
    });
  }
});
