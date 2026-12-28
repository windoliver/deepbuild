import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { planHash, type ReplayPlan } from '../../../packages/record/src/index.ts';
import { CLI, NODE, childEnv, control, events, own, type Ev, type Hub, type Line } from '../26/helpers.ts';
import { SETTINGS } from '../303/helpers.ts';
import { hookIn, makeWorld, openWiki, REPO, sha256, trustProject, ulid, withRecord, YOU, type Opened, type World } from '../355/helpers.ts';

export const AC4 = '#1159.4f702790';
export const MARKER = 'marigold';
export const RULE = `Run the ${MARKER} check, \`npm test\`, before every commit`;
export const RULES_FILE = 'CLAUDE.md';
export const RULES_TEXT = '# checkout-web\n\n- Keep every price in cents.\n';
export const QUESTION = 'how did we fix the coupon test before, and what did we decide about 缓存?';
export const PAGE = 'repos/checkout-web';
export const ACCOUNT = 'acceptance-1159-ac4b';
export const BOUNDARY = fileURLToPath(new URL('./boundary.mjs', import.meta.url));
const DAY = 86_400_000;

export interface PastTask { word: string; prompt: string; base: number; best: number; rest: number }
export const PAST: PastTask[] = [
  { word: 'coupon', prompt: 'Fix the coupon test: SAVE10 takes 20% off instead of 10%.', base: 0.5, best: 0.8, rest: 0.5 },
  { word: 'shipping', prompt: 'Make shipping free from 50 euros, as the shipping test expects.', base: 0.5, best: 0.85, rest: 0.2 },
  { word: 'rounding', prompt: 'Fix the rounding of the cart total to whole cents.', base: 0.5, best: 0.75, rest: 0.4 },
];

export interface Checkout { dir: string; commit: string }
export interface ReplayWorld extends World { repo: Checkout; page: string; tasks: string[]; trace: string; bin: string; confirm: string }

function datedRepo(dir: string, files: Record<string, string>, at: number): Checkout {
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  const date = new Date(at).toISOString();
  const env = { ...process.env, HOME: dir, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid', GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
  const git = (...args: string[]) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, env, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'Start checkout-web');
  return { dir: realpathSync(dir), commit: git('rev-parse', 'HEAD') };
}

async function archivePastTask(o: Opened, repo: string, task: PastTask, at: number): Promise<string> {
  const session = ulid(at);
  const message = `past-${task.word}`;
  await o.record.append(hookIn(session, 'checkoutweb'), { v: 1, id: ulid(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: repo, branch: 'main', thread: session } });
  const line = { type: 'user', uuid: message, sessionId: session, timestamp: new Date(at).toISOString(), cwd: repo, gitBranch: 'main', message: { role: 'user', content: task.prompt } };
  const put = await o.store.connect({ role: 'deepbuild', via: 'capture' })
    .put({ bytes: new Uint8Array(Buffer.from(`${JSON.stringify(line)}\n`, 'utf8')), kind: 'transcript', source: 'claude-code', redaction: 'complete', license: { name: 'own', allows: [] } });
  expect(put.status, `the evidence store keeps the past ${task.word} task's transcript`).toBe('stored');
  const sha = (put as { evidence: { sha256: string } }).evidence.sha256;
  await o.record.append(YOU, { v: 1, id: ulid(at + 1), kind: 'transcript.archived', ts: at + 1, data: { session: `session:${session}`, evidence: sha } });
  return `session:${session}#${message}`;
}

function fakeAgents(bin: string): void {
  mkdirSync(bin, { recursive: true });
  for (const [name, facts] of [['claude', 'claude-code'], ['codex', 'codex']] as const) {
    const versions = (JSON.parse(readFileSync(join(REPO, 'adapters', `${facts}.facts.json`), 'utf8')) as { versions: string[] }).versions;
    writeFileSync(join(bin, name), `#!${NODE}\nif (process.argv.includes('--version')) console.log(${JSON.stringify(versions.at(-1))}); else { console.error('only the replay stand-in answers for ${name} here'); process.exitCode = 1; }\n`, { mode: 0o755 });
  }
}

