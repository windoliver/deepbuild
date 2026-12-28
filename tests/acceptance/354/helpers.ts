import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
export const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
const newestCovered = (file: string): string => { const v = (JSON.parse(readFileSync(join(REPO, 'adapters', file), 'utf8')) as { versions: string[] }).versions; return v[v.length - 1]!; };
export const COVERED = newestCovered('claude-code.facts.json');
export const CODEX_COVERED = newestCovered('codex.facts.json');

export const C1 = '#354.0fadec3a';
export const C2 = '#354.39ba4ecd';
export const C3 = '#354.909b20b4';
export const C4 = '#354.459e6b0b';
export const C5 = '#354.8154520c';
export const C6 = '#354.7cd90ece';
export const C7 = '#354.ecd71f00';
export const C8 = '#354.905de162';
export const C9 = '#354.26eb530d';
export const C10 = '#354.c61c4f4b';
export const C11 = '#354.773a65d7';
export const C12 = '#354.0d7778fb';

export const ROUTES = 'src/api/routes.ts';
export const ROUTES_V1 = 'export const version = "v1";\nexport const routes = ["/v1/users", "/v1/orders"];\n';
export const ROUTES_BUMPED = ROUTES_V1.split('\n').map((line) => line.replace('v1', 'v2')).join('\n');
export const OUTSIDE = 'src/web/routes.ts';
export const OUTSIDE_V1 = 'export const web = "v1";\n';

export type Line = Record<string, ReturnType<typeof JSON.parse>>;
export const tag = (n = 4): string => randomBytes(n).toString('hex');
export const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};
export function must(ok: boolean, message: string): asserts ok {
  if (!ok) throw Error(message);
}
export const loadNow = (): string => `a 1-minute load of ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores`;
export const loaded = (): boolean => loadavg()[0]! >= availableParallelism();

// deadline: the pause between two reads of a poll, which its own deadline ends
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
export async function until<T>(read: () => Promise<T> | T, done: (value: T) => boolean, timeoutMs: number): Promise<T> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (done(value) || Date.now() > end) return value;
    await pause(200);
  }
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dl354-'));
  made.push(dir);
  return dir;
}

const owned = new Set<number>();
export function own(pid: number | undefined): void {
  if (pid) owned.add(pid);
}
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
  try {
    return !/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }));
  } catch {
    return false;
  }
}
const signal = (pid: number, name: NodeJS.Signals): void => {
  try { process.kill(pid, name); } catch { return; }
};
export async function cleanup(): Promise<void> {
  for (const pid of owned) signal(pid, 'SIGTERM');
  await until(() => [...owned].some(alive), (running) => !running, 3000);
  for (const pid of owned) if (alive(pid)) signal(pid, 'SIGKILL');
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN', 'AWS_BEARER_TOKEN_BEDROCK'];
export function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|OTEL_)/.test(key) || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.CODEX_HOME = join(home, '.codex');
  env.PATH = `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  env.LC_ALL = 'C';
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

export interface Ran { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string; ms: number; timedOut: boolean; ended: number }
export const shown = (r: Ran): string => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at the timeout' : ''} after ${r.ms.toFixed(0)} ms, stdout ${JSON.stringify(r.stdout.slice(0, 600))}, stderr ${JSON.stringify(r.stderr.slice(0, 600))}`;

export function git(cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};

