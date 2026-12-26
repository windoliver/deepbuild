import { execFileSync, type ChildProcess } from 'node:child_process';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'vitest';
import { Starts } from '../../../packages/hub/src/starts.ts';
import { Work } from '../../../packages/hub/src/work.ts';
import { openRecord, ulid, type RecordStore } from '../../../packages/record/src/index.ts';
import { CRITERION, MIN, must, SECOND, UNCOVERED } from './helpers.ts';

const ASK = 'ask:01K74FKZVK8Q2X5R7M3N9P4T6W';
const ISSUES = Array.from({ length: 500 }, (_, i) => 100 + i);

const started: ChildProcess[] = [];
const count = (message: unknown): void => { started.push((message as { process: ChildProcess }).process); };
const closes: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const close of closes.splice(0).reverse()) await close(); });

const git = (cwd: string, ...args: string[]): string => execFileSync('git', ['-C', cwd, ...args], {
  encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' },
}).trim();

function shopIn(dir: string): string {
  const shop = join(dir, 'shop');
  git(dir, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  git(dir, 'init', '-q', '-b', 'main', 'shop');
  git(shop, 'remote', 'add', 'origin', join(dir, 'origin.git'));
  git(shop, 'commit', '-q', '--allow-empty', '-m', 'Start the shop');
  git(shop, 'push', '-q', 'origin', 'main');
  git(shop, 'fetch', '-q', 'origin');
  return shop;
}

function agentOnUncoveredVersion(dir: string): string {
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\necho '${UNCOVERED} (Claude Code)'\n`, { mode: 0o755 });
  return bin;
}

const forge = async (_api: string, path: string): Promise<Response> => {
  if (path.includes('/pulls?') || path.endsWith('/blocked_by')) return Response.json([]);
  const issue = /\/issues\/(\d+)$/.exec(path)?.[1];
  return Response.json(issue ? { number: Number(issue), title: `Issue ${issue}`, body: '', state: 'open' } : { login: 'maya' });
};

async function runOf500(): Promise<{ record: RecordStore; pass(afterMs: number): Promise<void>; waiting(): Promise<number> }> {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh6357-')));
  closes.push(() => rmSync(dir, { recursive: true, force: true }));
  const [shop, bin] = [shopIn(dir), agentOnUncoveredVersion(dir)];
  let now = Date.now();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: () => now });
  closes.push(() => record.close());
  const appendCore = async (kind: string, data: object, o: { v?: number; subject?: string } = {}): Promise<void> => {
    await record.append({ writer: 'core', actor: 'you', scope: 'you' }, { v: o.v ?? 1, id: ulid(now), kind, ts: now, ...(o.subject ? { subject: o.subject } : {}), data: data as never });
  };
  const walls = { writes: false, credentials: false, network: false };
  await appendCore('work.run', { ask: ASK, step: 'asked', scope: 'work through #100-#599' }, { subject: ASK });
  await appendCore('start.approval', {
    ask: ASK, repo: shop, issues: ISSUES, rule: null, agents: ['claude-code'], homes: {}, modes: {}, at_once: 1, plan_share: 100, until: null, check_wait_ms: 5 * MIN, hosts: [], sandbox: { 'claude-code': { sandboxed: false, walls } },
  }, { v: 3, subject: ASK });
  await appendCore('ask.answered', { answer: 'allow', plan_hash: null, decision: 'allow', via: 'card', verified: true, on: { kind: 'evidence', ref: '0'.repeat(64) }, token: 'click', words: null, image: null }, { v: 4, subject: ASK });

  const shared = { raw: (query: string, params?: never[]) => record.raw(query, params), appendCore, now: () => now, plant: undefined };
  const starts = new Starts({ ...shared, root: join(dir, 'root'), loginPath: () => `${bin}:/usr/bin:/bin`, windowUsed: () => undefined, agentAbove: async () => undefined, agentsApp: () => undefined } as never);
  const work = new Work({
    ...shared, request: forge, api: 'http://forge.invalid', token: async () => 'a-token', repoOf: () => 'maya/shop', starts: () => starts,
    landing: () => ({ again: async () => undefined, work: async () => ({ landed: [], held: [], sent_back: [], stopped: null }), headOf: async () => git(shop, 'rev-parse', 'main') }),
    asks: () => ({ raise: async () => { throw Error('a refusal raises no ask'); } }), spaces: () => ({ idAt: () => undefined }), deadEnds: { record: async () => undefined, passed: async () => undefined, of: async () => [] },
    sized: async () => new Set(), mustRun: async () => undefined, goesOn: () => false, yours: () => [],
  } as never);
  closes.push(() => { work.close(); starts.close(); });
  return {
    record,
    pass: async (afterMs) => { now += afterMs; await (work as unknown as { pass(): Promise<boolean> }).pass(); },
    waiting: async () => (await work.show({})).runs[0]!.issues.filter((r) => JSON.stringify(r).includes(UNCOVERED)).length,
  };
}

test(CRITERION[6], async () => {
  const { record, pass, waiting } = await runOf500();
  subscribe('child_process', count);
  closes.push(() => { unsubscribe('child_process', count); });
  const kindsSince = async (pos: number): Promise<string[]> => ((await record.raw('SELECT kind FROM events WHERE log_pos > ? ORDER BY log_pos', [pos])) as { kind: string }[]).map((e) => e.kind);
  const lastPos = async (): Promise<number> => ((await record.raw('SELECT max(log_pos) AS at FROM events')) as { at: number }[])[0]!.at;
  await pass(0);
  must((await waiting()) === ISSUES.length, `BLOCKED: ${await waiting()} of ${ISSUES.length} issues wait on the refused version after the first pass`);

  const before = await lastPos();
  started.length = 0;
  await pass(2 * SECOND);
  const ran = started.map((p) => p.spawnargs.slice(0, 6).join(' '));
  const appended = await kindsSince(before);
  must(ran.length === 0 && appended.length === 0, `a pass over ${ISSUES.length} waiting issues ran ${ran.length} processes and appended ${appended.length} events: ${[...new Set(ran)].slice(0, 5).join('; ')}; ${[...new Set(appended)].join(', ')}`);

  await pass(MIN);
  must(started.some((p) => p.spawnargs.includes('--version')), 'the passes go on: once the wait is over the agent is asked for its version again');
}, 60 * MIN);