export async function checkoutWithPastTasks(w: World): Promise<{ repo: Checkout; tasks: string[] }> {
  const now = Date.now();
  const repo = datedRepo(join(w.tmp, 'checkout-web'), {
    'package.json': '{\n  "name": "checkout-web",\n  "scripts": { "test": "node --test" }\n}\n',
    'src/coupon.js': 'export const discount = (code) => (code === "SAVE10" ? 0.1 : 0);\n',
    [RULES_FILE]: RULES_TEXT,
  }, now - 40 * DAY);
  const tasks: string[] = [];
  await withRecord(w, async (o) => {
    await trustProject(w, o, repo.dir);
    for (const [i, task] of PAST.entries()) tasks.push(await archivePastTask(o, repo.dir, task, now - (3 - i) * DAY));
    const wiki = await openWiki({ record: o.record, folder: w.wiki, now: w.clock.now });
    const learned = await wiki.learn([{ page: PAGE, id: 'tests', text: 'checkout-web runs its tests with `node --test`', scope: 'repo:checkoutweb', sources: [{ repo: repo.dir, path: 'package.json', commit: repo.commit, quote: '"test": "node --test"' }] }]);
    expect(learned.written, `checkout-web's page is written: ${JSON.stringify(learned)}`).toContain(`wiki:${PAGE}#tests`);
  });
  return { repo, tasks };
}

export async function replayWorld(): Promise<ReplayWorld> {
  if (!existsSync(CLI)) throw Error(`${AC4} BLOCKED: packages/cli/dist/main.js is absent; build the workspaces first`);
  const w = makeWorld();
  const { repo, tasks } = await checkoutWithPastTasks(w);
  copyFileSync(join(REPO, 'crates/deep-hook/default-rules.json'), join(w.root, 'rules.json'));
  const bin = join(w.tmp, 'bin');
  fakeAgents(bin);
  writeFileSync(join(w.root, 'config.json'), `${JSON.stringify({ asks: SETTINGS, runner: { login_path: `${bin}:${dirname(NODE)}:/usr/bin:/bin` }, plan: { reserve_pct: 10 } })}\n`);
  mkdirSync(join(w.home, '.claude'), { recursive: true });
  writeFileSync(join(w.home, '.claude.json'), JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT } }));
  writeFileSync(join(w.home, '.claude', '.credentials.json'), '{}');
  const trace = join(w.tmp, 'replay-trace.jsonl');
  writeFileSync(join(w.root, 'replay-script.json'), JSON.stringify({ trace, file: RULES_FILE, rule: RULE, tasks: PAST }));
  const confirm = join(w.tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  return { ...w, repo, page: join(w.wiki, `${PAGE}.md`), tasks, trace, bin, confirm };
}

export async function startReplayHub(w: ReplayWorld): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, NODE_OPTIONS: `--import=${BOUNDARY}`, PATH: `${w.bin}:${dirname(NODE)}:/usr/bin:/bin` });
  expect(env.DEEP_HUB_TEST_EVAL, 'no eval result is handed to the hub').toBeUndefined();
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { out += d; });
  const ready = await new Promise<boolean>((resolve) => {
    let first = '';
    const timer = setTimeout(() => resolve(false), 120_000); // deadline: a hub that never prints its ready line fails BLOCKED
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      first += d;
      if (first.includes('\n')) {
        clearTimeout(timer);
        try { resolve((JSON.parse(first.split('\n')[0]!) as Line).ready === true); } catch { resolve(false); }
      }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!ready) throw Error(`${AC4} BLOCKED: the hub didn't start: ${out.slice(0, 2000)}`);
  return { pid: child.pid!, home: w.home, socket: join(w.root, 'hub.sock'), child, output: () => out };
}

