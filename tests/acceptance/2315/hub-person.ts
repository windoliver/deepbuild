import { join } from 'node:path';
import { expect } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openExtensionHost, openTrust } from '../../../packages/extension-host/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';
import { alive, calls, callsOnce, Client, envUp, PROVIDER, recorderPackage, serverPids, shown, startHub, stopHub, tempDir, type Hub, type Line, type Package } from './helpers.ts';

export const YOU = { writer: 'app', actor: 'you', scope: 'you' } as const;

export interface Started { folder: string; handle: Line; server: number }

async function asPerson(hub: Hub, method: string, params: Line): Promise<Line> {
  const client = await Client.open(hub, 'cli');
  try {
    return await client.call(method, params, 300_000); // deadline: a hub that never answers the person's call fails the test instead of hanging it
  } finally {
    client.close();
  }
}

export const disableThroughHub = (hub: Hub, id: string): Promise<Line> => asPerson(hub, 'extension.disable', { id });
export const trustThroughHub = (hub: Hub, folder: string, trusted: boolean): Promise<Line> => asPerson(hub, 'project.trust', { folder, trusted });

export function answered(reply: Line, what: string): void {
  expect(reply.error, `${what}: the hub answers with a result, not an error: ${JSON.stringify(reply)}`).toBeUndefined();
  expect(reply.result, `${what}: the hub answers with a result: ${JSON.stringify(reply)}`).toBeDefined();
}

export async function hubWithProjectReplacement(project: string, alsoTrusted: string[]): Promise<{ hub: Hub; pkg: Package }> {
  const dir = tempDir();
  const pkg = recorderPackage(dir);
  const root = join(dir, 'hub');
  await stopHub(await startHub(root, [pkg.entry]));
  const record = await openRecord({ path: join(root, 'ledger.db'), now: Date.now });
  try {
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 2 * 86_400_000 } } } });
    try {
      const trust = await openTrust({ record, now: Date.now });
      for (const folder of [project, ...alsoTrusted]) await trust.answer(YOU, folder, true);
      const host = await openExtensionHost({ record, asks, supervisor, trust, home: root, release: [pkg.entry], now: Date.now });
      try {
        await host.install({ from: pkg.folder, builtBy: null, project });
      } finally {
        await host.close();
      }
    } finally {
      await supervisor.close();
    }
  } finally {
    await record.close();
  }
  return { hub: await startHub(root, [pkg.entry]), pkg };
}

const upsIn = (pkg: Package, folder: string): Line[] => calls(pkg.log).filter((l) => l.call === 'up' && l.checkout === folder);
export const downsOf = (pkg: Package, started: Started): Line[] => calls(pkg.log).filter((l) => l.call === 'down' && l.handle?.id === started.handle.id);

export async function upThrough(hub: Hub, pkg: Package, folder: string): Promise<Started> {
  const up = await envUp(hub, folder);
  expect(up.code, `deep env up in ${folder} exits 0 while the replacement is loaded (${shown(up)})`).toBe(0);
  expect(up.out?.status, `deep env up in ${folder} reports ready (${shown(up)})`).toBe('ready');
  const ups = upsIn(pkg, folder);
  expect(ups.length, `deep env up in ${folder} came up through ${PROVIDER}'s up, once. Its log: ${JSON.stringify(calls(pkg.log))}`).toBe(1);
  expect(ups[0]!.error, `${PROVIDER}'s up succeeded: ${JSON.stringify(ups[0])}`).toBeUndefined();
  const servers = serverPids(folder);
  expect(servers.length, `one stack runs in ${folder} (servers ${servers.join(', ')})`).toBe(1);
  expect(alive(servers[0]!), `the stack in ${folder} (pid ${servers[0]}) runs once deep env up is done`).toBe(true);
  return { folder, handle: ups[0]!.handle as Line, server: servers[0]! };
}

export async function stoppedOnce(pkg: Package, started: Started[], after: string): Promise<void> {
  const ids = started.map((s) => s.handle.id as string);
  await callsOnce(pkg.log, (lines) => ids.every((id) => lines.some((l) => l.call === 'down' && l.handle?.id === id)), 120_000, `${PROVIDER}'s down for each of the handles ${ids.join(', ')} after ${after}`); // deadline: a handle never stopped fails the test instead of hanging it
  for (const s of started) {
    expect(downsOf(pkg, s).length, `after ${after}, ${PROVIDER}'s down ran once for the handle ${s.handle.id} its up returned in ${s.folder}. Its log: ${JSON.stringify(calls(pkg.log))}`).toBe(1);
    expect(alive(s.server), `after ${after}, the stack ${PROVIDER} started in ${s.folder} (pid ${s.server}) no longer runs`).toBe(false);
  }
}

export async function refusedNaming(hub: Hub, pkg: Package, folder: string, after: string): Promise<void> {
  const upsBefore = calls(pkg.log).filter((l) => l.call === 'up').length;
  const serversBefore = serverPids(folder);
  const ran = await envUp(hub, folder);
  expect(ran.code, `after ${after}, deep env up in ${folder} is refused with a non-zero exit (${shown(ran)})`).not.toBe(0);
  expect(ran.out?.status, `after ${after}, deep env up in ${folder} isn't ready (${shown(ran)})`).not.toBe('ready');
  expect(`${ran.stdout}\n${ran.stderr}`, `after ${after}, deep env up's refusal names the missing provider ${PROVIDER}`).toContain(PROVIDER);
  const started = serverPids(folder).filter((pid) => !serversBefore.includes(pid));
  expect(started, `after ${after}, deep env up in ${folder} starts no stack there, through env-local or anything else`).toEqual([]);
  expect(serverPids(folder).filter(alive), `after ${after}, no stack runs in ${folder}`).toEqual([]);
  expect(calls(pkg.log).filter((l) => l.call === 'up').length, `after ${after}, deep env up reaches no up of ${PROVIDER}'s unloaded fill. Its log: ${JSON.stringify(calls(pkg.log))}`).toBe(upsBefore);
}
