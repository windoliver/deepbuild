import { afterAll, describe, expect, it } from 'vitest';
import { Agent, approvedHold, CEILING_S, cleanup, FLOOR_S, heldFor, ID, MINUTE, namesSeconds, PLANT, PUSH, setHold, stopHub, tagPush, world, worlds, type World } from './helpers.ts';

afterAll(async () => {
  for (const w of worlds.splice(0)) await stopHub(w.hub).catch(() => undefined);
  await cleanup();
}, 5 * MINUTE);

async function refusedThenHeld(w: World, seconds: number, names: number, push: 'main' | 'tag'): Promise<string[]> {
  const failures: string[] = [];
  const set = await setHold(w, seconds);
  if (!set.refused) failures.push(`setting the hold to ${seconds} s was not refused${set.failure ? `: ${set.failure}` : ''}`);
  else if (!namesSeconds(set.refused, names)) failures.push(`setting the hold to ${seconds} s was refused without naming ${names} s: ${set.refused.slice(0, 300)}`);
  const a = await Agent.start(w);
  const hold = await approvedHold(w, a, push === 'main' ? PUSH : await tagPush(w));
  return [...failures, ...await heldFor(w, a, hold, FLOOR_S)];
}

describe(`#3252 AC2 ${ID.floor}`, () => {
  it(`${ID.floor} setting the hold to 5 s is refused naming 10 s, and the next hold is 10 s`, async () => {
    const failures = await refusedThenHeld(await world(), 5, FLOOR_S, 'main');
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.floor} setting the hold to 121 s is refused naming 120 s, and the next hold is 10 s`, async () => {
    const failures = await refusedThenHeld(await world(), CEILING_S + 1, CEILING_S, 'tag');
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.floor} a planted hub that takes 5 s (${PLANT.takesFive}) starts the push early and fails, naming the step`, async () => {
    const w = await world(PLANT.takesFive);
    const failures = await refusedThenHeld(w, 5, FLOOR_S, 'main');
    const naming = failures.filter((f) => f.includes(PUSH.command));
    expect(naming, `the hub that takes 5 s wasn't caught naming \`${PUSH.command}\`: ${JSON.stringify(failures)}`).not.toEqual([]);
  }, 60 * MINUTE);
});
