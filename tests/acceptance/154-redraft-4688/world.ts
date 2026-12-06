import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

export const ID = '#154.d6804da4';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
export const PACKAGE = join(REPO, 'packages/jobs/score');
export const KIND = 'score.render';
export const TOOL = 'score-render@1.0.0';
const RATE = 48_000;
const BEAT = RATE / 2;
const SCORE_SECONDS = 60;

export type Line = { [key: string]: any };
export interface Outcome { isError: boolean; value: Line; text: string }
interface Hub { pid: number; socket: string; root: string }
export interface World { tmp: string; home: string; work: string; hub: Hub; mcp: Mcp; takes: string[] }
export interface Stem { name: string; sampled: boolean; params: Line }

const parse = (text: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};
export const show = (value: unknown, n = 800): string => JSON.stringify(value)?.slice(0, n) ?? 'undefined';
// deadline: each caller bounds what its pause waits for
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const made: string[] = [];
const owned = new Set<number>();
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh154r-'));
  made.push(dir);
  return dir;
}
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
function stopOwned(signal: NodeJS.Signals): void {
  for (const pid of owned) {
    try {
      process.kill(pid, signal);
    } catch {
      owned.delete(pid);
    }
  }
}
afterAll(async () => {
  stopOwned('SIGTERM');
  const until = Date.now() + 10_000;
  while ([...owned].some(alive) && Date.now() < until) await pause(100);
  stopOwned('SIGKILL');
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
// deadline: stopping the hub and deep mcp this file started, and removing their folders
}, 60_000);

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|TMUX)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

interface Ran { code: number | null; stdout: string; stderr: string }
const shownRun = (r: Ran): string => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;
function deep(args: readonly string[], home: string, cwd: string): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: a deep command that never ends is stopped and read as failed
    const timer = setTimeout(() => child.kill('SIGKILL'), 600_000);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