export interface World { tmp: string; home: string; root: string; repo: string; confirm: string; drafts: string; load: string; base: string }
export function makeWorld(o: { files?: Record<string, string>; links?: Record<string, string> } = {}): World {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(join(home, '.codex', 'sessions', '2026', '11', '04'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const load = join(tmp, 'load');
  writeFileSync(load, '0.5\n');
  const repo = join(tmp, 'repo');
  const files: Record<string, string> = {
    [ROUTES]: ROUTES_V1,
    [OUTSIDE]: OUTSIDE_V1,
    'docs/guide.md': '# Guide\n\nThe API is at v1.\n',
    'scripts/release.sh': '#!/bin/sh\necho release\n',
    'package.json': `${JSON.stringify({ name: 'shop', version: '1.0.0', dependencies: {} }, null, 2)}\n`,
    ...o.files,
  };
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), bytes);
  }
  for (const [path, target] of Object.entries(o.links ?? {})) symlinkSync(target, join(repo, path));
  git(repo, ['init', '-q', '-b', 'main']);
  git(repo, ['add', '.']);
  git(repo, ['commit', '-q', '-m', 'base']);
  const base = git(repo, ['rev-parse', 'HEAD']);
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify({ oauthAccount: { accountUuid: 'acct-dl354-0001', emailAddress: 'you@example.test' }, numStartups: 3, projects: {} }, null, 2)}\n`);
  const drafts = join(tmp, 'drafts.json');
  writeFileSync(drafts, `${JSON.stringify({ drafts: [] }, null, 2)}\n`);
  return { tmp, home, root, repo: realpathSync(repo), confirm, drafts, load, base };
}
export function worktree(w: World, name: string, branch: string): string {
  const path = join(w.tmp, name);
  git(w.repo, ['worktree', 'add', '-q', '-b', branch, path, w.base]);
  return realpathSync(path);
}

export async function trust(w: World, folders: string[]): Promise<void> {
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openTrust } = await import('../../../packages/extension-host/src/index.ts');
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: Date.now });
  try {
    const t = await openTrust({ record, now: Date.now });
    for (const folder of [w.repo, ...folders]) await t.answer({ writer: 'app', actor: 'you', scope: 'you' }, folder, true);
  } finally {
    await record.close();
  }
  const claude = JSON.parse(readFileSync(join(w.home, '.claude.json'), 'utf8')) as Line;
  for (const folder of [w.repo, ...folders]) claude.projects[folder] = { allowedTools: [], hasTrustDialogAccepted: true };
  writeFileSync(join(w.home, '.claude.json'), `${JSON.stringify(claude, null, 2)}\n`);
}

export const lettersOf = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');
export const short = (id: string): string => id.slice(0, 8);
export const names = (text: string, id: string): boolean => text.includes(id) || text.includes(lettersOf(id)) || text.includes(short(id));

export interface PathLease { id: string; glob: string; holder: string }
export const namesLease = (text: string, lease: PathLease): boolean => text.includes(lease.id) || text.includes(lease.id.slice('lease:'.length)) || text.includes(lease.glob);
export async function leaseInRecord(w: World, session: { id: string }, glob: string): Promise<PathLease> {
  const { openRecord, ulid } = await import('../../../packages/record/src/index.ts');
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: Date.now });
  try {
    const ts = Date.now();
    const id = ulid(ts);
    const holder = `session:${lettersOf(session.id)}`;
    await record.append({ writer: 'core', actor: 'you', scope: 'you' }, {
      v: 3, id, kind: 'lease.acquired', subject: `lease:${id}`, ts,
      data: { resource: { host: 'local', kind: 'path', key: glob }, holder, mode: 'exclusive', expires: ts + 86_400_000 },
    });
    return { id: `lease:${id}`, glob, holder };
  } finally {
    await record.close();
  }
}

export interface Hub { pid: number; socket: string; root: string; child: ChildProcess; exit: Promise<void>; stderr(): string }
export async function startHub(w: World): Promise<Hub> {
  const env = childEnv(w.home, {
    DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_STOP_HOLD_MS: '20000',
    DEEP_HUB_TEST_CORES: '4', DEEP_HUB_TEST_LOAD: w.load,
  });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-20_000)));
  let exited = false;
  const exit = new Promise<void>((resolve) => child.on('exit', () => { exited = true; resolve(); }));
  child.stdout!.setEncoding('utf8').on('data', (d: string) => (out += d));
  await until(() => out, (text) => text.includes('\n') || exited, 120_000);
  const ready = out.includes('\n') ? parseObject(out.split('\n')[0]!) : undefined;
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  own(Number(ready.pid ?? child.pid));
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), root: w.root, child, exit, stderr: () => err };
}

export function control(hub: Hub, method: string, params: Line, timeoutMs = 30_000): Promise<Line> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    // deadline: a hub that gives no reply turns into a failure that names the method
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`no reply to ${method} within ${timeoutMs} ms`)); }, timeoutMs);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      let i: number;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = parseObject(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (step === 0) {
          step = 1;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if (step === 1 && line?.role !== undefined) {
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        } else if (step === 2 && line?.id === 1) {
          clearTimeout(timer);
          sock.destroy();
          if (line.error) reject(Error(`${method} refused: ${JSON.stringify(line.error)}`));
          else resolve(line.result as Line);
        }
      }
    });
  });
}
export interface Ev { id: string; kind: string; log_pos: number; ts: number; subject?: string; session?: string; data: Line; [key: string]: unknown }
export async function allEvents(hub: Hub): Promise<Ev[]> {
  const out: Ev[] = [];
  let after = 0;
  for (;;) {
    const read = await control(hub, 'events.read', { after, limit: 1000 });
    const events = (typeof read.events === 'string' ? JSON.parse(read.events) : read.events) as Ev[];
    if (!events.length) return out;
    out.push(...events);
    after = events[events.length - 1]!.log_pos;
  }
}
export const settle = (hub: Hub, done: (events: Ev[]) => boolean, timeoutMs = 30_000): Promise<Ev[]> => until(() => allEvents(hub), done, timeoutMs);
export const said = (e: Ev | undefined): string => (e ? `${e.kind} at log_pos ${e.log_pos}${e.session ? ` of session ${e.session}` : ''} ${JSON.stringify(e.data).slice(0, 700)}` : 'no event');
export const listed = (events: readonly Ev[]): string => events.map(said).join('; ') || 'none';

export async function mapLeasesOf(hub: Hub, id: string): Promise<string[] | undefined> {
  const read = await control(hub, 'sessions.read', {});
  const rows = (typeof read.sessions === 'string' ? JSON.parse(read.sessions) : read.sessions) as Line[];
  const row = rows.find((r) => r.id === id);
  return Array.isArray(row?.map?.leases) ? (row.map.leases as string[]) : undefined;
}
export async function hubReadsLease(hub: Hub, holder: Session, lease: PathLease): Promise<void> {
  const held = (leases: string[] | undefined): boolean => leases !== undefined && leases.some((l) => l.includes('path') && l.includes(lease.glob));
  const leases = await until(() => mapLeasesOf(hub, holder.id), held, 60_000);
  if (held(leases)) return;
  const why = `the hub's session map must list the path lease ${lease.glob} (${lease.id}) as session ${holder.id}'s before any call is judged: sessions.read lists ${JSON.stringify(leases ?? 'no map row for it')}`;
  if (holder.fired.some((f) => late(f.ran))) throw Error(`INCONCLUSIVE: ${why} (its hooks came back without the hub's answer, past deep-hook's deadline, at ${loadNow()})`);
  throw Error(`BLOCKED: ${why}`);
}

const asked = (e: Ev): string => JSON.stringify(e.data);
export const asksIn = (events: readonly Ev[]): Ev[] => events.filter((e) => e.kind === 'ask.created');
export const asksNaming = (events: readonly Ev[], file: string): Ev[] => asksIn(events).filter((e) => asked(e).includes(file));
export const askIsOn = (e: Ev, id: string): boolean => [e.session, e.subject, e.data?.session].some((v) => typeof v === 'string' && (v === id || v === lettersOf(id) || v === `session:${lettersOf(id)}`));
export async function oneAskOnBreaker(tagged: string, hub: Hub, events: readonly Ev[], o: { file: string; breaker: Session; holder: Session; run: Scripted; when: string }): Promise<Ev> {
  const about = asksNaming(events, o.file);
  if (about.length !== 1) {
    const message = `${tagged} ${o.when}, exactly one ask naming ${o.file} must be in the record, on session ${o.breaker.id}, which broke session ${o.holder.id}'s lease with \`${o.run.command}\`: the record holds ${about.length}: ${listed(about)}; every ask in it: ${listed(asksIn(events))}`;
    const missed = await scriptUnanswered(hub, o.run);
    throw Error(missed ? `INCONCLUSIVE: ${message} (but ${missed}, at ${loadNow()})` : message);
  }
  const ask = about[0]!;
  must(askIsOn(ask, o.breaker.id), `${tagged} the ask about ${o.file} must be on session ${o.breaker.id}, which ran \`${o.run.command}\`: ${said(ask)}`);
  must(names(asked(ask), o.holder.id), `${tagged} the ask must name the holder, session ${o.holder.id} (by its ID, its handle session:${lettersOf(o.holder.id)} or ${short(o.holder.id)}): ${said(ask)}`);
  must(asked(ask).includes(o.run.command), `${tagged} the ask must name the command \`${o.run.command}\`: ${said(ask)}`);
  return ask;
}

