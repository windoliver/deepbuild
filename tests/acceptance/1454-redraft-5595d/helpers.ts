import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { agentWorld, callTool, childEnv, CLI, deep, MINUTE, own, REPO, rootOf, run, sleep, tempDir, type Line, type World } from '../26/helpers.ts';

export { cleanup } from '../26/helpers.ts';
export type { World };

export const CRITERION = '#1454.913e347e';
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

export const PHRASE = 'Quiet harbor lantern';
export const FIGURE: Line = {
  format: 1,
  profile: 'board',
  title: 'Night board',
  description: 'A board a live session draws through deep_show.',
  size: [800, 600],
  items: {
    back: { id: 'back', kind: 'rect@1', name: 'Backdrop', order: 'a0', params: { box: [0, 0, 800, 600], paint: { fill: { role: 'ground' } } } },
    words: { id: 'words', kind: 'text@1', name: 'Words', order: 'a1', params: { text: PHRASE, font: 'body', size: 56, box: { w: 760, h: 80 } }, at: { pos: [24, 40, 0] } },
  },
};

const SUITE = new URL('.', import.meta.url).pathname;
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const BIN = join(TARGET, 'acceptance-1454-redraft-5595d');
const APP = join(BIN, 'deep-app');
const q = (s: string): string => `'${s.replaceAll("'", "'\\''")}'`;
export const BUILD = [
  'cargo build --locked -q -p deep-show --bin deep-show',
  'cargo build --locked -q -p deep-app --bin deep-app --features test-confirm,test-secrets',
  `mkdir -p ${q(BIN)}`,
  `cp ${q(join(TARGET, 'debug', 'deep-app'))} ${q(APP)}`,
].join(' && ');
const SOURCES = ['Cargo.toml', 'Cargo.lock', '.cargo', 'rust-toolchain.toml', 'crates', 'vendor', 'contracts', 'brand', 'adapters', 'packages/contracts/schemas'];
function newest(path: string): number {
  if (!existsSync(path)) return 0;
  const s = statSync(path);
  if (!s.isDirectory()) return s.mtimeMs;
  return readdirSync(path).filter((n) => !['target', 'node_modules', '.git'].includes(n)).reduce((m, n) => Math.max(m, newest(join(path, n))), s.mtimeMs);
}
const sha = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

let built: Promise<string> | undefined;
export function appBinary(): Promise<string> {
  built ??= (async () => {
    if (process.platform !== 'darwin') blocked(`the real app's window is checked on macOS only; this is ${process.platform}`);
    const sources = Math.max(...SOURCES.map((p) => newest(join(REPO, p))));
    if (!existsSync(APP) || statSync(APP).mtimeMs <= sources) {
      const env = { ...process.env, DEEP_LEASE_WAIT: '240', CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
      const r = await run('/bin/sh', [join(REPO, 'scripts', 'lease'), '/bin/sh', '-c', BUILD], { env, timeoutMs: 300 * MINUTE });
      if (r.code !== 0) blocked(`the build of deep-show, and of deep-app with test-confirm and test-secrets, failed (exit ${r.code}): ${(r.stderr || r.stdout).slice(-1500)}`);
    }
    if (!readFileSync(APP).includes('DEEP_APP_TEST_SECRETS')) blocked(`${APP} holds no test-secrets stand-in, so it would reach the login Keychain`);
    return APP;
  })();
  return built;
}

let compiled: Promise<string> | undefined;
function probeBinary(): Promise<string> {
  compiled ??= (async () => {
    const source = join(SUITE, 'window.swift');
    const out = join(BIN, `window-${sha(readFileSync(source)).slice(0, 12)}`);
    if (!existsSync(out)) {
      mkdirSync(BIN, { recursive: true });
      const r = await run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), source, '-o', out], { timeoutMs: 10 * MINUTE });
      if (r.code !== 0) blocked(`window.swift didn't compile: ${r.stderr.slice(-600)}`);
    }
    return out;
  })();
  return compiled;
}
async function probe<T>(...args: (string | number)[]): Promise<T> {
  const r = await run(await probeBinary(), args.map(String), { timeoutMs: 60_000 });
  if (r.code !== 0) blocked(`window ${String(args[0])} failed: ${r.stderr.slice(-400)}`);
  return JSON.parse(r.stdout) as T;
}

async function locked(): Promise<boolean> {
  const access = await probe<{ screen: boolean; locked: boolean; console: boolean }>('access');
  if (!access.screen) blocked('this process has no Screen Recording permission, so nothing can read the real window; grant it to the app the tests run under');
  return access.locked || !access.console;
}
export async function screenFree(): Promise<void> {
  if (await locked()) blocked('the screen is locked, so the real window draws nothing a person could read');
}

