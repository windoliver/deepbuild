import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, expect, test, vi } from 'vitest';
import { MIN, must, PERSON, SHOP } from '../1332/helpers.ts';
import { git, names, REPO } from '../352/helpers.ts';
import { named, type Row } from './helpers.ts';

const FIRST = 100;
const ISSUES = Array.from({ length: 500 }, (_, i) => FIRST + i);
const WORKED = ISSUES.slice(0, 50);
const UNSTARTABLE = 'an-agent-nobody-installed';
const PAIRS = 15;
const BUDGET_MS = 5;
const RUNTIME = join(REPO, 'packages/hub/dist/hub-runtime.js');
const LOGIN_PATH = '/usr/bin:/bin:/usr/sbin:/sbin';
const PIN = { kind: 'evidence', ref: '0'.repeat(64) };

interface Core {
  started(): Promise<void>;
  stop(reason: string): Promise<void>;
  work: { pass(): Promise<boolean>; show(params: object): Promise<{ runs: { issues: (Row & { issue: number })[] }[] }> };
}
interface Opened { core: Core; calls: string[] }
interface Working { session: string; issue: number; folder: string }

const undo: (() => unknown)[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const step of undo.splice(0).reverse()) await step();
}, 2 * MIN);

function ownHome(dir: string): void {
  const saved = { ...process.env };
  undo.push(() => {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  });
  for (const key of Object.keys(process.env)) if (/^(?:DEEP_|GIT_|GH_|GITHUB_|ANTHROPIC_|OPENAI_|CLAUDE|CODEX|XDG_)/.test(key)) delete process.env[key];
  Object.assign(process.env, { HOME: dir, CLAUDE_CONFIG_DIR: join(dir, '.claude'), CODEX_HOME: join(dir, '.codex'), GH_TOKEN: 'a-test-token', PATH: LOGIN_PATH });
}
function sessionsInTheShop(dir: string): { shop: string; working: Working[] } {
  const shop = join(dir, 'shop');
  mkdirSync(shop);
  git(shop, ['init', '-q', '-b', 'main']);
  git(shop, ['remote', 'add', 'origin', `https://github.com/${SHOP}.git`]);
  git(shop, ['commit', '-q', '--allow-empty', '-m', 'Start the shop']);
  const working = WORKED.map((issue) => {
    const folder = join(dir, `yours-${issue}`);
    git(shop, ['worktree', 'add', '-q', '-b', `issue-${issue}`, folder]);
    return { session: randomUUID(), issue, folder };
  });
  return { shop, working };
}
async function recordRun(ledger: string, shop: string, working: Working[], steps: ('asked' | 'paused')[]): Promise<void> {
  const { openRecord, ulid } = await import('../../../packages/record/src/index.ts');
  const record = await openRecord({ path: ledger, now: Date.now });
  const core = { writer: 'core', actor: 'you', scope: 'you' } as const;
  let at = Date.now();
  const append = (who: object, kind: string, v: number, data: object, more: object = {}) => record.append(who as never, { v, id: ulid(++at), kind, ts: at, data: data as never, ...more } as never);
  try {
    for (const s of working) {
      await append({ writer: 'hook', actor: 'you', scope: 'you', session: s.session, agent: 'claude-code' }, 'session.start', 1, { agent: 'claude-code', worktree: s.folder, branch: `issue-${s.issue}`, thread: s.session });
    }
    const id = ulid(++at);
    const ask = `ask:${id}`;
    await append(core, 'ask.created', 1, {
      kind: 'choice', question: 'Let DeepBuild work the set?', options: [{ id: 'allow', label: 'Approve this run', decision: 'allow' }], recommended: 'allow', default: 'allow',
      deadline: at + 60 * MIN, fallback: 'you', owner: 'you', provisional: false, key: 'a'.repeat(64), pinned_to: PIN,
    }, { id });
    await append(core, 'start.approval', 1, {
      ask, repo: shop, issues: ISSUES, agents: [UNSTARTABLE], homes: {}, modes: {}, at_once: 1, plan_share: 100, until: null, hosts: [],
      sandbox: { [UNSTARTABLE]: { sandboxed: true, walls: { writes: true, credentials: true, network: true } } },
    }, { subject: ask });
    await append(core, 'ask.answered', 4, { answer: 'allow', plan_hash: null, decision: 'allow', via: 'card', verified: true, on: PIN, token: 'click', words: null, image: null }, { subject: ask });
    const scope = `work through #${ISSUES[0]} to #${ISSUES.at(-1)}, one at a time`;
    for (const step of steps) await append(core, 'work.run', 1, { ask, step, scope }, { subject: ask });
  } finally {
    await record.close();
  }
}
async function playedForge(): Promise<{ url: string; calls: string[] }> {
  const calls: string[] = [];
  const server = http.createServer((req, res) => {
    const path = req.url ?? '/';
    calls.push(`${req.method} ${path}`);
    const issue = new RegExp(`^/repos/${SHOP}/issues/(\\d+)$`).exec(path)?.[1];
    const linked = Number(new RegExp(`^/repos/${SHOP}/issues/(\\d+)/dependencies/blocked_by$`).exec(path)?.[1] ?? FIRST);
    const played = (n: number) => ({ number: n, title: `Issue ${n}`, body: '', state: 'open' });
    const body = issue ? played(Number(issue)) : path === '/user' ? { login: PERSON } : linked >= FIRST + WORKED.length ? [played(FIRST)] : [];
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  undo.push(() => { server.closeAllConnections(); server.close(); });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls };
}
async function openHub(root: string, shop: string, working: Working[], steps: ('asked' | 'paused')[], plant?: string): Promise<Opened> {
  mkdirSync(root, { mode: 0o700 });
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ runner: { login_path: LOGIN_PATH } })}\n`);
  await recordRun(join(root, 'ledger.db'), shop, working, steps);
  const { url, calls } = await playedForge();
  const { createCore } = await import(pathToFileURL(RUNTIME).href) as { createCore(options: object, emit: () => void): Core };
  const now = Date.now();
  const core = createCore({ root, held: [], clock: { start: now, real: now }, forge: url, ...(plant ? { plant } : {}) }, () => undefined);
  undo.push(() => core.stop('the budget is read'));
  await core.started();
  return { core, calls };
}
async function settledRows({ core }: Opened): Promise<Map<number, Row>> {
  for (const _ of ['the one under way', 'the one that records its rows', 'the one that changes none']) await core.work.pass();
  return new Map((await core.work.show({})).runs[0]?.issues.map((r) => [r.issue, r]));
}

async function passTime({ core }: Opened): Promise<number> {
  const from = performance.now();
  await core.work.pass();
  return performance.now() - from;
}
const median = (values: number[]): number => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!;
interface Reading { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; said: string }
function judged(added: number, load: number, cores: number): Reading {
  const said = `the check added ${added.toFixed(2)} ms to a pass, the median of ${PAIRS} pairs, where under ${BUDGET_MS} ms is asked, at a 1-minute load of ${load.toFixed(1)} on ${cores} cores`;
  return { status: added < BUDGET_MS ? 'PASS' : load >= cores ? 'INCONCLUSIVE' : 'FAIL', said };
}
async function pairedReading(checks: Opened, base: Opened): Promise<{ reading: Reading; forgeCalls: string[] }> {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
  for (const h of [checks, base]) await h.core.work.pass();
  const before = checks.calls.length;
  const added: number[] = [];
  for (let i = 0; i < PAIRS; i++) {
    const times = new Map<Opened, number>();
    for (const h of i % 2 ? [checks, base] : [base, checks]) times.set(h, await passTime(h));
    added.push(times.get(checks)! - times.get(base)!);
  }
  const forgeCalls = checks.calls.slice(before);
  vi.useRealTimers();
  return { reading: judged(median(added), loadavg()[0]!, availableParallelism()), forgeCalls };
}

test(named(7), async (ctx) => {
  must(existsSync(RUNTIME), 'BLOCKED: packages/hub/dist/hub-runtime.js is not built');
  const dir = realpathSync(mkdtempSync('/tmp/db6359-'));
  undo.push(() => rmSync(dir, { recursive: true, force: true }));
  ownHome(dir);
  const { shop, working } = sessionsInTheShop(dir);
  const checks = await openHub(join(dir, 'a'), shop, working, ['asked']);
  const base = await openHub(join(dir, 'b'), shop, working, ['asked', 'paused'], 'run-reads-only-itself');

  const [rows, baseRows] = [await settledRows(checks), await settledRows(base)];
  expect([rows.size, baseRows.size], 'each hub reads the whole set').toEqual([ISSUES.length, ISSUES.length]);
  const waits = (from: Map<number, Row>, s: Working): boolean => from.get(s.issue)?.word === 'queued' && names(from.get(s.issue)?.waits_on ?? '', s.session);
  expect(working.filter((s) => !waits(rows, s)).map((s) => `#${s.issue} reads ${JSON.stringify(rows.get(s.issue))}`), 'each issue one of the 50 live sessions works waits for it, so the pass that is timed makes the check').toEqual([]);
  expect(working.filter((s) => waits(baseRows, s)).map((s) => `#${s.issue}`), "the planted run reads no session, so its pass is the merge base's").toEqual([]);

  const { reading, forgeCalls } = await pairedReading(checks, base);
  expect(forgeCalls, 'the check makes no forge call').toEqual([]);
  if (reading.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: ${reading.said}`);
  expect(reading.status, reading.said).toBe('PASS');
}, 20 * MIN);