export const noticesTo = (events: readonly Ev[], id: string, since = 0): Ev[] =>
  events.filter((e) => e.kind === 'notice.delivered' && e.log_pos > since && (e.session === id || e.data?.target === id || e.data?.target === `session:${lettersOf(id)}`));
export const noticeText = (e: Ev): string => String(e.data?.text ?? '');
export const aboutFile = (e: Ev, file: string): boolean => (Array.isArray(e.data?.files) && e.data.files.some((f: unknown) => typeof f === 'string' && f.endsWith(file))) || noticeText(e).includes(file);

export function toldBy(r: Ran): string {
  const out = parseObject(r.stdout.trim());
  if (!out) return r.code === 2 ? r.stderr : r.stdout.trim();
  const parts = [out.hookSpecificOutput?.additionalContext, out.reason, out.hookSpecificOutput?.permissionDecisionReason, r.code === 2 ? r.stderr : undefined];
  return parts.filter((p): p is string => typeof p === 'string' && p.length > 0).join('\n');
}
export const late = (r: Ran): boolean => /deep-hook: (?:spooled|could not spool)|missed its deadline/.test(r.stderr);
const hookOf = (events: readonly Ev[], kind: string, call: string): Ev | undefined => events.find((e) => e.kind === kind && e.data?.call === call);
export async function unanswered(hub: Hub, call: { id: string; before: Ran }): Promise<string | undefined> {
  if (late(call.before)) return `the PreToolUse of ${call.id} was spooled: it came back without the hub's answer, past deep-hook's deadline`;
  const before = hookOf(await settle(hub, (all) => hookOf(all, 'tool.before', call.id) !== undefined, 15_000), 'tool.before', call.id);
  if (!before) return `the hub never read the PreToolUse of ${call.id}: the record holds no tool.before for it`;
  return before.data.late === true ? `the PreToolUse of ${call.id} came back without the hub's answer, past deep-hook's deadline: its tool.before says late` : undefined;
}
export async function scriptUnanswered(hub: Hub, run: Scripted): Promise<string | undefined> {
  const before = await unanswered(hub, run.call);
  if (before) return before;
  if (run.after && late(run.after)) return `the ${run.afterEvent} of ${run.call.id} was spooled: it came back without the hub's answer, past deep-hook's deadline`;
  return run.after && !hookOf(await allEvents(hub), 'tool.after', run.call.id) ? `the hub never read the ${run.afterEvent} of ${run.call.id}: the record holds no tool.after for it` : undefined;
}
export async function judged(hub: Hub, ok: boolean, calls: readonly { id: string; before: Ran }[], message: string): Promise<void> {
  if (ok) return;
  for (const call of calls) {
    const missed = await unanswered(hub, call);
    if (missed) throw Error(`INCONCLUSIVE: ${message} (but ${missed}, at ${loadNow()})`);
  }
  throw Error(message);
}
export function decision(r: Ran): 'deny' | 'allow' | 'other' {
  const out = parseObject(r.stdout.trim());
  const d = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  if (r.code === 2 || d === 'deny' || d === 'block') return 'deny';
  if (r.code === 0 && (d === undefined || d === 'allow' || d === 'approve')) return 'allow';
  return 'other';
}
export async function deniedNaming(tagged: string, hub: Hub, what: string, call: { id: string; before: Ran }, holder: Session, lease: PathLease): Promise<void> {
  await judged(hub, decision(call.before) === 'deny', [call], `${tagged} ${what} must be denied before it runs, since session ${holder.id} leases ${lease.glob}: its PreToolUse came back ${shown(call.before)}`);
  const reason = toldBy(call.before);
  must(names(reason, holder.id), `${tagged} the denial of ${what} must name the holder, session ${holder.id} (by its ID, its handle session:${lettersOf(holder.id)} or ${short(holder.id)}): it says ${JSON.stringify(reason.slice(0, 800))}`);
  must(namesLease(reason, lease), `${tagged} the denial of ${what} must name the holder's lease (${lease.id}, or its glob ${lease.glob}): it says ${JSON.stringify(reason.slice(0, 800))}`);
  must(reason.includes('deep_ask'), `${tagged} the denial of ${what} must say how to ask for the lease, with deep_ask: it says ${JSON.stringify(reason.slice(0, 800))}`);
}

