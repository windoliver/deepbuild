import { afterAll, expect, it, vi } from 'vitest';
import { alive, calls, callsOnceOrNow, downsOf, envUp, hubWithProjectProvider, PROVIDER, revokeTrust, serverPids, shown, stopHub, upsIn, type World } from './helpers.ts';

vi.setConfig({ testTimeout: 900_000 });
let world: World | undefined;
afterAll(async () => {
  if (world) await stopHub(world.hub);
}, 60_000);

it('#2315.7023c897 revoking trust in the project the loaded environment@1 provider came with stops its active handle once, and the next deep env up refuses naming the provider, starting no env-local stack', async () => {
  world = await hubWithProjectProvider();
  const { hub, pkg, project } = world;
  const up = await envUp(hub, project);
  expect(up.code, `deep env up exits 0 before the revoke (${shown(up)})`).toBe(0);
  const ups = upsIn(pkg.log, project);
  expect(ups.length, `deep env up asked the project's provider ${PROVIDER} once for ${project}, so it holds an active handle; its log: ${JSON.stringify(calls(pkg.log))}`).toBe(1);
  const handle = String(ups[0]!.handle.id);
  const servers = serverPids(project);
  expect(servers.length, `one stack runs in the project (servers ${servers.join(', ')})`).toBe(1);

  const revoked = await revokeTrust(hub, project);
  expect(revoked.error, `the hub takes your revoke of trust in ${project}: ${JSON.stringify(revoked)}`).toBeUndefined();

  await callsOnceOrNow(pkg.log, () => downsOf(pkg.log, handle).length > 0, 120_000);
  expect(downsOf(pkg.log, handle).length, `the revoke stopped the provider's active handle ${handle} through its own down; its log: ${JSON.stringify(calls(pkg.log))}`).toBe(1);
  expect(alive(servers[0]!), `the stack of handle ${handle} (pid ${servers[0]}) stopped once trust was revoked`).toBe(false);

  const again = await envUp(hub, project);
  expect(again.code, `deep env up after the revoke is refused (${shown(again)})`).not.toBe(0);
  expect(again.out?.status, `deep env up after the revoke isn't ready (${shown(again)})`).not.toBe('ready');
  expect(`${again.stdout}\n${again.stderr}`, `deep env up's refusal names the missing provider ${PROVIDER} (${shown(again)})`).toContain(PROVIDER);
  expect(serverPids(project), `no stack started in the project after the revoke, env-local's or any other`).toEqual(servers);
  expect(upsIn(pkg.log, project).length, `the refused deep env up asked no up of the provider; its log: ${JSON.stringify(calls(pkg.log))}`).toBe(1);
  expect(downsOf(pkg.log, handle).length, `the active handle ${handle} was stopped once, not again; its log: ${JSON.stringify(calls(pkg.log))}`).toBe(1);
});
