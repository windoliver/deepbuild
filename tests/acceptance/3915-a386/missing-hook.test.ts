import { existsSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, Conn, GENERIC, HOOK_GONE, hookOfCopy, makeCheckout, REBUILD, removeTargetLikeCargoClean, runDeep, startHubFromCopy, thisProcess, tokenOf } from './helpers.ts';

afterEach(cleanup, 60_000); // deadline: stopping the hub by its PID

describe(`${HOOK_GONE} deep land with the hub's deep-hook removed while it runs`, () => {
  it(`${HOOK_GONE} land.round from your own process, once the running hub's deep-hook is removed, is refused with role naming ${REBUILD}`, async () => {
    const hub = await startHubFromCopy();
    const checkout = makeCheckout();
    const token = tokenOf(hub);

    const before = await Conn.open(hub.socket);
    try {
      const hello = await before.helloAsCli(token, thisProcess());
      expect(hello?.role, `control: hello "cli" with the control token is accepted: ${JSON.stringify(hello)}`).toBe('cli');
      const reply = await before.call('land.round', { repo: checkout }, 120_000); // deadline: a landing round over an empty checkout
      expect(reply, 'control: the hub answered land.round while its deep-hook was there').toBeDefined();
      expect(reply?.error?.code, `control: with deep-hook there, land.round from your own process is not refused with role: ${JSON.stringify(reply)}`).not.toBe('role');
    } finally {
      before.close();
    }

    removeTargetLikeCargoClean(hub);
    expect(existsSync(hookOfCopy(hub)), 'the deep-hook the hub started with is gone').toBe(false);

    const after = await Conn.open(hub.socket);
    try {
      const hello = await after.helloAsCli(token, thisProcess());
      expect(hello?.role, `hello "cli" is still answered with the deep-hook gone: ${JSON.stringify(hello)}`).toBe('cli');
      const reply = await after.call('land.round', { repo: checkout }, 120_000); // deadline: a refusal comes before any landing
      expect(reply, 'the hub answered land.round with its deep-hook gone').toBeDefined();
      expect(reply?.result, `land.round was served with the hub's deep-hook gone: ${JSON.stringify(reply)}`).toBeUndefined();
      expect(reply?.error?.code, `land.round with the hub's deep-hook gone must be refused with role: ${JSON.stringify(reply)}`).toBe('role');
      const said = JSON.stringify(reply?.error ?? {});
      expect(said, `the refusal must name ${REBUILD}: ${said}`).toContain(REBUILD);
      expect(said, `the refusal must not tell you to run it again from your own terminal: ${said}`).not.toContain(GENERIC);
    } finally {
      after.close();
    }
  }, 420_000); // deadline: a hub start from a copy, two connections and their replies

  it(`${HOOK_GONE} deep land from your own terminal, once the running hub's deep-hook is removed, exits refused and prints ${REBUILD}, not "${GENERIC}"`, async () => {
    const hub = await startHubFromCopy();
    const checkout = makeCheckout();

    removeTargetLikeCargoClean(hub);
    expect(existsSync(hookOfCopy(hub)), 'the deep-hook the hub started with is gone').toBe(false);

    const ran = await runDeep(hub, ['land', '--repo', checkout], 180_000); // deadline: deep land is refused before any landing
    const shown = `exit ${ran.code}; stdout ${JSON.stringify(ran.stdout)}; stderr ${JSON.stringify(ran.stderr)}`;
    expect(ran.code, `deep land is refused with role, the exit code of a call not decided: ${shown}`).toBe(3);
    expect(ran.stdout, `deep land printed a round as if it ran: ${shown}`).toBe('');
    expect(ran.stderr, `deep land's refusal must name ${REBUILD}: ${shown}`).toContain(REBUILD);
    expect(ran.stderr, `deep land's refusal must not tell you to run it again from your own terminal: ${shown}`).not.toContain(GENERIC);
  }, 420_000); // deadline: a hub start from a copy and one deep command
});
