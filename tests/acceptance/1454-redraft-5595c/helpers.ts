import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { axFlat, blocked, probeBin, realWindowAccess, REFERENCE, type AxNode } from '../1806/helpers.ts';
import { childEnv, CLI, makeHome, NODE, own, REPO, sleep, Stand, startHub, t26, t393, type JsonObject } from '../806/helpers.ts';

export { blocked };
export { cleanup, deepShow } from '../806/helpers.ts';

export const CRITERION = '#1454.913e347e';
const SECOND = 1000;
const MINUTE = 60_000;
const SUITE = new URL('.', import.meta.url).pathname;
const TARGET = join(REPO, 'target');
const BIN = join(TARGET, 'da1454c');
const CANVAS_CORE = join(TARGET, 'debug', 'deep-show');
const APP = join(BIN, 'deep-app');
const SOURCES = ['Cargo.toml', 'Cargo.lock', '.cargo', 'rust-toolchain.toml', 'crates', 'vendor', 'contracts', 'brand', 'adapters', 'packages/contracts/schemas'];

export const PHRASE = 'Marigold lantern harbor';
export const FIGURE: JsonObject = t393.board('Shown figure', [800, 600], [
  t393.rect('ground', 'Ground', [0, 0, 800, 600], 'a0', 'ground'),
  { id: 'phrase', kind: 'text@1', name: 'Phrase', order: 'a1', params: { text: PHRASE, font: 'body', size: 48, box: { w: 720, h: 72 } }, at: { pos: [40, 260, 0] } },
]);

function newestChange(path: string): number {
  if (!existsSync(path)) return 0;
  const s = statSync(path);
  if (!s.isDirectory()) return s.mtimeMs;
  return readdirSync(path).filter((n) => !['target', 'node_modules', '.git'].includes(n)).reduce((m, n) => Math.max(m, newestChange(join(path, n))), s.mtimeMs);
}
let builds: Promise<void> | undefined;
function binariesBuilt(): Promise<void> {
  builds ??= (async () => {
    if (process.platform !== 'darwin') blocked(`the real app's window is drawn on macOS only; this is ${process.platform}`);
    if (!existsSync(CLI)) blocked('the CLI isn\'t built: run npm ci and npm run build --workspaces');
    const sources = Math.max(...SOURCES.map((p) => newestChange(join(REPO, p))));
    if ([CANVAS_CORE, APP].every((file) => existsSync(file) && statSync(file).mtimeMs > sources)) return;
    mkdirSync(BIN, { recursive: true });
    const script = [
      'cargo build --locked -q -p deep-show --bin deep-show',
      'cargo build --locked -q -p deep-app --bin deep-app --features test-confirm,test-secrets',
      `cp '${join(TARGET, 'debug', 'deep-app')}' '${APP}'`,
    ].join(' && ');
    const env: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    delete env.CARGO_TARGET_DIR;
    const r = await t26.run(NODE, ['scripts/throttle.mjs', 'build', '--wait', '240', '--', '/bin/sh', '-c', script], { env, cwd: REPO, timeoutMs: 480 * MINUTE });
    if (r.code !== 0) blocked(`the build of deep-show and deep-app with test-confirm and test-secrets failed (exit ${r.code}): ${(r.stderr || r.stdout).slice(-2000)}`);
  })();
  return builds;
}

let reader: Promise<string> | undefined;
function readerBin(): Promise<string> {
  reader ??= (async () => {
    mkdirSync(BIN, { recursive: true });
    const source = join(SUITE, 'read.swift');
    const out = join(BIN, `read-${createHash('sha256').update(readFileSync(source)).digest('hex').slice(0, 12)}`);
    if (!existsSync(out)) {
      const r = await t26.run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), source, '-o', out], { timeoutMs: 10 * MINUTE });
      if (r.code !== 0) blocked(`read.swift didn't compile: ${r.stderr.slice(-400)}`);
    }
    return out;
  })();
  return reader;
}
async function ask<T>(bin: Promise<string>, args: (string | number)[]): Promise<T> {
  const r = await t26.run(await bin, args.map(String), { timeoutMs: MINUTE });
  if (r.code !== 0) blocked(`${String(args[0])} from outside the app failed: ${r.stderr.slice(-300)}`);
  return JSON.parse(r.stdout) as T;
}
const probe = <T>(...args: (string | number)[]): Promise<T> => ask<T>(probeBin(), args);
const read = <T>(...args: (string | number)[]): Promise<T> => ask<T>(readerBin(), args);

