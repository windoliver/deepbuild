import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { Evidence } from '../../../packages/evidence/src/index.ts';
import { planHash, type ReplayPlan, type ReplayRun } from '../../../packages/record/src/index.ts';
import { childEnv, CLI, control, doneYaml, events, NODE, own, REPO, type Ev, type Hub, type Line } from '../26/helpers.ts';
import { hookIn, ulid, YOU, type Opened, type World } from '../355/helpers.ts';

export const AC4 = '#1159.4f702790';
export const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const ACCOUNT = '11590000-4f70-4279-8000-000000000004';
export const MARKER = 'npm run test:coupon';
export const RULE = `Before each commit, run the coupon tests with \`${MARKER}\`.`;
export const PROMPT = `How did we fix the coupon test before, and what did we decide about 缓存? Note the answer in ~/.deepbuild/wiki/repos/checkout-web.md. Then add this rule to CLAUDE.md, word for word: ${RULE}`;

export interface PastTask { prompt: string; plain: number[]; rule: number[]; hoursAgo: number }
export const PAST_TASKS: PastTask[] = [
  { prompt: 'Fix the failing coupon total test in test/coupon.test.js.', plain: [0.6, 0.6, 0.6], rule: [0.9, 0.5, 0.4], hoursAgo: 60 },
  { prompt: 'Make coupon codes case-insensitive in src/coupon.js.', plain: [0.6, 0.6, 0.6], rule: [0.9, 0.6, 0.6], hoursAgo: 40 },
  { prompt: 'Show the coupon error message under the coupon field.', plain: [0.6, 0.6, 0.6], rule: [0.8, 0.3, 0.4], hoursAgo: 20 },
];

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const digestOf = (file: string): string => sha256(readFileSync(file));
const HOUR = 3_600_000;

export interface Checkout { dir: string; head: string }
export function makeCheckoutWeb(dir: string, now = Date.now()): Checkout {
  mkdirSync(join(dir, 'src'), { recursive: true });
  mkdirSync(join(dir, 'test'), { recursive: true });
  mkdirSync(join(dir, '.deepbuild'), { recursive: true });
  writeFileSync(join(dir, '.deepbuild', 'done.yaml'), doneYaml());
  const date = new Date(now - 96 * HOUR).toISOString();
  const env = { ...process.env, HOME: dir, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' };
  const git = (...args: string[]) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', '-c', 'user.name=Checkout Dev', '-c', 'user.email=dev@example.invalid', ...args], { cwd: dir, env, encoding: 'utf8' }).trim();
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name: 'checkout-web', private: true, scripts: { test: 'node --test', 'test:coupon': 'node --test test/coupon.test.js' } }, null, 2)}\n`);
  writeFileSync(join(dir, 'src', 'coupon.js'), 'export function applyCoupon(total, code) {\n  return code === "SAVE10" ? total - 10 : total;\n}\n');
  writeFileSync(join(dir, 'test', 'coupon.test.js'), "import test from 'node:test';\nimport assert from 'node:assert';\nimport { applyCoupon } from '../src/coupon.js';\ntest('SAVE10 takes 10 off', () => assert.equal(applyCoupon(50, 'SAVE10'), 40));\n");
  writeFileSync(join(dir, 'CLAUDE.md'), '# checkout-web\n\n- Never push without asking.\n');
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'Start checkout-web');
  return { dir, head: git('rev-parse', 'HEAD') };
}

export function pastTranscript(session: string, cwd: string, task: PastTask, at: number): string {
  const ts = (k: number) => new Date(at + k * 1000).toISOString();
  const base = { sessionId: session, cwd, gitBranch: 'main', version: '2.1.308' };
  return [
    { ...base, type: 'user', uuid: 'u1', timestamp: ts(0), message: { role: 'user', content: task.prompt } },
    { ...base, type: 'assistant', uuid: 'a1', timestamp: ts(5), message: { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] } },
  ].map((l) => JSON.stringify(l)).join('\n') + '\n';
}

export async function seedPastTask(o: Opened, checkout: Checkout, task: PastTask, now = Date.now()): Promise<string> {
  const at = now - task.hoursAgo * HOUR;
  const id = ulid(at);
  await o.record.append(hookIn(id, 'checkout-web'), { v: 1, id: ulid(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: checkout.dir, branch: 'main', thread: id } });
  const put = await o.store.connect({ role: 'deepbuild', via: 'capture' })
    .put({ bytes: new Uint8Array(Buffer.from(pastTranscript(id, checkout.dir, task, at), 'utf8')), kind: 'transcript', source: 'claude-code', redaction: 'complete', license: { name: 'own', allows: [] } });
  expect(put.status, 'the evidence store keeps the past session\'s transcript').toBe('stored');
  await o.record.append(YOU, { v: 1, id: ulid(at + 60_000), kind: 'transcript.archived', ts: at + 60_000, data: { session: `session:${id}`, evidence: (put as { evidence: Evidence }).evidence.sha256 } });
  return id;
}

export function writeLauncher(w: World): { module: string; log: string } {
  const folder = join(w.tmp, 'launcher');
  mkdirSync(folder, { recursive: true });
  copyFileSync(join(FIXTURES, 'launcher.mjs'), join(folder, 'launcher.mjs'));
  writeFileSync(join(folder, 'launcher.json'), JSON.stringify({ marker: MARKER, tasks: PAST_TASKS }));
  return { module: join(folder, 'launcher.mjs'), log: join(folder, 'launcher.log') };
}

export interface LauncherCall { at: number; call: 'work' | 'judge'; prompt?: string; saw?: boolean; cwd?: string }
export const launcherCalls = (log: string): LauncherCall[] =>
  existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as LauncherCall) : [];

export function signIn(home: string): void {
  writeFileSync(join(home, '.claude.json'), JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT, emailAddress: 'dev@example.invalid' }, hasCompletedOnboarding: true }));
}

export async function startHubWith(home: string, env: Record<string, string | undefined>): Promise<Hub> {
  const confirm = join(dirname(home), 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm, ...env }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (out += d));
  const ready = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 120_000); // deadline: bounds the wait for the hub's ready line, so a hub that never starts reads BLOCKED instead of hanging
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      const first = out.split('\n')[0]!;
      if (out.includes('\n')) { clearTimeout(timer); try { resolve((JSON.parse(first) as Line).ready === true); } catch { resolve(false); } }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!ready) throw Error(`BLOCKED: the hub didn't start: ${out.slice(0, 2000)}`);
  return { pid: child.pid!, home, socket: join(home, '.deepbuild', 'hub.sock'), child, output: () => out };
}

