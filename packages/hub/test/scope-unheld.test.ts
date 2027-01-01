import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { openRecord, ulid } from '@deepbuild/record';
import { SizeScope } from '../src/scope.js';

const closing: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const close of closing.splice(0).reverse()) await close(); });

it('#324 a stop that is not held is measured at the stop, and the files no check reaches are added once its checks have run', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'scope324-unheld-')));
  closing.push(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'user.name=T', '-c', 'user.email=t@example.test', ...args], { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  writeFileSync(join(dir, 'planned.js'), 'a\n');
  git('add', 'planned.js');
  git('commit', '-q', '-m', 'base');
  const base = git('rev-parse', 'HEAD');
  for (const file of ['read.js', 'unread.js']) writeFileSync(join(dir, file), 'x\n');

  const store = mkdtempSync(join(tmpdir(), 'scope324-record-'));
  closing.push(() => rmSync(store, { recursive: true, force: true }));
  const record = await openRecord({ path: join(store, 'ledger.db'), now: Date.now });
  closing.push(() => record.close());
  const scope = new SizeScope({
    raw: (query, params) => record.raw(query, params), append: async (connection, input) => { await record.append(connection, input); },
    connection: (session) => ({ writer: 'core', actor: 'you', scope: 'you', session }), now: Date.now,
    asks: () => { throw Error('a stop that is not held asks nothing'); }, pin: async () => ({ kind: 'evidence', ref: '0'.repeat(64) }), keep: async () => '0'.repeat(64),
    scopeOf: async () => ({ kind: 'feature', plan: { large: false, scope: { files: ['planned.js'], parts: [], dependencies: [], folders: [] } } }), evidence: store, accepted: undefined,
  });
  const readings = async () => ((await record.raw(`SELECT data FROM events WHERE kind = 'claim.sized' ORDER BY log_pos`)) as { data: string }[])
    .map((r) => JSON.parse(r.data) as { files: number; unreached: string[] | null; sent_back: string[]; asked: string[] })
    .map(({ files, unreached, sent_back, asked }) => ({ files, unreached, sent_back, asked }));

  let checksRan!: (reached: string[]) => void;
  const reachedLater = new Promise<string[]>((done) => { checksRan = done; });
  const stop = scope.atStop({ claim: `claim:${ulid(Date.now())}`, task: `task:${ulid(Date.now())}`, session: 'session-1', agent: 'claude-code', cwd: dir, base, requirements: [], reached: undefined, reachedLater, holds: false, deadline: 0 });
  await expect.poll(readings, { timeout: 10_000 }).toEqual([{ files: 2, unreached: null, sent_back: [], asked: [] }]);
  writeFileSync(join(dir, 'next-turn.js'), 'y\n');
  checksRan(['read.js']);
  expect(await stop).toBeUndefined();
  expect(await readings()).toEqual([{ files: 2, unreached: null, sent_back: [], asked: [] }, { files: 2, unreached: ['unread.js'], sent_back: [], asked: [] }]);
});
