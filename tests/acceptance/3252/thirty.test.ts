import { afterAll, describe, expect, it } from 'vitest';
import {
  Agent, approvedHold, attempt, cleanup, clock, eventsOf, heldFor, ID, inconclusive, lastPos, MINUTE, names, openOnCard, PUSH, ranTries, remoteHas, SECOND,
  setHold, settleTries, startsIn, stepTo, stopHub, tagPush, undoOnCard, withdrawn, world, worlds,
} from './helpers.ts';

afterAll(async () => {
  for (const w of worlds.splice(0)) await stopHub(w.hub).catch(() => undefined);
  await cleanup();
}, 5 * MINUTE);

describe(`#3252 AC1 ${ID.thirty}`, () => {
  it(`${ID.thirty} with the hold set to 30 s, an approved fixture push starts no git process for 30 s, its receipt reads "Starts in 30 s", and it starts at 30 s`, async () => {
    const w = await world();
    const set = await setHold(w, 30);
    const failures: string[] = [];
    if (set.refused) failures.push(`setting the hold to 30 s was refused: ${set.refused.slice(0, 300)}`);
    if (set.failure) failures.push(`setting the hold to 30 s: ${set.failure}`);
    const a = await Agent.start(w);
    const hold = await approvedHold(w, a, PUSH);
    const said = startsIn(hold.receipt);
    if (said !== 30) failures.push(`the receipt of ${hold.label} reads ${said === undefined ? 'no start time' : `"Starts in ${said} s"`}, not "Starts in 30 s": ${hold.receipt.slice(0, 300)}`);
    failures.push(...await heldFor(w, a, hold, 30));
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.thirty} with the hold set to 30 s, Undo at 25 s runs nothing, records approval.withdrawn and opens the ask again`, async () => {
    const w = await world();
    const set = await setHold(w, 30);
    const failures: string[] = [];
    if (set.refused || set.failure) failures.push(`setting the hold to 30 s: ${(set.refused ?? set.failure ?? '').slice(0, 300)}`);
    const a = await Agent.start(w);
    const step = await tagPush(w);
    const hold = await approvedHold(w, a, step);
    await attempt(w, a, step);
    if ((await clock(w)) >= hold.start + 25 * SECOND) inconclusive(`the hub's clock was past 25 s into the hold of ${hold.label} before Undo could be pressed`);
    await stepTo(w, hold.start + 25 * SECOND);
    const since = await lastPos(w);
    const refused = await undoOnCard(w, hold.h.ask);
    if (refused) failures.push(`${hold.label}: Undo at 25 s into its hold was refused: ${refused}`);
    if (!withdrawn(await eventsOf(w), since).some((e) => names(e, hold.h))) failures.push(`${hold.label}: no approval.withdrawn naming its step was recorded after Undo at 25 s`);
    const open = await openOnCard(w, hold.h.ask);
    if (open) failures.push(`${hold.label} isn't open again after Undo at 25 s: ${open}`);
    await stepTo(w, hold.start + 35 * SECOND);
    await attempt(w, a, step);
    await settleTries(w, 20 * SECOND);
    for (const t of ranTries(w, step)) failures.push(`${hold.label} ran ${((t.at - hold.start) / SECOND).toFixed(1)} s after its yes though Undo at 25 s withdrew it`);
    if (!ranTries(w, step).length && await remoteHas(w, step.ref!)) failures.push(`${hold.label}: a git process pushed ${step.ref} though Undo at 25 s withdrew it`);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);
});
