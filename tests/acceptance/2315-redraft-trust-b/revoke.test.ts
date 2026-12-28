import { assert, expect, test, vi } from 'vitest';
import { alive, calls, callsOnce, downsOf, envUp, hubWithProjectProvider, PROVIDER, revokeTrust, serverPids, shown, stopHub, upThroughProvider } from './helpers.ts';

vi.setConfig({ testTimeout: 900_000 });

test('#2315.7023c897 revoking trust in the project through the hub stops the active stack of its environment@1 provider once, and the next deep env up refuses naming the provider instead of falling back to env-local', async () => {
  const loaded = await hubWithProjectProvider();
  const { hub, pkg, project } = loaded;
  try {
    const up = await upThroughProvider(loaded);
    assert(typeof up !== 'string', typeof up === 'string' ? up : '');
    const reply = await revokeTrust(hub, project);
    expect(reply.error, `project.trust with trusted false is answered with a result: ${JSON.stringify(reply)}`).toBeUndefined();
    await callsOnce(pkg.log, (lines) => lines.some((l) => l.call === 'down' && l.handle?.id === up.handle.id), 120_000, `${PROVIDER}'s down for ${String(up.handle.id)}`).catch(() => undefined);
    expect(downsOf(pkg.log, up.handle), `${PROVIDER}'s down ran once for the handle its up returned`).toHaveLength(1);
    expect(alive(up.pid), `the stack's process ${up.pid} stopped`).toBe(false);
    const upsBefore = calls(pkg.log).filter((l) => l.call === 'up' && l.checkout === project).length;
    const again = await envUp(hub, project);
    expect(again.code, `deep env up after the revoke exits non-zero: ${shown(again)}`).not.toBe(0);
    expect(again.out?.status, shown(again)).not.toBe('ready');
    expect(`${again.stdout}\n${again.stderr}`, `the refusal names the missing provider ${PROVIDER}: ${shown(again)}`).toContain(PROVIDER);
    expect(serverPids(project), `no stack started in ${project} after the revoke, through env-local or otherwise`).toEqual([up.pid]);
    expect(calls(pkg.log).filter((l) => l.call === 'up' && l.checkout === project), `${PROVIDER} was asked for no new stack`).toHaveLength(upsBefore);
    expect(downsOf(pkg.log, up.handle), 'the handle was stopped once in all').toHaveLength(1);
  } finally {
    await stopHub(hub);
  }
});