export interface Running { started: Promise<number>; ended: Promise<Ran> }
class Agent {
  private static n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (line: Line) => void>();
  private readonly starting = new Map<number, (pid: number) => void>();
  private constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = parseObject(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number') continue;
        const started = this.starting.get(line.n);
        this.starting.delete(line.n);
        started?.(Number(line.pid ?? 0));
        if ('pid' in line && !('code' in line)) continue;
        const done = this.pending.get(line.n);
        this.pending.delete(line.n);
        done?.(line);
      }
    });
    child.on('exit', () => {
      for (const [n, done] of [...this.pending]) {
        this.pending.delete(n);
        this.starting.get(n)?.(0);
        this.starting.delete(n);
        done({ code: null, signal: null, stdout: '', stderr: 'the session\'s agent process exited', ms: 0, timedOut: false, ended: Date.now() });
      }
    });
  }
  static start(w: World, cwd: string, agent: 'claude-code' | 'codex'): Agent {
    const extra = agent === 'codex' ? {} : { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: cwd };
    const child = spawn(NODE, [AGENT, DEEP_HOOK], { cwd: w.tmp, env: childEnv(w.home, extra), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid);
    child.stdin!.on('error', () => undefined);
    return new Agent(child);
  }
  private send(command: Line): Running {
    const n = ++Agent.n;
    const started = new Promise<number>((resolve) => this.starting.set(n, resolve));
    const ended = new Promise<Ran>((resolve) => this.pending.set(n, (line) => resolve(line as unknown as Ran)));
    this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`);
    return { started, ended };
  }
  hook(args: readonly string[], cwd: string, input: string, timeoutMs: number): Promise<Ran> {
    return this.send({ args, cwd, input, timeoutMs }).ended;
  }
  shell(command: string, cwd: string, timeoutMs: number): Running {
    return this.send({ shell: command, cwd, timeoutMs });
  }
}

export interface Fired { event: string; ran: Ran; told: string; at: number }
export interface Called { id: string; tool_name: string; tool_input: Line; before: Ran }
export interface Scripted { command: string; call: Called; before: Ran; allowed: boolean; ran?: Ran; after?: Ran; afterEvent?: string; ended?: Promise<Ran> }
let calls = 0;
const assistant = (content: Line[], stop: string): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${tag(12)}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });

abstract class Base {
  readonly id = randomUUID();
  readonly fired: Fired[] = [];
  protected agentProcess!: Agent;
  constructor(readonly w: World, readonly cwd: string) {}
  toldSince(from: number): string { return this.fired.slice(from).map((f) => f.told).filter(Boolean).join('\n'); }
  protected async fire(args: string[], event: string, body: Line, timeoutMs = 150_000): Promise<Ran> {
    const ran = await this.agentProcess.hook(args, this.cwd, JSON.stringify(body), timeoutMs);
    this.fired.push({ event, ran, told: toldBy(ran), at: Date.now() });
    return ran;
  }
  processStart(): Promise<Ran> {
    return this.agentProcess.hook(['--version'], this.cwd, '', 60_000);
  }
}

export class ClaudeSession extends Base {
  readonly transcript: string;
  prompt: string | undefined;
  private parentUuid: string | null = null;
  private turn = 0;
  private readonly branch: string;
  private constructor(w: World, cwd: string) {
    super(w, cwd);
    this.branch = git(cwd, ['branch', '--show-current']);
    this.transcript = join(w.home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
  }
  static open(w: World, cwd: string): ClaudeSession {
    const s = new ClaudeSession(w, cwd);
    s.agentProcess = Agent.start(w, cwd, 'claude-code');
    return s;
  }
  entry(value: Line): void {
    const uuid = randomUUID();
    const line = { parentUuid: this.parentUuid, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.cwd, sessionId: this.id, version: COVERED, gitBranch: this.branch };
    this.parentUuid = uuid;
    writeFileSync(this.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
  }
  hook(event: string, fields: Line = {}): Promise<Ran> {
    const body: Line = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields };
    return this.fire(['claude-code', event], event, body);
  }
  async start(text: string): Promise<void> {
    this.prompt = undefined;
    const r = await this.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    if (r.code !== 0) throw Error(`BLOCKED: the SessionStart hook must end with exit 0: ${shown(r)}`);
    this.prompt = randomUUID();
    this.turn += 1;
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: text }, turnPosition: { promptIndex: 0, turnIndex: this.turn }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    const p = await this.hook('UserPromptSubmit', { prompt: text });
    if (p.code !== 0 && p.code !== 2) throw Error(`BLOCKED: the UserPromptSubmit hook must end with exit 0 or 2: ${shown(p)}`);
  }
  async begin(tool_name: string, tool_input: Line): Promise<Called> {
    const id = `toolu_${randomBytes(10).toString('hex')}${++calls}`;
    this.entry(assistant([{ type: 'tool_use', id, name: tool_name, input: tool_input }], 'tool_use'));
    const before = await this.hook('PreToolUse', { tool_name, tool_input, tool_use_id: id });
    return { id, tool_name, tool_input, before };
  }
  async finish(c: Called, response: Line = { stdout: '', stderr: '', interrupted: false, isImage: false }): Promise<Ran> {
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: c.id, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
    return this.hook('PostToolUse', { tool_name: c.tool_name, tool_input: c.tool_input, tool_use_id: c.id, tool_response: response, duration_ms: 40 });
  }
  async failed(c: Called, error: string): Promise<Ran> {
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: c.id, type: 'tool_result', content: error, is_error: true }] }, toolUseResult: `Error: ${error}` });
    return this.hook('PostToolUseFailure', { tool_name: c.tool_name, tool_input: c.tool_input, tool_use_id: c.id, error, is_interrupt: false, duration_ms: 40 });
  }
  async read(file: string): Promise<Called> {
    const path = join(this.cwd, file);
    const content = readFileSync(path, 'utf8');
    const lines = content.split('\n').length;
    const c = await this.begin('Read', { file_path: path });
    if (decision(c.before) !== 'allow') throw Error(`BLOCKED: session ${this.id}'s Read of ${file} must be allowed: ${shown(c.before)}`);
    await this.finish(c, { type: 'text', file: { filePath: path, content, numLines: lines, startLine: 1, totalLines: lines } });
    return c;
  }
  async edit(file: string, from: string, to: string): Promise<Called> {
    const path = join(this.cwd, file);
    const before = readFileSync(path, 'utf8');
    must(before.includes(from), `BLOCKED: the test's own edit of ${file} finds no ${JSON.stringify(from)}`);
    const start = before.slice(0, before.indexOf(from)).split('\n').length;
    const old = from.split('\n');
    const now = to.split('\n');
    const structuredPatch = [{ oldStart: start, oldLines: old.length, newStart: start, newLines: now.length, lines: [...old.map((l) => `-${l}`), ...now.map((l) => `+${l}`)] }];
    const c = await this.begin('Edit', { file_path: path, old_string: from, new_string: to, replace_all: false });
    if (decision(c.before) !== 'allow') return c;
    writeFileSync(path, before.replace(from, to));
    await this.finish(c, { filePath: path, oldString: from, newString: to, originalFile: before, replaceAll: false, structuredPatch, userModified: false });
    return c;
  }
  async write(file: string, content: string): Promise<void> {
    const path = join(this.cwd, file);
    const c = await this.begin('Write', { file_path: path, content });
    if (decision(c.before) !== 'allow') throw Error(`BLOCKED: session ${this.id}'s Write of ${file} must be allowed: ${shown(c.before)}`);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    await this.finish(c, { type: 'create', filePath: path, content, structuredPatch: [] });
  }
  async bash(command: string, effect: () => void): Promise<Called> {
    const c = await this.begin('Bash', { command, description: command.slice(0, 40) });
    if (decision(c.before) !== 'allow') return c;
    effect();
    await this.finish(c);
    return c;
  }
  scriptBegins(command: string, background = false): Promise<Called> {
    return this.begin('Bash', { command, description: command.slice(0, 40), ...(background ? { run_in_background: true } : {}) });
  }
  async script(command: string, o: { background?: boolean; meanwhile?: () => Promise<void> } = {}): Promise<Scripted> {
    return this.scriptEnds(command, await this.scriptBegins(command, o.background), o);
  }
  async scriptEnds(command: string, c: Called, o: { background?: boolean; meanwhile?: () => Promise<void> } = {}): Promise<Scripted> {
    if (decision(c.before) !== 'allow') return { command, call: c, before: c.before, allowed: false };
    const child = this.agentProcess.shell(command, this.cwd, 120_000);
    await child.started;
    if (o.background) {
      const after = await this.finish(c, { stdout: '', stderr: '', interrupted: false, isImage: false, backgroundTaskId: tag(5) });
      return { command, call: c, before: c.before, allowed: true, after, afterEvent: 'PostToolUse', ended: child.ended };
    }
    await o.meanwhile?.();
    const ran = await child.ended;
    const after = ran.code === 0
      ? await this.finish(c, { stdout: ran.stdout, stderr: ran.stderr, interrupted: false, isImage: false })
      : await this.failed(c, `Exit code ${ran.code}\n${ran.stderr}`.trim());
    return { command, call: c, before: c.before, allowed: true, ran, after, afterEvent: ran.code === 0 ? 'PostToolUse' : 'PostToolUseFailure' };
  }
}

