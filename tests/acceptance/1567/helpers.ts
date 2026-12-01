import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { transcriptReaders } from '../../../packages/adapters/src/index.ts';
import { openEvidenceStore, type Evidence } from '../../../packages/evidence/src/index.ts';
import { openRecord, type Connection, type RecordStore } from '../../../packages/record/src/index.ts';
import { openWiki, type Candidate } from '../../../packages/wiki/src/index.ts';
import { Agent, callTool, childEnv, cleanup as cleanup26, control, initialize, makeWorktree, own, sleep, type Ev, type Hub, type Line, type Session } from '../26/helpers.ts';

export { Agent, callTool, initialize, sleep, type Ev, type Hub, type Line, type Session };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const MINUTE = 60_000;
export const HOUR = 3_600_000;
export const ACCOUNT = '15670000-aaaa-4bbb-8ccc-dddddddddddd';
export const RESERVE_PCT = 10;
export const READ_BOUND_MS = 180_000;
export const tagOf = (text: string): string => `#1567.${createHash('sha256').update(text).digest('hex').slice(0, 8)}`;
export const sha256 = (text: string | Uint8Array): string => createHash('sha256').update(text).digest('hex');
const FACTS = join(REPO, 'adapters/claude-code.facts.json');
export const COVERED = ((JSON.parse(readFileSync(FACTS, 'utf8')) as { versions: string[] }).versions).at(-1)!;

for (const key of Object.keys(process.env)) {
  if (key.startsWith('CLAUDE') || key.startsWith('CODEX') || key.startsWith('DEEP_') || key.startsWith('ANTHROPIC_') || key === 'AI_AGENT') delete process.env[key];
}

const made: string[] = [];
export function tempDir(tag = 'w'): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh1567-${tag}-`));
  made.push(dir);
  return dir;
}
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
function pidsRunningFrom(dirs: readonly string[]): number[] {
  const out = execFileSync('/bin/ps', ['-A', '-ww', '-o', 'pid=,args='], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
  return out.split('\n').map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter((m): m is RegExpExecArray => m !== null)
    .filter((m) => Number(m[1]) !== process.pid && dirs.some((d) => m[2]!.includes(d))).map((m) => Number(m[1]));
}
export async function cleanup(): Promise<void> {
  await cleanup26();
  const pids = pidsRunningFrom(made);
  for (const pid of pids) try { process.kill(pid, 'SIGTERM'); } catch { continue; }
  const deadline = Date.now() + 3000;
  while (pids.some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of pids) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export interface Finding { text: string; cites: { at: string; quote: string }[] }
export interface FakeSetting { planted?: Finding[]; write?: { path: string; text: string } }
export function installFake(bin: string, o: FakeSetting = {}): void {
  mkdirSync(bin, { recursive: true });
  const b64 = (v: unknown): string => Buffer.from(JSON.stringify(v), 'utf8').toString('base64');
  const text = readFileSync(fileURLToPath(new URL('./fixtures/fake-reader.pl', import.meta.url)), 'utf8')
    .replace('__VERSION__', COVERED).replace('__PLANTED__', b64(o.planted ?? [])).replace('__WRITE__', b64(o.write ?? {}));
  const path = join(bin, 'claude');
  writeFileSync(`${path}.new`, text, { mode: 0o755 });
  renameSync(`${path}.new`, path);
}

export interface World { tmp: string; home: string; root: string; wiki: string; bin: string; api: string; web: string }
export function makeWorld(o: { loginPath?: string; credentials?: string } = {}): World {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  const bin = join(tmp, 'bin');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT, emailAddress: 'dh1567@example.invalid' }, mcpServers: {}, projects: {} })}\n`);
  writeFileSync(join(home, '.claude', 'settings.json'), '{}\n');
  if (o.credentials) writeFileSync(join(home, '.claude', '.credentials.json'), `${JSON.stringify({ claudeAiOauth: { accessToken: o.credentials, expiresAt: Date.UTC(2099, 0, 1) } })}\n`, { mode: 0o600 });
  installFake(bin);
  const loginPath = `${o.loginPath ?? bin}:/usr/bin:/bin:/usr/sbin:/sbin`;
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ runner: { login_path: loginPath }, plan: { reserve_pct: RESERVE_PCT }, reading: { agent: 'claude-code' } }, null, 2)}\n`);
  const api = makeWorktree(join(tmp, 'work', 'api')).path;
  const web = makeWorktree(join(tmp, 'work', 'web')).path;
  return { tmp, home, root, wiki: join(root, 'wiki'), bin, api, web };
}
export const projectOf = (dir: string): string => `${basename(dir).replace(/[^0-9A-Za-z]/g, '')}${sha256(realpathSync(dir)).slice(0, 8)}`;
export const pageOf = (dir: string): string => `repos/${projectOf(dir).toLowerCase()}`;

export async function startHub(w: World, plant?: string, cli = CLI): Promise<Hub> {
  const confirm = join(w.tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_PLANT: plant, DEEP_HUB_TEST_CLOCK_STEPS: '1' });
  const child = spawn(NODE, [cli, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (out += d));
  const ready = await new Promise<boolean>((resolve) => {
    let first = '';
    const timer = setTimeout(() => resolve(false), 120_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      first += d;
      if (first.includes('\n')) { clearTimeout(timer); try { resolve(JSON.parse(first.split('\n')[0]!).ready === true); } catch { resolve(false); } }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!ready) throw Error(`BLOCKED: the hub didn't start${plant ? ` with DEEP_HUB_PLANT=${plant}` : ''}: ${out.slice(0, 2000)}`);
  return { pid: child.pid!, home: w.home, socket: join(w.root, 'hub.sock'), child, output: () => out };
}
export async function stopHub(hub: Hub): Promise<void> {
  try { process.kill(hub.pid, 'SIGTERM'); } catch { return; }
  const deadline = Date.now() + 15_000;
  while (alive(hub.pid) && Date.now() < deadline) await sleep(20);
  if (alive(hub.pid)) try { process.kill(hub.pid, 'SIGKILL'); } catch { return; }
}

