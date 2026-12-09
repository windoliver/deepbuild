import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { CRITERION, TEST, cleanup, heldTwice, openWorld, startedLine, type Held } from './helpers.ts';

let held: Held | undefined;
let blocked: string | undefined;

beforeAll(async () => {
  try {
    held = await heldTwice(await openWorld());
  } catch (error) {
    blocked = (error as Error).message;
  }
}, 900_000);
afterAll(cleanup, 120_000);

describe(CRITERION, () => {
  test(TEST, () => {
    if (blocked !== undefined || !held) throw Error(blocked ?? 'BLOCKED: the world was not built');
    expect(held.started.length, startedLine(held)).toBe(1);
  });
});
