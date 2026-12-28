import { afterAll, describe, expect, it } from 'vitest';
import {
  Agent, applyDraft, approvedHold, attempt, cleanup, clock, FLOOR_S, heldFor, ID, inconclusive, MINUTE, PUSH, SECOND, sayHold, stepTo, stopHub, tagPush, world, worlds,
} from './helpers.ts';

afterAll(async () => {
  for (const w of worlds.splice(0)) await stopHub(w.hub).catch(() => undefined);
  await cleanup();
}, 5 * MINUTE);

describe(`#3252 AC5 ${ID.changed}`, () => {
  it(`${ID.changed} with the setting changed from 10 s to 60 s at 4 s into a hold, that push starts at 10 s and the next one at 60 s`, async () => {
    const w = await world();
    const a = await Agent.start(w);
    const draft = await sayHold(w, 60);
    const failures: string[] = [];
    if (!draft.ask) failures.push(`saying a 60 s hold drafted nothing to approve: ${draft.said.slice(0, 300)}`);
    const first = await approvedHold(w, a, PUSH);
    await attempt(w, a, PUSH);
    if ((await clock(w)) >= first.start + 4 * SECOND) inconclusive(`the hub's clock was past 4 s into the hold of ${first.label} before the setting could change`);
    await stepTo(w, first.start + 4 * SECOND);
    const applied = await applyDraft(w, draft);
    if (applied) failures.push(`changing the hold to 60 s at 4 s: ${applied}`);
    else if ((await clock(w)) >= first.start + 9 * SECOND) inconclusive(`the change to 60 s, made at 4 s, was in place only after 9 s on the hub's clock`);
    failures.push(...(await heldFor(w, a, first, FLOOR_S)).map((f) => `${f} (the setting changed to 60 s at 4 s into it)`));
    const next = await approvedHold(w, a, await tagPush(w));
    failures.push(...(await heldFor(w, a, next, 60)).map((f) => `${f} (the next push after the change to 60 s)`));
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);
});