export async function liveSession(): Promise<World> {
  if (!existsSync(CLI)) blocked('the CLI isn\'t built: run npm ci and npm run build --workspaces');
  const w = await agentWorld();
  const version = (JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
  writeFileSync(join(rootOf(w.home), 'setup-finished.json'), JSON.stringify({ version }));
  return w;
}

export async function drawThroughDeepShow(w: World, document: Line): Promise<Line> {
  const o = await callTool(w.agent, 'deep_show', { doc: null, document: JSON.stringify(document), include: ['issues'] });
  const reply = (o.value ?? o.reply) as Line;
  if (o.protocolError || o.isError || reply?.outcome !== 'presented') blocked(`deep_show of session ${w.session.id} answered ${JSON.stringify(reply).slice(0, 800)}, not presented`);
  return reply;
}

interface Win { id: number; frame: number[]; onscreen: boolean; above: { owner: string; layer: number }[] }
const STEADY_MS = 5000;
const normal = (t: string): string => t.toLowerCase().replace(/\s+/g, ' ').trim();
export const reads = (texts: readonly string[], phrase: string): boolean => normal(texts.join(' ')).includes(normal(phrase));
export const quote = (texts: readonly string[]): string => texts.slice(0, 30).map((t) => `"${t.slice(0, 80)}"`).join(', ') || 'no text';

export class RealApp {
  private err = '';
  private constructor(readonly child: ChildProcess, readonly home: string) {
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.err = (this.err + d).slice(-4000); });
  }
  get pid(): number { return this.child.pid!; }
  private get exited(): boolean { return this.child.exitCode !== null || this.child.signalCode !== null; }
  static async launch(home: string): Promise<RealApp> {
    const bin = await appBinary();
    await probeBinary();
    const confirm = join(tempDir(), 'confirm');
    writeFileSync(confirm, 'confirmed\n');
    const env = childEnv(home, { DEEP_APP_TEST_CONFIRM: confirm, DEEP_APP_TEST_SECRETS: join(tempDir(), 'secrets.json'), TZ: 'UTC' });
    const child = spawn(bin, [], { cwd: REPO, env, stdio: ['ignore', 'ignore', 'pipe'] });
    own(child.pid);
    const app = new RealApp(child, home);
    const by = Date.now() + 3 * MINUTE;
    while (!(await app.window())) {
      if (app.exited) blocked(`deep-app exited (${String(child.exitCode ?? child.signalCode)}) before it showed a window: ${app.err.slice(-800)}`);
      if (Date.now() > by) blocked(`deep-app showed no window in 180 s: ${app.err.slice(-800)}`);
      await sleep(300);
    }
    await probe('front', app.pid);
    return app;
  }
  private window(): Promise<Win | null> { return probe<Win | null>('find', this.pid); }
  async open(address: string): Promise<void> {
    const by = Date.now() + MINUTE;
    for (;;) {
      const r = await deep(this.home, ['open', address]);
      if (r.code === 0) return;
      if (this.exited || Date.now() > by) blocked(`deep open ${address} exited ${r.code}: ${(r.stdout + r.stderr).slice(-400)}; the app's log: ${this.err.slice(-400)}`);
      await sleep(500);
    }
  }
  private async unfit(): Promise<string | null> {
    if (await locked()) return 'the screen is locked';
    if (this.exited) blocked(`deep-app exited (${String(this.child.exitCode ?? this.child.signalCode)}): ${this.err.slice(-800)}`);
    const win = await this.window();
    if (!win) return 'deep-app has no window';
    if (!win.onscreen) return `its window ${win.id} is not on screen`;
    if (win.above.length) return `its window is covered by ${[...new Set(win.above.map((a) => a.owner))].join(', ')}`;
    return null;
  }
  private async capture(): Promise<string[]> {
    const win = await this.window();
    if (!win) return [];
    const png = join(tempDir(), 'window.png');
    const shot = await run('/usr/sbin/screencapture', ['-x', '-o', `-l${win.id}`, png]);
    if (shot.code !== 0 || !existsSync(png)) blocked(`screencapture of window ${win.id} failed: ${shot.stderr.slice(-300)}`);
    return probe<string[]>('ocr', png);
  }
  async readFor(phrase: string, ms: number): Promise<{ found: boolean; texts: string[] }> {
    const by = Date.now() + ms;
    let steady: number | null = null;
    let texts: string[] = [];
    let why = 'no reading was made';
    for (;;) {
      const before = await this.unfit();
      const seen = before ? [] : await this.capture();
      const after = before ?? await this.unfit();
      if (after) {
        why = after;
        steady = null;
        await probe('front', this.pid);
      } else {
        steady ??= Date.now();
        texts = seen;
        if (reads(seen, phrase)) return { found: true, texts };
      }
      if (Date.now() > by) break;
      await sleep(700);
    }
    if (steady === null || Date.now() - steady < STEADY_MS) blocked(`no reading of the real app's window was made on it uncovered and unlocked for ${STEADY_MS / 1000} s within ${ms / 1000} s: ${why}`);
    return { found: false, texts };
  }
}
