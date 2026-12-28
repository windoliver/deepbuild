import { afterAll, expect, it, vi } from 'vitest';
import { alive, call, calls, callsOnceOrNow, downsOf, envUp, hubWithProjectProvider, prompts, PROVIDER, revokeTrust, serverPids, shown, stopHub, upsIn, type World } from './helpers.ts';

vi.setConfig({ testTimeout: 900_000 });
let world: World | undefined;
afterAll(async () => {
  if (world) await stopHub(world.hub);
}, 60_000);

it('#2315.ffc03276 a person revokes trust in a project through the hub, confirmed by the OS, and the extension loaded for that project unloads, each of its two active handles stopped once', async () => {
  world = await hubWithProjectProvider();
  const { hub, pkg, project, worktree } = world;
  const handles: string[] = [];
  const servers: number[] = [];
  for (const folder of [project, worktree]) {
    const up = await envUp(hub, folder);
    expect(up.code, `deep env up in ${folder} exits 0 before the revoke (${shown(up)})`).toBe(0);
    const ups = upsIn(pkg.log, folder);
    expect(ups.length, `deep env up asked the project's provider ${PROVIDER} once for ${folder}; its log: ${JSON.stringify(calls(pkg.log))}`).toBe(1);
    handles.push(String(ups[0]!.handle.id));
    servers.push(...serverPids(folder));
  }
  expect(servers.length, `one stack runs in each of ${project} and ${worktree} (servers ${servers.join(', ')})`).toBe(2);

  const revoked = await revokeTrust(hub, project);
  expect(revoked.error, `the hub takes your revoke of trust in ${project}: ${JSON.stringify(revoked)}`).toBeUndefined();
  expect(prompts(hub), `the OS was asked to confirm you, its prompt naming ${project}`).toContain(project);

  await callsOnceOrNow(pkg.log, () => handles.every((h) => downsOf(pkg.log, h).length > 0), 120_000);
  for (const [i, handle] of handles.entries()) {
    expect(downsOf(pkg.log, handle).length, `the unload stopped active handle ${handle} once, through the provider's own down; its log: ${JSON.stringify(calls(pkg.log))}`).toBe(1);
    expect(alive(servers[i]!), `the stack of handle ${handle} (pid ${servers[i]}) stopped`).toBe(false);
  }

  const loaded = await call(hub, 'extension.restart', { id: PROVIDER });
  expect(loaded.error?.code, `${PROVIDER} is no longer loaded after the revoke, so the hub has nothing of it to restart: ${JSON.stringify(loaded)}`).toBe('not_found');
  for (const handle of handles) expect(downsOf(pkg.log, handle).length, `active handle ${handle} was stopped once, not again; its log: ${JSON.stringify(calls(pkg.log))}`).toBe(1);
});