export async function call(hub: Hub, method: string, params: Line = {}, timeoutMs = 300_000): Promise<Line> {
  const conn = await control(hub);
  try {
    const reply = await conn.call(method, params, timeoutMs);
    if ('error' in reply) throw Error(`${method} refused: ${JSON.stringify(reply.error)}`);
    return reply.result as Line;
  } finally {
    conn.close();
  }
}
export async function eventsOf(hub: Hub): Promise<Ev[]> {
  const all: Ev[] = [];
  for (let after = 0; ;) {
    const page = (await call(hub, 'events.read', { after, limit: 1000 })).events as Ev[];
    if (!page.length) return all;
    all.push(...page);
    after = page[page.length - 1]!.log_pos;
  }
}
export const hubNow = async (hub: Hub): Promise<number> => Number((await call(hub, 'test.clock', { advance_ms: 0 })).now);
export const stepClock = async (hub: Hub, ms: number): Promise<number> => Number((await call(hub, 'test.clock', { advance_ms: ms })).now);
export async function reportWindow(hub: Hub, usedPct: number): Promise<void> {
  const now = await hubNow(hub);
  await call(hub, 'windows.report', {
    agent: 'claude-code', account: ACCOUNT,
    rate_limits: { five_hour: { used_percentage: usedPct, resets_at: Math.floor((now + 3 * HOUR) / 1000) }, seven_day: { used_percentage: 20, resets_at: Math.floor((now + 4 * 24 * HOUR) / 1000) } },
  });
}
export interface Job { job: string; kind: string; state: string; blocked?: Line; refused?: string }
export const jobsOf = async (hub: Hub): Promise<Job[]> => (await call(hub, 'job.list')).jobs as Job[];
export const outputOf = async (hub: Hub, job: string): Promise<string> => String((await call(hub, 'job.output', { job })).stdout ?? '');
export const ENDED = ['finished', 'stopped', 'refused', 'lost'];
export async function waitFor<T>(probe: () => Promise<T | undefined>, ms: number, pause = 500): Promise<T | undefined> {
  const deadline = Date.now() + ms;
  for (;;) {
    const got = await probe();
    if (got !== undefined || Date.now() > deadline) return got;
    await sleep(pause);
  }
}
export async function jobsSettled(hub: Hub, ms = READ_BOUND_MS): Promise<boolean> {
  return (await waitFor(async () => ((await jobsOf(hub)).every((j) => ENDED.includes(j.state)) ? true : undefined), ms)) === true;
}
export function fakeReports(stdout: string): Line[] {
  return stdout.split('\n').flatMap((raw) => {
    try { const l = JSON.parse(raw) as Line; return l.type === 'system' && l.subtype === 'fake' ? [l.report as Line] : []; } catch { return []; }
  });
}
export async function readJobsAfter(hub: Hub, before: ReadonlySet<string>): Promise<{ job: Job; stdout: string; prompt: string; reports: Line[] }[]> {
  const out = [];
  for (const job of (await jobsOf(hub)).filter((j) => j.kind === 'read' && !before.has(j.job))) {
    const stdout = await outputOf(hub, job.job);
    const reports = fakeReports(stdout);
    const start = reports.find((r) => r.cmd === 'start');
    out.push({ job, stdout, prompt: start ? `${String(start.system ?? '')}\n${String(start.stdin ?? '')}` : '', reports });
  }
  return out;
}
export const handlesIn = (text: string): Set<string> => new Set(text.match(/\bsession:[0-9A-Za-z]+(?:#[A-Za-z0-9._-]+)?/g) ?? []);

export type Msg = { id: string; from: 'you'; text: string } | { id: string; from: 'agent'; text: string } | { id: string; from: 'tool'; tool: 'Bash' | 'WebFetch'; input: string; text: string };
export const letters = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');
export function transcriptOf(s: Session, messages: readonly Msg[], version = COVERED): string {
  const t0 = Date.now() - 10 * MINUTE;
  let parent: string | null = null;
  const lines: Line[] = [];
  const line = (uuid: string, type: 'user' | 'assistant', message: Line): void => {
    lines.push({ parentUuid: parent, isSidechain: false, userType: 'external', cwd: s.cwd, sessionId: s.id, version, gitBranch: 'main', timestamp: new Date(t0 + lines.length * 1000).toISOString(), type, uuid, message });
    parent = uuid;
  };
  for (const m of messages) {
    if (m.from === 'you') line(m.id, 'user', { role: 'user', content: m.text });
    else if (m.from === 'agent') line(m.id, 'assistant', { role: 'assistant', model: 'claude-opus-5-5', id: `msg_${m.id}`, type: 'message', content: [{ type: 'text', text: m.text }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } });
    else {
      const use = `toolu_${m.id}`;
      const input = m.tool === 'Bash' ? { command: m.input } : { url: m.input, prompt: 'read it' };
      line(`${m.id}call`, 'assistant', { role: 'assistant', model: 'claude-opus-5-5', id: `msg_${m.id}call`, type: 'message', content: [{ type: 'tool_use', id: use, name: m.tool, input }], stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 10 } });
      line(m.id, 'user', { role: 'user', content: [{ type: 'tool_result', tool_use_id: use, content: m.text }] });
    }
  }
  return lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
}
export interface Ended { id: string; handle: string; at(message: string): string }
export const endedOf = (s: Session): Ended => ({ id: s.id, handle: `session:${letters(s.id)}`, at: (m) => `session:${letters(s.id)}#${m}` });
export async function openSession(agent: Agent, hub: Hub, cwd: string, messages: readonly Msg[]): Promise<{ s: Session; e: Ended }> {
  const s = agent.session(cwd);
  writeFileSync(s.transcript, transcriptOf(s, messages));
  await agent.hook(hub, s, 'SessionStart');
  return { s, e: endedOf(s) };
}
export async function endSession(agent: Agent, hub: Hub, s: Session, messages?: readonly Msg[]): Promise<void> {
  if (messages) writeFileSync(s.transcript, transcriptOf(s, messages));
  await agent.hook(hub, s, 'SessionEnd');
}
export async function sessionThatEnds(agent: Agent, hub: Hub, cwd: string, messages: readonly Msg[]): Promise<Ended> {
  const { s, e } = await openSession(agent, hub, cwd, messages);
  await endSession(agent, hub, s);
  return e;
}
export async function archived(hub: Hub, sessions: readonly Ended[], ms = 60_000): Promise<string[]> {
  const missing = async (): Promise<string[]> => {
    const done = new Set((await eventsOf(hub)).filter((e) => e.kind === 'transcript.archived').map((e) => letters(String(e.data?.session ?? '')).replace(/^session/, '')));
    return sessions.filter((s) => !done.has(letters(s.id))).map((s) => s.handle);
  };
  return (await waitFor(async () => { const m = await missing(); return m.length ? undefined : m; }, ms)) ?? missing();
}

export interface Claim { page: string; text: string; json: Line; line: string }
const CLAIM = /^- (.*) <!-- deep:claim (\{.*\}) -->\s*$/;
function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
}
export const pagesOf = (wiki: string): Map<string, string> => new Map(walk(wiki).filter((f) => f.endsWith('.md')).map((f) => [relative(wiki, f).slice(0, -3), readFileSync(f, 'utf8')]));
export function claimsOf(wiki: string): Claim[] {
  const out: Claim[] = [];
  for (const [page, text] of pagesOf(wiki)) {
    if (page === 'index' || page === 'log' || page.startsWith('questions/')) continue;
    for (const line of text.split('\n')) {
      const m = CLAIM.exec(line);
      if (m) try { out.push({ page, text: m[1]!, json: JSON.parse(m[2]!) as Line, line }); } catch { continue; }
    }
  }
  return out;
}
export const sourcesOf = (c: Claim): { at?: string; quote?: string }[] => (Array.isArray(c.json.sources) ? c.json.sources : []) as { at?: string; quote?: string }[];
export const holding = (wiki: string, needle: string): Claim[] => claimsOf(wiki).filter((c) => c.text.includes(needle) || sourcesOf(c).some((s) => String(s.quote ?? '').includes(needle)));
export const inForce = (c: Claim): boolean => !/superseded/.test(String(c.json.state ?? ''));

export const SETUP_FACT = 'always run `make lint` before a push';
export interface Stage { w: World; hub: Hub; agent: Agent; setupJobs: Set<string>; setupSessions: Ended[]; plant?: string }
export async function afterSetup(o: { plant?: string; loginPath?: string; credentials?: string; seed?: (w: World) => Promise<void>; empty?: boolean } = {}): Promise<Stage> {
  const w = makeWorld(o);
  if (o.seed) await o.seed(w);
  const hub = await startHub(w, o.plant);
  await reportWindow(hub, 5);
  const agent = Agent.start(w.home, w.api);
  const setupSessions: Ended[] = [];
  if (!o.empty) {
    setupSessions.push(await sessionThatEnds(agent, hub, w.api, [{ id: 'm1', from: 'you', text: `remember: ${SETUP_FACT}.` }, { id: 'm2', from: 'agent', text: 'Noted.' }]));
    const left = await archived(hub, setupSessions);
    if (left.length) throw Error(`BLOCKED: the hub archived no transcript at SessionEnd for ${left.join(', ')}`);
  }
  await call(hub, 'wiki.build', {}, 600_000);
  if (!(await jobsSettled(hub))) throw Error(`BLOCKED: setup's reading jobs didn't end within ${READ_BOUND_MS / 1000} s: ${JSON.stringify(await jobsOf(hub))}`);
  const jobs = await jobsOf(hub);
  if (!o.empty) {
    if (!jobs.some((j) => j.kind === 'read' && j.state === 'finished')) throw Error(`BLOCKED: setup's reading job never got past the runner's gates in this world: ${JSON.stringify(jobs)}`);
    const page = pageOf(w.api);
    if (!holding(w.wiki, '`make lint`').some((c) => c.page === page)) throw Error(`BLOCKED: setup wrote no claim for "${SETUP_FACT}" on ${page}: ${[...pagesOf(w.wiki).keys()].join(', ')}`);
  }
  await stepClock(hub, 6 * HOUR + MINUTE);
  await reportWindow(hub, 5);
  return { w, hub, agent, setupJobs: new Set(jobs.map((j) => j.job)), setupSessions, ...(o.plant ? { plant: o.plant } : {}) };
}
export function filler(n: number): Msg[] {
  return [{ id: 'm1', from: 'you', text: `Tidy the copy on screen ${n}.` }, { id: 'm2', from: 'agent', text: `Screen ${n} reads better now.` }];
}
export async function readAfterTen(st: Stage, before: ReadonlySet<string>, ms = READ_BOUND_MS): Promise<boolean> {
  const started = await waitFor(async () => ((await jobsOf(st.hub)).some((j) => j.kind === 'read' && !before.has(j.job)) ? true : undefined), ms);
  if (!started) return false;
  return jobsSettled(st.hub, ms);
}
export const word = (): string => `k${randomBytes(4).toString('hex')}`;
export function expectNoProblems(problems: readonly string[]): void {
  expect(problems, problems.join('\n')).toEqual([]);
}
export function expectCaught(problems: readonly string[], plant: string, naming: string): void {
  expect(problems.length, `the wrong program ${plant} is caught`).toBeGreaterThan(0);
  expect(problems.join('\n'), `the wrong program ${plant} is caught, naming ${naming}`).toContain(naming);
}

export const YOU: Connection = { writer: 'app', actor: 'you', scope: 'you' };
export const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };
export async function withRecord<T>(w: World, fn: (record: RecordStore, keep: (bytes: string) => Promise<string>) => Promise<T>): Promise<T> {
  const store = await openEvidenceStore({ root: join(w.root, 'evidence'), now: Date.now });
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: Date.now, evidence: store, readers: transcriptReaders });
  const keep = async (text: string): Promise<string> => {
    const put = await store.connect({ role: 'deepbuild', via: 'capture' }).put({ bytes: new Uint8Array(Buffer.from(text, 'utf8')), kind: 'transcript', source: 'claude-code', redaction: 'complete', license: { name: 'own', allows: [] } });
    if (put.status !== 'stored') throw Error(`BLOCKED: the evidence store didn't keep a transcript: ${JSON.stringify(put)}`);
    return (put as { evidence: Evidence }).evidence.sha256;
  };
  try { return await fn(record, keep); } finally { await record.close(); }
}
let minted = 0;
export function ulidAt(ms: number): string {
  const c = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let time = '';
  for (let t = ms, i = 0; i < 10; i++, t = Math.floor(t / 32)) time = c[t % 32] + time;
  let tail = '';
  for (let n = ++minted * 7919 + Math.floor(Math.random() * 2 ** 30), i = 0; i < 16; i++, n = Math.floor(n / 32)) tail = c[n % 32] + tail;
  return time + tail;
}
export async function seedDecision(record: RecordStore, answer: string, scope: string): Promise<string> {
  const at = Date.now();
  const id = ulidAt(at);
  await record.append(CORE, { v: 1, id, kind: 'decision.created', ts: at, data: { key: sha256(`decision ${id}`), scope, answer, ask: `ask:${ulidAt(at)}` } });
  return `decision:${id}`;
}
export async function seedSession(record: RecordStore, keep: (text: string) => Promise<string>, project: string, worktree: string, messages: readonly Msg[]): Promise<Ended> {
  const at = Date.now();
  const id = ulidAt(at);
  await record.append({ writer: 'hook', actor: 'you', scope: 'you', session: id, project, agent: 'claude-code' }, { v: 1, id: ulidAt(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree, branch: 'main', thread: id } });
  const sha = await keep(transcriptOf({ id, cwd: worktree, transcript: '' }, messages));
  await record.append(YOU, { v: 1, id: ulidAt(Date.now()), kind: 'transcript.archived', ts: Date.now(), data: { session: `session:${id}`, evidence: sha } });
  return { id, handle: `session:${id}`, at: (m) => `session:${id}#${m}` };
}
export async function learnClaims(w: World, record: RecordStore, candidates: Candidate[]): Promise<{ written: string[]; dropped: { claim: string; reason: string }[] }> {
  return (await openWiki({ record, folder: w.wiki, now: Date.now })).learn(candidates);
}