async function startHub(home: string, env: Record<string, string>): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    // deadline: a hub that never says it is ready fails the setup
    const timer = setTimeout(() => resolve(undefined), 180_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  expect(ready?.ready, `BLOCKED: setup: the hub starts (deep hub run): ${out.slice(0, 500)} ${err.slice(-1500)}`).toBe(true);
  return { pid: child.pid!, socket: typeof ready!.socket === 'string' ? ready!.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild') };
}

let peerStart: string | undefined;
function ownStart(): string {
  peerStart ??= execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  return peerStart;
}
export async function control(w: World, method: string, params: Line): Promise<Line> {
  const token = readFileSync(join(w.hub.root, 'control.token'), 'utf8').trim();
  const start = ownStart();
  return new Promise((resolve, reject) => {
    const sock = net.connect(w.hub.socket);
    let buffer = '';
    let step = 0;
    // deadline: a hub that never answers a control call fails the test that made it
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`the hub gave no answer to ${method} within 120 s`)); }, 120_000);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parse(buffer.slice(0, i)) ?? {};
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token, peer: { pid: process.pid, start } })}\n`); }
        else if (step === 1) { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
        else if (line.id === 1) { clearTimeout(timer); sock.destroy(); resolve(line); }
      }
    });
  });
}
export async function eventsAfter(w: World, after: number): Promise<Line[]> {
  const all: Line[] = [];
  for (let from = after; ;) {
    const reply = await control(w, 'events.read', { after: from, limit: 1000 });
    expect(reply.error, `events.read is answered on the cli role: ${show(reply.error)}`).toBeUndefined();
    const page = (reply.result?.events ?? []) as Line[];
    all.push(...page);
    if (page.length < 1000) return all;
    from = Number(page[page.length - 1]!.log_pos);
  }
}
export async function lastPos(w: World): Promise<number> {
  const all = await eventsAfter(w, 0);
  return all.length ? Math.max(...all.map((e) => Number(e.log_pos))) : 0;
}
export const toolStarts = (events: readonly Line[]): Line[] =>
  events.filter((e) => e.kind === 'process.starting' && typeof e.data?.cwd === 'string' && /\/tool\/?$/.test(e.data.cwd));
export const processStarts = (events: readonly Line[]): Line[] => events.filter((e) => e.kind === 'process.starting');

class Mcp {
  private lines: string[] = [];
  private wakers = new Set<() => void>();
  private n = 0;
  readonly child: ChildProcess;
  constructor(child: ChildProcess) {
    this.child = child;
    let buffer = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) { this.lines.push(buffer.slice(0, i)); buffer = buffer.slice(i + 1); }
      for (const wake of [...this.wakers]) wake();
    });
    child.stdin!.on('error', () => undefined);
  }
  request(method: string, params: Line): Promise<Line> {
    const id = ++this.n;
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return new Promise((resolve, reject) => {
      const check = (): void => {
        const at = this.lines.findIndex((l) => parse(l)?.id === id);
        if (at >= 0) {
          const [found] = this.lines.splice(at, 1);
          clearTimeout(timer);
          this.wakers.delete(check);
          resolve(parse(found!)!);
        } else if (this.child.exitCode !== null) {
          clearTimeout(timer);
          this.wakers.delete(check);
          reject(Error(`deep mcp exited ${this.child.exitCode}`));
        }
      };
      // deadline: a deep_job call deep mcp never answers fails the test that made it
      const timer = setTimeout(() => { this.wakers.delete(check); reject(Error(`deep mcp gave no reply to ${method} in 600 s`)); }, 600_000);
      this.wakers.add(check);
      check();
    });
  }
  notify(method: string): void {
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', method, params: {} })}\n`);
  }
}
async function startMcp(home: string, cwd: string): Promise<Mcp> {
  const child = spawn(NODE, [CLI, 'mcp'], { cwd, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-154-redraft', version: '0' } });
  expect(init.result, `BLOCKED: setup: deep mcp answers initialize: ${show(init)}`).toBeDefined();
  mcp.notify('notifications/initialized');
  return mcp;
}
export async function deepJob(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}
export const isDone = (o: Outcome): boolean => !o.isError && o.value.status === 'done';
export const cacheOf = (o: Outcome): unknown => o.value.receipt?.cache;
export const stemOf = (o: Outcome): unknown => o.value.outputs?.stem?.sha256;

function takeWav(index: number): Buffer {
  const n = RATE / 4;
  const f = 261.63;
  const b = Buffer.alloc(44 + 2 * n);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + 2 * n, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(2 * RATE, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const v = Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(2 * Math.PI * (index + 2) * f * t);
    b.writeInt16LE(Math.round(9000 * v), 44 + 2 * i);
  }
  return b;
}

export async function openWorld(): Promise<World> {
  for (const file of [CLI, join(PACKAGE, 'deepbuild.json'), join(PACKAGE, 'tool', 'render.mjs')]) {
    expect(existsSync(file), `BLOCKED: setup: ${file.slice(REPO.length)} is there (npm ci and npm run build --workspaces build the CLI; the score renderer is packages/jobs/score)`).toBe(true);
  }
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const work = join(tmp, 'work');
  mkdirSync(home);
  mkdirSync(work);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const takes = [0, 1, 2, 3].map((k) => {
    const path = join(tmp, `take-${k}.wav`);
    writeFileSync(path, takeWav(k));
    return path;
  });
  const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
  const mcp = await startMcp(home, work);
  const w: World = { tmp, home, work, hub, mcp, takes };
  const installed = await deep(['install', PACKAGE], home, work);
  expect(installed.code, `BLOCKED: setup: deep install packages/jobs/score installs deepbuild/score: ${shownRun(installed)}`).toBe(0);
  return w;
}

function stem(name: string, source: Line, everyBeats: number, durSamples: number, pitches: readonly number[], seed: string): Line {
  const events: Line[] = [];
  for (let k = 0; Math.round(k * everyBeats * BEAT) < SCORE_SECONDS * RATE; k++) {
    events.push({ id: `${name}-${k}`, inst: name, at: Math.round(k * everyBeats * BEAT), dur: durSamples, pitch: pitches[k % pitches.length]!, vel: 0.6 });
  }
  return { stem: name, seed, sample_rate: RATE, format: 'flac', loop: null, credits: [], instruments: { [name]: { source, bass: false } }, events };
}
export function score(seed: string): Stem[] {
  const keys = { sampled: { library: 'acceptance/keys@1.0.0', preset: 'keys', sustained: false, zones: [{ lo: 0, hi: 127, root: 60, takes: [0, 1, 2, 3] }] } };
  return [
    { name: 'piano', sampled: true, params: stem('piano', keys, 1, 12_000, [60, 64, 67, 62], seed) },
    { name: 'bells', sampled: true, params: stem('bells', keys, 2, 12_000, [67, 69, 71, 64], seed) },
    { name: 'harp', sampled: false, params: stem('harp', { pluck: { preset: 'harp', overrides: {} } }, 1, 9_600, [55, 59, 62, 67], seed) },
    { name: 'guitar', sampled: false, params: stem('guitar', { pluck: { preset: 'nylon', overrides: {} } }, 1, 14_400, [48, 52, 55, 50], seed) },
    { name: 'pad', sampled: false, params: stem('pad', { synth: { preset: 'pad' } }, 8, 96_000, [57, 60, 64, 62], seed) },
    { name: 'lead', sampled: false, params: stem('lead', { synth: { preset: 'saw' } }, 1, 12_000, [67, 69, 72, 74], seed) },
  ];
}
export const jobArgs = (w: World, s: Stem): Line => ({
  op: 'run', kind: KIND, tool: TOOL, params: JSON.stringify(s.params),
  inputs: s.sampled ? w.takes.map((path) => ({ name: 'samples', sha256: null, path })) : [],
});

export interface SixRendered { outcomes: Outcome[]; hubAnsweredWhileRendering: boolean; startsSeen: number }
export async function renderSix(w: World, stems: readonly Stem[], after: number): Promise<SixRendered> {
  let rendered = false;
  const all = Promise.all(stems.map((s) => deepJob(w, jobArgs(w, s)))).then((outcomes) => {
    rendered = true;
    return outcomes;
  });
  let hubAnsweredWhileRendering = false;
  let startsSeen = 0;
  const until = Date.now() + 600_000;
  while (!rendered && Date.now() < until) {
    const seen = toolStarts(await eventsAfter(w, after)).length;
    if (!rendered && seen >= stems.length) {
      hubAnsweredWhileRendering = true;
      startsSeen = seen;
      break;
    }
    // deadline: one look at the record every 100 ms until every stem's tool has started or the six have answered
    await pause(100);
  }
  return { outcomes: await all, hubAnsweredWhileRendering, startsSeen };
}
