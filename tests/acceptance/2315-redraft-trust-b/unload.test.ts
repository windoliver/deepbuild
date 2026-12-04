import { assert, expect, test, vi } from 'vitest';
import { alive, callAsCli, callsOnce, downsOf, hubWithProjectProvider, PROVIDER, revokeTrust, startHub, stopHub, upThroughProvider } from './helpers.ts';

vi.setConfig({ testTimeout: 900_000 });

test('#2315.ffc03276 a person revokes trust in a project through the hub, and the extension loaded for that project unloads with its active handle stopped once, and stays unloaded when the hub starts again', async () => {
  const loaded = await hubWithProjectProvider();
  const { pkg, project } = loaded;
  let hub = loaded.hub;
  try {
    const up = await upThroughProvider(loaded);
    assert(typeof up !== 'string', typeof up === 'string' ? up : '');
    const reply = await revokeTrust(hub, project);
    expect(reply.error, `project.trust with trusted false is answered with a result: ${JSON.stringify(reply)}`).toBeUndefined();
    await callsOnce(pkg.log, (lines) => lines.some((l) => l.call === 'down' && l.handle?.id === up.handle.id), 120_000, `${PROVIDER}'s down for ${String(up.handle.id)}`).catch(() => undefined);
    expect(downsOf(pkg.log, up.handle), `${PROVIDER}'s down ran once for the handle its up returned`).toHaveLength(1);
    expect(alive(up.pid), `the stack's process ${up.pid} stopped`).toBe(false);
    const restart = await callAsCli(hub, 'extension.restart', { id: PROVIDER });
    expect(restart.error?.code, `${PROVIDER} is no longer loaded: ${JSON.stringify(restart)}`).toBe('not_found');
    await stopHub(hub);
    hub = await startHub(hub.root, [pkg.entry]);
    const later = await callAsCli(hub, 'extension.restart', { id: PROVIDER });
    expect(later.error?.code, `${PROVIDER} stays unloaded when the hub starts again: ${JSON.stringify(later)}`).toBe('not_found');
    expect(downsOf(pkg.log, up.handle), 'the handle was stopped once in all').toHaveLength(1);
  } finally {
    await stopHub(hub);
  }
});