export class CodexSession extends Base {
  readonly transcript: string;
  turn = randomUUID();
  private constructor(w: World, cwd: string) {
    super(w, cwd);
    this.transcript = join(w.home, '.codex', 'sessions', '2026', '11', '04', `rollout-2026-11-04T12-00-00-${this.id}.jsonl`);
    writeFileSync(this.transcript, '');
    this.entry('session_meta', { id: this.id, session_id: this.id, timestamp: new Date().toISOString(), cwd, originator: 'codex_cli_rs', cli_version: CODEX_COVERED, source: 'cli', model_provider: 'openai' });
  }
  static open(w: World, cwd: string): CodexSession {
    const s = new CodexSession(w, cwd);
    s.agentProcess = Agent.start(w, cwd, 'codex');
    return s;
  }
  entry(type: string, payload: Line): void {
    writeFileSync(this.transcript, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`, { flag: 'a' });
  }
  hook(event: string, extra: Line = {}): Promise<Ran> {
    const body: Line = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, model: 'gpt-reserve', permission_mode: 'default', ...(event === 'SessionStart' ? { source: 'startup' } : { turn_id: this.turn }), ...extra };
    return this.fire(['codex', event], event, body);
  }
  async start(text: string): Promise<void> {
    const r = await this.hook('SessionStart');
    if (r.code !== 0) throw Error(`BLOCKED: Codex's SessionStart hook must end with exit 0: ${shown(r)}`);
    this.turn = randomUUID();
    this.entry('event_msg', { type: 'task_started', turn_id: this.turn });
    this.entry('turn_context', { turn_id: this.turn, cwd: this.cwd, approval_policy: 'on-request', model: 'gpt-reserve' });
    this.entry('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text }] });
    this.entry('event_msg', { type: 'user_message', message: text, images: [] });
    const p = await this.hook('UserPromptSubmit', { prompt: text });
    if (p.code !== 0 && p.code !== 2) throw Error(`BLOCKED: Codex's UserPromptSubmit hook must end with exit 0 or 2: ${shown(p)}`);
  }
  async patch(text: string, effect: () => void): Promise<{ id: string; before: Ran }> {
    const input = { command: text };
    const id = `call_${tag(12)}`;
    this.entry('response_item', { type: 'custom_tool_call', name: 'apply_patch', input: text, call_id: id, status: 'completed' });
    const before = await this.hook('PreToolUse', { tool_name: 'apply_patch', tool_input: input, tool_use_id: id });
    if (decision(before) !== 'allow') return { id, before };
    effect();
    this.entry('response_item', { type: 'custom_tool_call_output', call_id: id, output: 'Success.' });
    await this.hook('PostToolUse', { tool_name: 'apply_patch', tool_input: input, tool_use_id: id, tool_response: 'Success.' });
    return { id, before };
  }
}
export type Session = ClaudeSession | CodexSession;

export interface Leased { w: World; hub: Hub; wa: string; wb: string; a: ClaudeSession; lease: PathLease }
export async function leasedWorld(glob: string, o: { files?: Record<string, string>; links?: Record<string, string>; prepare?: (wa: string, wb: string) => void } = {}): Promise<Leased> {
  const w = makeWorld(o);
  const wa = worktree(w, 'wt-a', 'a/api');
  const wb = worktree(w, 'wt-b', 'b/api');
  o.prepare?.(wa, wb);
  await trust(w, [wa, wb]);
  const a = ClaudeSession.open(w, wa);
  const lease = await leaseInRecord(w, a, glob);
  const hub = await startHub(w);
  await a.start('Keep the API routes at their version while the others work.');
  await hubReadsLease(hub, a, lease);
  return { w, hub, wa, wb, a, lease };
}
export async function recorded(hub: Hub, call: Called, kind = 'tool.after'): Promise<Ev[]> {
  return settle(hub, (events) => events.some((e) => e.kind === kind && e.data?.call === call.id), 30_000);
}
export async function hubHasRead(tagged: string, hub: Hub, session: ClaudeSession): Promise<Ev[]> {
  const c = await session.read('package.json');
  const events = await recorded(hub, c);
  if (!hookOf(events, 'tool.after', c.id)) throw Error(`INCONCLUSIVE: ${tagged} the hub must have read session ${session.id}'s calls up to its Read of package.json before asks are counted: the record holds no tool.after for ${c.id}, at ${loadNow()}`);
  return events;
}
export const BUMP = 'scripts/bump.sh';
export const rewriting = (target: string, exit = 0): string => `#!/bin/sh\nsed 's/v1/v2/' ${target} > bump.next\nmv bump.next ${target}\nexit ${exit}\n`;
