// The hub's background jobs (asks' deadlines, leases, the supervisor, retention, staging, rule judging) run on
// timers, where a failure reaches no caller. Each one's last failure is kept and shown in hub.health, so a job that
// keeps failing is seen rather than silently doing nothing (AGENTS.md, invariant 2), and it clears once a run of
// that job succeeds again. Real hub, real record; the test VFS refuses every write while a file exists, as on a
// full disk, so the jobs that write fail for real.
import { rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import Database from 'better-sqlite3';
import { expect, it } from 'vitest';
import { askSources } from '@deepbuild/asks';
import { openRecord, ulid } from '@deepbuild/record';
import { folders, ownHub } from './own-hub.js';

async function waitFor<T>(probe: () => Promise<T | undefined>, ms: number, what: string): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await probe();
    if (v !== undefined) return v;
    if (Date.now() > end) throw Error(`timed out after ${ms} ms waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

it('a background job that fails is named in hub.health with its error, and cleared once it runs clean again', async () => {
  const [home, root] = folders('background', 'home', 'root') as [string, string];
  // An ask that had shown before the hub stopped: #908 leaves its deadline, and the test steps the clock past it.
  const now = Date.now();
  const due = 600_000;
  const record = await openRecord({ path: join(root, 'ledger.db'), now: () => now });
  const taste = askSources().find((row) => row.kind === 'taste')!.fixture.ask as Record<string, unknown>;
  const ask = ulid(now - 60_000);
  const you = { writer: 'core', actor: 'you', scope: 'you' } as const;
  await record.append(you, { v: 6, id: ask, kind: 'ask.created', ts: now - 60_000, data: { ...structuredClone(taste), deadline: now + due } as never });
  await record.append(you, { v: 1, id: ulid(now - 59_000), kind: 'ask.batched', ts: now - 59_000, data: { batch: `now:${new Date(now - 59_000).toISOString()}`, asks: [{ ask: `ask:${ask}`, plan_hash: null }] } as never });
  await record.close();
  // The test VFS reads the ledger as one serialized image, as its last FULL commit left it.
  const image = new Database(join(root, 'ledger.db'));
  // An in-memory image can't be in WAL mode: the record's own restore closes out of WAL the same way.
  image.pragma('journal_mode = DELETE');
  const bytes = image.serialize();
  image.close();
  for (const f of ['ledger.db', 'ledger.db-wal', 'ledger.db-shm']) rmSync(join(root, f), { force: true });
  writeFileSync(join(root, 'ledger.db'), bytes);
  const refuse = join(dirname(root), 'disk-full');
  const { call } = await ownHub(root, home, { DEEP_HUB_TEST_VFS: JSON.stringify({ refuse }), DEEP_HUB_TEST_CLOCK_STEPS: '1' });
  // The disk fills once the hub is up: every write it tries is refused until the file goes. Then the ask comes due.
  writeFileSync(refuse, '');
  await call('test.clock', { advance_ms: due });

  type Jobs = Record<string, { failing: { at: number; error: string } | null }>;
  const asks = await waitFor(async () => {
    const jobs = (await call('hub.health', {})).jobs as Jobs | undefined;
    return jobs?.asks?.failing ? jobs.asks.failing : undefined;
  }, 15_000, 'the asks job to read failing while its default cannot be appended');
  expect(asks.error, 'its failure says why').toMatch(/\S/);
  expect(asks.at, 'its failure says when').toBeGreaterThanOrEqual(now);

  rmSync(refuse);
  await waitFor(async () => {
    const jobs = (await call('hub.health', {})).jobs as Jobs;
    return jobs.asks!.failing === null || undefined;
  }, 15_000, 'the asks job to clear once writes work again');
  const events = await call('events.read', { after: 0, limit: 1000 });
  expect((events.events as { kind: string; subject?: string }[]).some((e) => e.kind === 'ask.defaulted' && e.subject === `ask:${ask}`), 'the default lands once the disk takes writes').toBe(true);
}, 60_000);
