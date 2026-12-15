import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { axFlat, probeBin, realWindowAccess, type AxNode } from '../1806/helpers.ts';
import { childEnv, deep, MINUTE, NODE, own, REPO, run, tempDir } from '../26/helpers.ts';

export const ID = '#1454.67866115';
export function blocked(why: string): never {
  throw Error(`BLOCKED: ${why}`);
}

const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const BIN = join(tmpdir(), `da1454b-bin-${userInfo().uid}-${createHash('sha256').update(REPO).digest('hex').slice(0, 8)}`);
const APP = join(BIN, 'deep-app');
const HOOK = join(TARGET, 'debug', 'deep-hook');
const SOURCES = ['Cargo.toml', 'Cargo.lock', '.cargo', 'rust-toolchain.toml', 'crates', 'vendor', 'contracts', 'brand', 'adapters', 'packages/contracts/schemas'];
const BUILD = [
  `mkdir -p '${BIN}'`,
  'cargo build --locked -q -p deep-hook --bin deep-hook',
  'cargo build --locked -q -p deep-app --bin deep-app --features test-confirm,test-secrets',
  `cp '${join(TARGET, 'debug', 'deep-app')}' '${APP}'`,
  'cargo build --locked -q -p deep-app --bin deep-app',
].join(' && ');

function newestMtime(path: string): number {
  if (!existsSync(path)) return 0;
  const s = statSync(path);
  if (!s.isDirectory()) return s.mtimeMs;
  return readdirSync(path).filter((n) => n !== 'target' && n !== 'node_modules' && n !== '.git').reduce((m, n) => Math.max(m, newestMtime(join(path, n))), s.mtimeMs);
}
let built: Promise<string> | undefined;
function appBinary(): Promise<string> {
  built ??= (async () => {
    if (process.platform !== 'darwin') blocked(`the app draws on macOS only; this is ${process.platform}`);
    const sources = Math.max(...SOURCES.map((p) => newestMtime(join(REPO, p))));
    if ([APP, HOOK].every((file) => existsSync(file) && statSync(file).mtimeMs > sources)) return APP;
    const r = await run(NODE, ['scripts/throttle.mjs', 'build', '--wait', '60', '--', '/bin/sh', '-c', BUILD], { env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' }, timeoutMs: 180 * MINUTE });
    if (r.code !== 0) blocked(`deep-hook and deep-app with test-confirm and test-secrets didn't build (exit ${r.code}): ${(r.stderr || r.stdout).slice(-1500)}`);
    return APP;
  })();
  return built;
}

async function probe<T>(...args: (string | number)[]): Promise<T> {
  const r = await run(await probeBin(), args.map(String), { timeoutMs: 60_000 });
  if (r.code !== 0) blocked(`probe ${String(args[0])} failed: ${r.stderr.slice(-300)}`);
  return JSON.parse(r.stdout) as T;
}

export interface Card { value: string | null; texts: string[] }
export class RealApp {
  private log = '';
  private constructor(private readonly child: ChildProcess, private readonly home: string) {
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.log = (this.log + d).slice(-4000); });
  }
  private get pid(): number { return this.child.pid!; }
  private stillRunning(what: string): void {
    if (this.child.exitCode !== null || this.child.signalCode !== null) blocked(`deep-app exited (${this.child.exitCode ?? this.child.signalCode}) before ${what}: ${this.log.slice(-800)}`);
  }

  static async launch(home: string): Promise<RealApp> {
    await realWindowAccess();
    const bin = await appBinary();
    const dir = tempDir();
    writeFileSync(join(dir, 'confirm'), 'confirmed\n');
    const env = childEnv(home, { DEEP_APP_TEST_CONFIRM: join(dir, 'confirm'), DEEP_APP_TEST_SECRETS: join(dir, 'secrets.json') });
    const child = spawn(bin, [], { cwd: REPO, env, stdio: ['ignore', 'ignore', 'pipe'] });
    own(child.pid);
    return new RealApp(child, home);
  }

  async cardOn(address: string): Promise<Card | null> {
    const nodes = (await probe<{ tree: AxNode }[]>('tree', this.pid)).flatMap((w) => axFlat(w.tree));
    if (!nodes.some((n) => n.identifier === address)) return null;
    const card = nodes.find((n) => n.identifier === 'question-card');
    if (!card) return null;
    const texts = [...new Set(axFlat(card).flatMap((n) => [n.title ?? '', n.description ?? '', n.value ?? '']).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean))];
    return { value: card.value, texts };
  }

  async openArmed(address: string): Promise<void> {
    const opening = Date.now() + 3 * MINUTE;
    for (;;) {
      this.stillRunning(`it took deep open ${address}`);
      const opened = await deep(this.home, ['open', address]);
      if (opened.code === 0) break;
      if (Date.now() > opening) blocked(`deep open ${address} found no running app in 180 s: ${opened.stderr.slice(-300)} ${this.log.slice(-800)}`);
    }
    const drawing = Date.now() + MINUTE;
    let card: Card | null = null;
    while (!(card = await this.cardOn(address))) {
      this.stillRunning(`it drew the card on ${address}`);
      if (Date.now() > drawing) blocked(`deep open ${address} drew no page ${address} holding a question-card in 60 s`);
    }
    await probe('front', this.pid);
    const arming = Date.now() + MINUTE;
    while ((card = await this.cardOn(address))?.value !== 'armed') {
      this.stillRunning(`its card on ${address} armed`);
      if (Date.now() > arming) blocked(`the card on ${address} never read armed in 60 s in a window brought forward, so no press could count: it reads ${JSON.stringify(card)}; the window may be covered by another app's or the screen locked`);
    }
  }

  async pressTaken(address: string, control: string): Promise<void> {
    const pressed = await probe<{ found: boolean; pressed?: boolean; code?: number }>('press', this.pid, control);
    if (!pressed.found) blocked(`the card on ${address} has no ${control} to press`);
    if (pressed.pressed !== true) blocked(`the press a screen reader sends on ${control} didn't reach deep-app (AX error ${String(pressed.code)})`);
    const by = Date.now() + 20_000;
    let card: Card | null = null;
    while (!['answered', 'closed'].includes((card = await this.cardOn(address))?.value ?? '')) {
      this.stillRunning(`its card took the press on ${control}`);
      if (Date.now() > by) blocked(`the card on ${address} didn't take the press on ${control} in 20 s: it reads ${JSON.stringify(card)}; another window may have covered it`);
    }
  }
}