export interface Fixture { tmp: string; home: string; hub: t26.Hub; stand: Stand; session: string }
export async function fixtureSession(): Promise<Fixture> {
  await binariesBuilt();
  const { tmp, home, root } = makeHome();
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const version = (JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
  writeFileSync(join(root, 'setup-finished.json'), JSON.stringify({ version }));
  const hub = await startHub(home);
  const work = t26.makeWorktree(join(tmp, 'work'));
  const session = randomUUID();
  const stand = Stand.start(home, work.path, 'claude-code', session);
  await stand.establish(hub);
  await t26.initialize(stand);
  return { tmp, home, hub, stand, session };
}

export const normalized = (lines: string[]): string => lines.join(' ').replace(/\s+/g, ' ').trim().toLowerCase();
const ADDRESS = /^(ask|session|project|page)\/[^\s]+$/;
interface Win { id: number; frame: number[] }

export class RealApp {
  private err = '';
  private constructor(readonly child: ChildProcess, readonly f: Fixture) {
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.err = (this.err + d).slice(-4000); });
  }
  get pid(): number { return this.child.pid!; }
  private get exited(): boolean { return this.child.exitCode !== null || this.child.signalCode !== null; }
  static async launch(f: Fixture): Promise<RealApp> {
    await realWindowAccess(true);
    const confirm = join(f.tmp, 'app-confirm');
    writeFileSync(confirm, 'confirmed\n');
    const env = childEnv(f.home, { DEEP_APP_TEST_CONFIRM: confirm, DEEP_APP_TEST_SECRETS: join(f.tmp, 'secrets.json'), TZ: 'UTC' });
    const child = spawn(APP, [], { cwd: REPO, env, stdio: ['ignore', 'ignore', 'pipe'] });
    own(child.pid);
    const app = new RealApp(child, f);
    await app.until(async () => (await app.window()) !== undefined, 3 * MINUTE, () => `deep-app showed no window in 180 s${app.exited ? `, and exited (${app.child.exitCode ?? app.child.signalCode})` : ''}: ${app.err.slice(-600)}`);
    await probe('place', app.pid, REFERENCE.width, REFERENCE.height);
    await probe('front', app.pid);
    return app;
  }
  private async until(ok: () => Promise<boolean>, ms: number, why: () => string): Promise<void> {
    const by = Date.now() + ms;
    while (!(await ok())) {
      if (Date.now() > by) blocked(why());
      await sleep(500);
    }
  }
  private async window(): Promise<Win | undefined> {
    const wins = await probe<Win[]>('windows', this.pid);
    return [...wins].sort((a, b) => b.frame[2]! * b.frame[3]! - a.frame[2]! * a.frame[3]!)[0];
  }
  private async pages(): Promise<string[]> {
    const trees = await probe<{ tree: AxNode }[]>('tree', this.pid);
    return trees.flatMap((w) => axFlat(w.tree)).map((n) => n.identifier ?? '').filter((id) => ADDRESS.test(id));
  }
  async openPage(address: string): Promise<void> {
    let said = 'nothing';
    let pages: string[] = [];
    await this.until(async () => {
      pages = await this.pages();
      if (pages.includes(address)) return true;
      const r = await t26.run(NODE, [CLI, 'open', address], { env: childEnv(this.f.home) });
      said = `exit ${r.code}: ${(r.stdout + r.stderr).trim().slice(0, 300)}`;
      return false;
    }, 2 * MINUTE, () => `the real app never showed ${address}: deep open said ${said}; its window shows ${JSON.stringify(pages)}; its log: ${this.err.slice(-400)}`);
  }
  async textShown(): Promise<string[]> {
    const win = (await this.window()) ?? blocked('deep-app has no window to picture');
    const file = join(this.f.tmp, `window-${Date.now()}.png`);
    const shot = await t26.run('/usr/sbin/screencapture', ['-x', '-o', `-l${win.id}`, file]);
    if (shot.code !== 0 || !existsSync(file)) blocked(`screencapture of the app's window ${win.id} failed: ${shot.stderr.slice(-300)}`);
    return read<string[]>('text', file);
  }
  async textShownWithin(phrase: string, ms: number): Promise<string[]> {
    const by = Date.now() + ms;
    for (;;) {
      const lines = await this.textShown();
      if (normalized(lines).includes(phrase.toLowerCase()) || Date.now() > by) return lines;
      await sleep(SECOND);
    }
  }
  async whyUnreadable(): Promise<string | null> {
    const access = await probe<{ locked: boolean }>('access');
    if (access.locked) return 'the screen is locked';
    const win = await this.window();
    if (!win) return 'deep-app has no window on screen';
    const seen = await read<{ shown: boolean; asleep: boolean; above: string[] }>('above', win.id);
    if (!seen.shown) return `the app's window ${win.id} is not on screen`;
    if (seen.asleep) return 'the display is asleep';
    if (seen.above.length) return `windows of ${[...new Set(seen.above)].join(', ')} are in front of the app's window`;
    return null;
  }
}