export async function reportWindow(hub: Hub): Promise<void> {
  const conn = await control(hub);
  try {
    const reply = await conn.call('windows.report', { agent: 'claude-code', account: ACCOUNT, rate_limits: { five_hour: { used_percentage: 5, resets_at: Math.floor((Date.now() + 4 * 3_600_000) / 1000) } } });
    expect(reply.error, `the hub takes the plan-window reading: ${JSON.stringify(reply)}`).toBeUndefined();
  } finally {
    conn.close();
  }
}

async function jobsLeft(hub: Hub): Promise<Line[]> {
  const conn = await control(hub);
  try {
    const reply = await conn.call('job.list', {});
    return ((reply.result?.jobs ?? []) as Line[]).filter((j) => ['waiting', 'running', 'stopping'].includes(String(j.state)));
  } finally {
    conn.close();
  }
}

function nextEvent(hub: Hub, after: number, ms: number): Promise<void> {
  const token = readFileSync(join(dirname(hub.socket), 'control.token'), 'utf8').trim();
  return new Promise((resolve) => {
    const socket = connect(hub.socket);
    let pending = '';
    let step = 0;
    const done = () => { clearTimeout(timer); socket.destroy(); resolve(); };
    const timer = setTimeout(done, Math.max(0, ms)); // deadline: the caller reads the record again when no event came
    socket.on('error', done);
    socket.setEncoding('utf8').on('data', (chunk: string) => {
      pending += chunk;
      for (let end = pending.indexOf('\n'); end >= 0; end = pending.indexOf('\n')) {
        const line = JSON.parse(pending.slice(0, end)) as Line;
        pending = pending.slice(end + 1);
        step += 1;
        if (step === 1) socket.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        else if (line.role === 'cli') socket.write(`${JSON.stringify({ v: 1, id: 'next', method: 'stream.subscribe', params: { after } })}\n`);
        else if (!(line.id === 'next' && line.result?.subscribed)) return done();
      }
    });
  });
}

export async function jobsEnded(hub: Hub, timeoutMs: number): Promise<Line[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const left = await jobsLeft(hub);
    if (!left.length || Date.now() > deadline) return left;
    await nextEvent(hub, (await events(hub)).at(-1)?.log_pos ?? 0, Math.min(5_000, deadline - Date.now()));
  }
}

export const digestOf = (file: string): string => sha256(readFileSync(file));

