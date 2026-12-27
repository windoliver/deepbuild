import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { cleanup } from '../26/helpers.ts';
import {
  BUILD_DEEP_HOOK, OLD_ADVICE, cliConnection, codesOf, deepFrom, gitCheckout, guardedCalls, startHubWithNoDeepHook,
  thisProcessAsTheCliNamesIt, type NoHookHub,
} from './helpers.ts';

let hub: NoHookHub;
let repo: string;

beforeAll(async () => {
  hub = await startHubWithNoDeepHook();
  repo = await gitCheckout();
}, 600_000);

afterAll(cleanup, 60_000);

const allRefusedWithRole = (calls: [string, unknown][]): Record<string, string> => Object.fromEntries(calls.map(([method]) => [method, 'role']));

describe('a hub that cannot prove the peer of a cli connection', () => {
  test('#3915.33253a49 lease.wait, lease.gpu, work.approve, start.approve, env.up and env.down are refused with role on a hello that names no peer', async () => {
    const conn = await cliConnection(hub);
    try {
      const calls = guardedCalls(repo);
      expect(await codesOf(conn, calls), `each call's refusal code on a hub with no deep-hook to read the socket's peer\n${hub.output().slice(-2000)}`).toEqual(allRefusedWithRole(calls));
    } finally {
      conn.close();
    }
  }, 300_000);

  test('#3915.33253a49 lease.wait, lease.gpu, work.approve, start.approve, env.up and env.down are refused with role on a hello naming the caller process the OS never confirmed', async () => {
    const conn = await cliConnection(hub, thisProcessAsTheCliNamesIt());
    try {
      const calls = guardedCalls(repo);
      expect(await codesOf(conn, calls), `each call's refusal code when the hello's peer is only the caller's word\n${hub.output().slice(-2000)}`).toEqual(allRefusedWithRole(calls));
    } finally {
      conn.close();
    }
  }, 300_000);
});

describe('deep land on a hub with no deep-hook built', () => {
  test('#3915.e51ffef7 deep land from your own terminal is refused as undecided and tells you to build deep-hook, not to run it again from your own terminal', async () => {
    const ran = await deepFrom(hub, repo, ['land', '--repo', repo]);
    const said = `exit ${String(ran.code)}\nstdout: ${ran.stdout}\nstderr: ${ran.stderr}`;
    expect(ran.code, said).toBe(3);
    expect(ran.stderr, said).toContain(BUILD_DEEP_HOOK);
    expect(ran.stderr, said).not.toContain(OLD_ADVICE);
  }, 300_000);

  test('#3915.e51ffef7 land.round as deep land sends it is refused with role, naming cargo build --locked -p deep-hook', async () => {
    const conn = await cliConnection(hub, thisProcessAsTheCliNamesIt());
    try {
      const reply = await conn.call('land.round', { repo });
      const said = JSON.stringify(reply);
      expect(reply.error?.code, said).toBe('role');
      expect(String(reply.error?.remediation), said).toContain(BUILD_DEEP_HOOK);
      expect(String(reply.error?.remediation), said).not.toContain(OLD_ADVICE);
    } finally {
      conn.close();
    }
  }, 300_000);
});