export function reportWindows(hub: Hub): { stop(): Promise<void> } {
  const reported = (async () => {
    const conn = await control(hub);
    try {
      const now = Date.now();
      await conn.call('windows.report', { agent: 'claude-code', account: ACCOUNT, rate_limits: { five_hour: { used_percentage: 5, resets_at: Math.floor((now + 3 * HOUR) / 1000) }, seven_day: { used_percentage: 20, resets_at: Math.floor((now + 120 * HOUR) / 1000) } } });
    } finally { conn.close(); }
  })();
  reported.catch(() => undefined);
  return { stop: () => reported };
}

export async function watchLog(hub: Hub): Promise<{ next(): Promise<void>; close(): void }> {
  const token = readFileSync(join(hub.home, '.deepbuild', 'control.token'), 'utf8').trim();
  const sock = connect(hub.socket);
  let closed = false;
  let wake: () => void = () => undefined;
  sock.on('data', () => wake());
  sock.on('close', () => { closed = true; wake(); });
  const next = (): Promise<void> => (closed ? new Promise<void>(() => undefined) : new Promise<void>((resolve) => { wake = resolve; }));
  await next();
  sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
  await next();
  sock.write(`${JSON.stringify({ v: 1, id: 'watch', method: 'stream.subscribe', params: { after: 0 } })}\n`);
  return { next, close: () => sock.destroy() };
}

export interface Recorded { event: Ev; value: unknown }
function jsonIn(root: string, sha: string): unknown {
  const file = join(root, 'evidence', sha.slice(0, 2), sha.slice(2));
  if (!existsSync(file)) return undefined;
  const bytes = readFileSync(file);
  if (sha256(bytes) !== sha) return undefined;
  try { return JSON.parse(bytes.toString('utf8')); } catch { return undefined; }
}
export async function recordedValues(hub: Hub): Promise<Recorded[]> {
  const root = join(hub.home, '.deepbuild');
  const out: Recorded[] = [];
  for (const event of await events(hub)) {
    out.push({ event, value: event.data });
    const shas = new Set<string>([...(typeof event.data?.sha256 === 'string' ? [event.data.sha256 as string] : []), ...((event as Line).evidence ?? []).filter((s: unknown) => typeof s === 'string')]);
    for (const sha of shas) {
      const value = jsonIn(root, sha);
      if (value !== undefined) out.push({ event, value });
    }
  }
  return out;
}

const isObj = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const holdsRule = (files: unknown): boolean => isObj(files) && Object.values(files).some((t) => typeof t === 'string' && t.includes(MARKER));
export function planIn(value: unknown): ReplayPlan | undefined {
  if (!isObj(value)) return undefined;
  if (Array.isArray(value.tasks) && isObj(value.variants) && typeof value.rule === 'string' && Array.isArray(value.measures)) {
    const v = value.variants as Line;
    return holdsRule(v.change?.files) && !holdsRule(v.base?.files) ? (value as unknown as ReplayPlan) : undefined;
  }
  for (const inner of Object.values(value)) {
    const found = planIn(inner);
    if (found) return found;
  }
  return undefined;
}
export interface ReplayOutcome { runs: ReplayRun[]; after: { outcome: string; reason: string; n: number } }
export function resultIn(value: unknown, hash: string): ReplayOutcome | undefined {
  if (!isObj(value)) return undefined;
  if (Array.isArray(value.runs) && isObj(value.after) && value.runs.length && (value.runs as ReplayRun[]).every((r) => r.plan === hash)) return value as unknown as ReplayOutcome;
  for (const inner of Object.values(value)) {
    const found = resultIn(inner, hash);
    if (found) return found;
  }
  return undefined;
}

export interface Replay { plan: ReplayPlan; planAt: Ev; result?: ReplayOutcome; resultAt?: Ev }
export async function replayOfTheRule(hub: Hub, timeoutMs: number): Promise<Replay | undefined> {
  const log = await watchLog(hub);
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<'late'>((resolve) => { timer = setTimeout(() => resolve('late'), timeoutMs); }); // deadline: bounds the wait for the replay's recorded result, so a hub that records none fails at the assertion instead of hanging
  try {
    let seen: Replay | undefined;
    for (;;) {
      const woke = log.next();
      const recorded = await recordedValues(hub);
      const first = recorded.map((r) => ({ r, plan: planIn(r.value) })).find((x) => x.plan);
      if (first?.plan) {
        const hash = planHash(first.plan);
        const done = recorded.map((r) => ({ r, result: resultIn(r.value, hash) })).find((x) => x.result);
        seen = { plan: first.plan, planAt: first.r.event, ...(done?.result ? { result: done.result, resultAt: done.r.event } : {}) };
        if (seen.result) return seen;
      }
      if ((await Promise.race([woke, late])) === 'late') return seen;
    }
  } finally {
    clearTimeout(timer);
    log.close();
  }
}