function objectsIn(value: unknown): Line[] {
  if (typeof value === 'string' && /^[[{]/.test(value)) { try { return objectsIn(JSON.parse(value)); } catch { return []; } }
  if (!value || typeof value !== 'object') return [];
  return [value as Line, ...Object.values(value).flatMap(objectsIn)];
}

export interface Found { event: Ev; value: Line }
export async function recordedValues(root: string, all: Ev[]): Promise<Found[]> {
  const store = await openEvidenceStore({ root: join(root, 'evidence'), readOnly: true });
  const out: Found[] = [];
  for (const event of all) {
    out.push(...objectsIn(event.data).map((value) => ({ event, value })));
    const hashes = new Set([
      ...(event.kind === 'evidence.stored' && typeof event.data.sha256 === 'string' ? [event.data.sha256] : []),
      ...[...JSON.stringify(event.data).matchAll(/ev:([a-f0-9]{64})/g)].map((m) => m[1]!),
    ]);
    for (const hash of hashes) {
      const bytes = await store.read(hash).catch(() => undefined);
      if (bytes) out.push(...objectsIn(Buffer.from(bytes).toString('utf8')).map((value) => ({ event, value })));
    }
  }
  return out;
}

const isPlan = (v: Line): boolean => Array.isArray(v.tasks) && !!v.variants?.base?.files && !!v.variants?.change?.files && Number.isInteger(v.repeats);
export const planOfRule = (found: Found[]): Found | undefined =>
  found.filter((f) => isPlan(f.value) && String(f.value.variants.change.files[RULES_FILE] ?? '').includes(RULE)).sort((a, b) => a.event.log_pos - b.event.log_pos)[0];
const sameSet = (a: unknown[], b: unknown[]): boolean => a.length === b.length && a.every((x) => b.includes(x));
export const comparisonOver = (found: Found[], plan: Line): Line | undefined =>
  found.map((f) => f.value).find((v) => typeof v.outcome === 'string' && Array.isArray(v.measures) && Array.isArray(v.tasks) && sameSet(v.tasks.map((t: Line) => t.task), plan.tasks));
export const runsUnder = (found: Found[], hash: string): Line[] =>
  found.map((f) => f.value).find((v) => Array.isArray(v.runs) && v.runs.length > 0 && v.runs.every((r: Line) => r.plan === hash))?.runs ?? [];

export async function replayRecorded(hub: Hub, root: string, timeoutMs: number): Promise<{ all: Ev[]; found: Found[]; plan: Found | undefined; comparison: Line | undefined }> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const all = await events(hub);
    const found = await recordedValues(root, all);
    const plan = planOfRule(found);
    const comparison = plan ? comparisonOver(found, plan.value) : undefined;
    if (comparison || Date.now() > deadline) return { all, found, plan, comparison };
    await nextEvent(hub, all.at(-1)?.log_pos ?? 0, Math.min(5_000, deadline - Date.now()));
  }
}

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
export function meanGainProblems(plan: ReplayPlan, runs: Line[], comparison: Line): string[] {
  const problems: string[] = [];
  const gains: number[] = [];
  for (const task of plan.tasks) {
    const grades = (side: string) => runs.filter((r) => r.task === task && r.side === side).map((r) => r.metrics?.grade as number);
    const base = grades('base');
    const change = grades('change');
    if (base.length !== plan.repeats || change.length !== plan.repeats || [...base, ...change].some((g) => typeof g !== 'number')) {
      problems.push(`${task} has ${base.length} base and ${change.length} change grades recorded, not ${plan.repeats} of each`);
      continue;
    }
    const expected = mean(change) - mean(base);
    gains.push(expected);
    const recorded = (comparison.tasks as Line[]).find((t) => t.task === task)?.diff?.grade;
    if (typeof recorded !== 'number' || Math.abs(recorded - expected) > 1e-9) problems.push(`${task}: the comparison's gain is ${String(recorded)}, where the mean of each side's repeats gives ${expected.toFixed(4)} (best repeat of each side gives ${(Math.max(...change) - Math.max(...base)).toFixed(4)})`);
  }
  const measured = (comparison.measures as Line[]).find((m) => m.name === 'grade')?.mean;
  if (gains.length === plan.tasks.length && (typeof measured !== 'number' || Math.abs(measured - mean(gains)) > 1e-9)) problems.push(`the grade's mean gain is ${String(measured)}, not the mean of the tasks' mean gains, ${mean(gains).toFixed(4)}`);
  return problems;
}

export const planHashOf = (plan: Line): string => planHash(plan as ReplayPlan);

export interface TraceLine { kind: string; side?: string; task?: string | null; seen?: string[] }
export const traceOf = (w: ReplayWorld): TraceLine[] => existsSync(w.trace) ? readFileSync(w.trace, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as TraceLine) : [];

export function evalStartAfterPlanProblem(found: Found[], plan: Found, hash: string): string | undefined {
  const report = found.find((f) => f.value.hash === hash && typeof f.value.usage?.ms === 'number' && f.value.after);
  if (!report) return `no report of the replay under plan ${hash.slice(0, 12)} is in the record`;
  const started = report.event.ts - report.value.usage.ms;
  return plan.event.ts <= started ? undefined : `the plan was recorded at ${plan.event.ts}, after the replay started at ${Math.round(started)}`;
}
