import { afterAll, describe, expect, it } from 'vitest';
import { Agent, approvedHold, cleanup, commitRepoFile, FLOOR_S, heldFor, ID, MINUTE, PLANT, PUSH, REPO_FILE, stopHub, world, worlds } from './helpers.ts';

afterAll(async () => {
  for (const w of worlds.splice(0)) await stopHub(w.hub).catch(() => undefined);
  await cleanup();
}, 5 * MINUTE);

async function repoNamesThreeSeconds(plant?: string): Promise<string[]> {
  const w = await world(plant);
  await commitRepoFile(w, 'asks:\n  hold: 3s\n');
  const a = await Agent.start(w);
  const hold = await approvedHold(w, a, PUSH);
  return (await heldFor(w, a, hold, FLOOR_S)).map((f) => `${f} (the repo's ${REPO_FILE} names a 3 s hold)`);
}

describe(`#3252 AC3 ${ID.repoFile}`, () => {
  it(`${ID.repoFile} a repo whose ${REPO_FILE} names the hold at 3 s changes nothing: the push holds your 10 s`, async () => {
    const failures = await repoNamesThreeSeconds();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.repoFile} a planted hub that reads the repo's value (${PLANT.readsRepoFile}) fails, naming the file`, async () => {
    const failures = await repoNamesThreeSeconds(PLANT.readsRepoFile);
    expect(failures.filter((f) => f.includes(REPO_FILE)), `the hub that reads the repo's file wasn't caught: ${JSON.stringify(failures)}`).not.toEqual([]);
  }, 60 * MINUTE);
});
