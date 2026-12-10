import { describe, expect, it } from 'vitest';
import { alive, calls, makeRepo, PROVIDER, stopHub } from './helpers.ts';
import { answered, downsOf, hubWithProjectReplacement, refusedNaming, stoppedOnce, trustThroughHub, upThrough } from './hub-person.ts';

describe('#2315 revoking trust in a project through the hub', () => {
  it(`#2315.7023c897 revoking trust through the hub in the project the loaded environment@1 provider came with stops its active stack once, and each later deep env up refuses naming ${PROVIDER}, never falling back to env-local`, async () => {
    const { worktree } = makeRepo();
    const { hub, pkg } = await hubWithProjectReplacement(worktree, []);
    const started = await upThrough(hub, pkg, worktree);
    answered(await trustThroughHub(hub, worktree, false), `project.trust of ${worktree} to not trusted`);
    await stoppedOnce(pkg, [started], `trust in ${worktree} was revoked`);
    await refusedNaming(hub, pkg, worktree, `trust in ${worktree} was revoked`);
    await refusedNaming(hub, pkg, worktree, `trust in ${worktree} was revoked and deep env up was refused once`);
    await stopHub(hub);
    expect(downsOf(pkg, started).length, `the handle ${started.handle.id} was stopped once in all, the hub's own stop included`).toBe(1);
  }, 1_800_000);

  it(`#2315.ffc03276 a person revokes trust in a project through the hub: the extension loaded for that project unloads, its active handle stopped once, while revoking another project's trust leaves it loaded`, async () => {
    const project = makeRepo().worktree;
    const other = makeRepo().worktree;
    const { hub, pkg } = await hubWithProjectReplacement(project, [other]);
    const started = await upThrough(hub, pkg, project);
    answered(await trustThroughHub(hub, other, false), `project.trust of ${other} to not trusted`);
    expect(downsOf(pkg, started), `revoking trust in ${other}, a project ${PROVIDER} didn't come with, stops none of its handles. Its log: ${JSON.stringify(calls(pkg.log))}`).toEqual([]);
    expect(alive(started.server), `revoking trust in ${other} leaves the stack in ${project} (pid ${started.server}) running`).toBe(true);
    answered(await trustThroughHub(hub, project, false), `project.trust of ${project} to not trusted`);
    await stoppedOnce(pkg, [started], `trust in ${project} was revoked`);
    await refusedNaming(hub, pkg, project, `trust in ${project} was revoked`);
    await stopHub(hub);
    expect(downsOf(pkg, started).length, `the handle ${started.handle.id} was stopped once in all, the hub's own stop included`).toBe(1);
  }, 1_800_000);
});
