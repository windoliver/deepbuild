import { describe, expect, it } from 'vitest';
import { hubWithReplacement, makeRepo, PROVIDER, stopHub } from './helpers.ts';
import { answered, disableThroughHub, downsOf, refusedNaming, stoppedOnce, upThrough } from './hub-person.ts';

describe('#2315 disabling an installed extension through the hub', () => {
  it(`#2315.7023c897 disabling the loaded environment@1 provider through the hub stops its active stack once, and each later deep env up refuses naming ${PROVIDER}, never falling back to env-local`, async () => {
    const { hub, pkg } = await hubWithReplacement();
    const { worktree } = makeRepo();
    const started = await upThrough(hub, pkg, worktree);
    answered(await disableThroughHub(hub, PROVIDER), `extension.disable of ${PROVIDER}`);
    await stoppedOnce(pkg, [started], `${PROVIDER} was disabled`);
    await refusedNaming(hub, pkg, worktree, `${PROVIDER} was disabled`);
    await refusedNaming(hub, pkg, makeRepo().worktree, `${PROVIDER} was disabled`);
    await stopHub(hub);
    expect(downsOf(pkg, started).length, `the disabled provider's handle ${started.handle.id} was stopped once in all, the hub's own stop included`).toBe(1);
  }, 1_800_000);

  it(`#2315.1e785b41 a person disables an installed extension through the hub: its loaded environment@1 fill unloads, and each of its two active handles is stopped once`, async () => {
    const { hub, pkg } = await hubWithReplacement();
    const first = await upThrough(hub, pkg, makeRepo().worktree);
    const second = await upThrough(hub, pkg, makeRepo().worktree);
    answered(await disableThroughHub(hub, PROVIDER), `extension.disable of ${PROVIDER}`);
    await stoppedOnce(pkg, [first, second], `${PROVIDER} was disabled`);
    await refusedNaming(hub, pkg, makeRepo().worktree, `${PROVIDER} was disabled`);
    await stopHub(hub);
    for (const s of [first, second]) expect(downsOf(pkg, s).length, `the handle ${s.handle.id} in ${s.folder} was stopped once in all, the hub's own stop included`).toBe(1);
  }, 1_800_000);
});
