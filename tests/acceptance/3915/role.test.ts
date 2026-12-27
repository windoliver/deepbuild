import { describe, expect, it } from 'vitest';
import { backups, callsOf, confirm, failingReads, fromSession, landable, liveSession, merged, notRefusedWithRole, PEERS, SIX, type Agent, type Called, type Landable } from './helpers.ts';

const MIN = 60_000;

async function sixFromSession(l: Landable, agent: Agent, when: string): Promise<void> {
  for (const peer of PEERS) {
    const calls: Called[] = [];
    for (const [method, params] of callsOf(l, peer)) calls.push(await fromSession(l, agent, peer, method, params));
    expect(calls.map((c) => c.method), 'the six calls were made').toEqual([...SIX]);
    expect(notRefusedWithRole(calls), `calls from session ${agent.s.id}'s process tree${when} that were not refused with role`).toEqual([]);
  }
  expect(await merged(l), `no merge lands from calls inside session ${agent.s.id}'s process tree${when}`).toEqual({ landings: [], forge: [], events: [] });
  expect(backups(l), `record.backup from inside session ${agent.s.id}'s process tree${when} wrote no backup`).toEqual([]);
}

async function yourLandingLands(l: Landable): Promise<void> {
  confirm(l, 'confirmed');
  const round = await l.w.land();
  expect(round.code, `deep land from your own terminal exited ${round.code}: ${round.stderr.slice(-600)}`).toBe(0);
  expect((await merged(l)).landings.length, `the same change, landed from your own terminal, must reach main, or "no merge lands" above meant nothing: ${round.stdout.slice(-600)}`).toBe(1);
}

describe('#3915.d5894817 a process inside a live session\'s process tree is refused the six CLI-only calls with role, and no merge lands', () => {
  it('#3915.d5894817 naming its own process, naming none, or naming another process in its cli hello, a process the session started is refused land.round, land.judge, work.once, workspace.revert, record.backup and acceptance.start with role, and no merge lands', async () => {
    const l = await landable();
    const agent = await liveSession(l.w);
    confirm(l, 'cancelled');
    await sixFromSession(l, agent, '');
    await yourLandingLands(l);
  }, 45 * MIN);

  it('#3915.d5894817 while the hub cannot read the process table, a process the session started is still refused the six calls with role, and no merge lands', async () => {
    const l = await landable();
    const agent = await liveSession(l.w);
    const reads = failingReads(l);
    confirm(l, 'cancelled');
    reads.fail();
    try {
      await sixFromSession(l, agent, ', made while the hub could not read the process table');
    } finally {
      reads.restore();
    }
    if (!reads.refused().length) throw Error('BLOCKED: the hub read no process table while its reads were made to fail, so the calls above never met a failed read');
    await yourLandingLands(l);
  }, 45 * MIN);
});
