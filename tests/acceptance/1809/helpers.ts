import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { askSources, type AskKind } from '../../../packages/asks/src/index.ts';
import * as t26 from '../26/helpers.ts';

export { t26 };
export const REPO = t26.REPO;
export const SUITE = fileURLToPath(new URL('./', import.meta.url));
export const MIN = 60_000;
export const sleep = t26.sleep;

export const ID = {
  count: '#1809.668c6262',
  doors: '#1809.ff4d8019',
  closed: '#1809.c55330ce',
  shown: '#1809.dda23169',
} as const;

export const PLANT = {
  countGivesWayToNotice: 'count-gives-way-to-notice',
  staysWindowless: 'stays-windowless',
  closedWindowStops: 'closed-window-stops',
} as const;
export type Plant = (typeof PLANT)[keyof typeof PLANT];

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const useCleanup = (): void => { afterAll(() => t26.cleanup(), 60_000); };
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export const run = (cmd: string, args: string[], env?: NodeJS.ProcessEnv, timeout = 0): Promise<{ code: number; stdout: string; stderr: string }> => new Promise((resolve) => {
  execFile(cmd, args, { cwd: REPO, env: env ?? process.env, maxBuffer: 64 * 1024 * 1024, timeout }, (error, stdout, stderr) => {
    const code = error ? (typeof error.code === 'number' ? error.code : -1) : 0;
    resolve({ code, stdout: String(stdout), stderr: String(stderr) + (error && typeof error.code !== 'number' ? ` ${error.message}` : '') });
  });
});

const BIN = join(tmpdir(), `dd1809-bin-${userInfo().uid}-${sha256(REPO).slice(0, 8)}`);
const CARGO_ENV = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
const targetOf = (name: string): string => join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', name);
async function cargo(args: string[]): Promise<void> {
  const r = await run('cargo', ['build', '--locked', '-q', ...args], CARGO_ENV);
  if (r.code !== 0) blocked(`cargo build ${args.join(' ')} failed: ${r.stderr.split('\n').filter((l) => /error/.test(l)).slice(0, 6).join('\n') || r.stderr.slice(-600)}`);
}
const built = new Map<string, Promise<string>>();
export function appBinary(build: 'plain' | 'env-plants' = 'plain'): Promise<string> {
  let made = built.get(build);
  if (!made) {
    made = (async () => {
      mkdirSync(BIN, { recursive: true });
      if (build === 'env-plants') await appBinary('plain');
      await cargo(['-p', 'deep-app', '--bin', 'deep-app', ...(build === 'env-plants' ? ['--features', 'env-plants'] : [])]);
      const out = join(BIN, `deep-app-${build}`);
      copyFileSync(targetOf('deep-app'), out);
      if (build === 'env-plants') await cargo(['-p', 'deep-app', '--bin', 'deep-app']);
      return out;
    })();
    built.set(build, made);
  }
  return made;
}
const hookBinary = (): Promise<void> => cargo(['-p', 'deep-hook', '--bin', 'deep-hook']);

let compiled: Promise<string> | undefined;
export function probeBinary(): Promise<string> {
  if (process.platform !== 'darwin') blocked(`the menu bar item and the Dock are macOS's; this is ${process.platform}`);
  compiled ??= (async () => {
    mkdirSync(BIN, { recursive: true });
    const out = join(BIN, `probe-${sha256(readFileSync(join(SUITE, 'probe.swift'))).slice(0, 12)}`);
    if (!existsSync(out)) {
      const r = await run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), join(SUITE, 'probe.swift'), '-o', out]);
      if (r.code !== 0) blocked(`probe.swift didn't compile: ${r.stderr.slice(-400)}`);
    }
    const access = JSON.parse((await run(out, ['access'])).stdout) as { ax: boolean; screen: boolean; locked: boolean };
    if (!access.ax) blocked('this process has no Accessibility permission, so nothing can read the status item, press it or press the Dock icon; grant it to the app the tests run under');
    if (!access.screen) blocked('this process has no Screen Recording permission, so the menu bar and the window can\'t be pictured; grant it to the app the tests run under');
    if (access.locked) blocked('the screen is locked, so the menu bar and the window draw nothing a person could read');
    return out;
  })();
  return compiled;
}
export const probe = async <T>(...args: string[]): Promise<T> => {
  const r = await run(await probeBinary(), args, undefined, 60_000);
  if (r.code !== 0) blocked(`probe ${args[0]} failed: ${r.stderr.slice(-300)}`);
  return JSON.parse(r.stdout) as T;
};

export interface AxNode { role: string | null; title: string | null; description: string | null; value: string | null; identifier: string | null; frame: number[]; children: AxNode[] }
const axFlat = (n: AxNode, into: AxNode[] = []): AxNode[] => { into.push(n); for (const c of n.children ?? []) axFlat(c, into); return into; };
const ADDRESS = /^(ask|session|project|page)\/\S+$/;
export const askAt = (handle: string): string => `ask/${handle.slice('ask:'.length)}`;
export interface StatusItem { title: string | null; frame: number[] }

const LAUNCH_MS = 180_000;
export class App {
  private err = '';
  private constructor(readonly child: ChildProcess, readonly bin: string, readonly home: string, readonly env: Record<string, string>) {
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.err = (this.err + d).slice(-40_000); });
  }
  get pid(): number { return this.child.pid!; }
  stderr(): string { return this.err; }
  get exited(): boolean { return this.child.exitCode !== null || this.child.signalCode !== null; }
  static async launch(home: string, bin: string, env: Record<string, string> = {}): Promise<App> {
    await probeBinary();
    const child = spawn(bin, [], { cwd: REPO, env: t26.childEnv(home, env), stdio: ['ignore', 'ignore', 'pipe'] });
    t26.own(child.pid);
    const app = new App(child, bin, home, env);
    const deadline = Date.now() + LAUNCH_MS;
    while (!(await app.windows()).length) {
      if (app.exited) blocked(`deep-app exited (${child.exitCode ?? child.signalCode}) before its window: ${app.err.slice(-600)}`);
      if (Date.now() > deadline) blocked(`deep-app showed no window in ${LAUNCH_MS} ms: ${app.err.slice(-600)}`);
      await sleep(250);
    }
    await probe('front', String(app.pid));
    await sleep(500);
    return app;
  }
  windows(): Promise<{ id: number; frame: number[] }[]> { return probe('windows', String(this.pid)); }
  async nodes(): Promise<AxNode[]> { return (await probe<{ tree: AxNode }[]>('tree', String(this.pid))).flatMap((w) => axFlat(w.tree)); }
  async address(): Promise<string | null> {
    const pages = (await this.nodes()).map((n) => n.identifier).filter((id): id is string => !!id && ADDRESS.test(id));
    return pages.length === 1 ? pages[0]! : null;
  }
  async item(): Promise<StatusItem | null> { return (await probe<StatusItem[]>('item', String(this.pid)))[0] ?? null; }
  async closeWindow(): Promise<void> {
    await probe('front', String(this.pid));
    await probe('key', String(this.pid), '13', 'cmd');
    await sleep(300);
  }
  async stop(): Promise<void> {
    if (this.exited) return;
    this.child.kill('SIGTERM');
    const deadline = Date.now() + 3000;
    while (!this.exited && Date.now() < deadline) await sleep(50);
    if (!this.exited) this.child.kill('SIGKILL');
  }
}

export async function settled(judge: () => Promise<string[]>, ms = 15_000): Promise<string[]> {
  const deadline = Date.now() + ms;
  for (;;) {
    const failures = await judge();
    if (!failures.length || Date.now() > deadline) return failures;
    await sleep(400);
  }
}

export const numbersIn = (title: string | null): string[] => title?.match(/\d+/g) ?? [];
export function titleFailures(item: StatusItem | null, count: number): string[] {
  if (!item) return ['the app has no status item an assistive client finds: none in its AXExtrasMenuBar and none at a status-layer window it owns'];
  if (numbersIn(item.title).join(' ') !== String(count)) return [`the status item's title reads ${JSON.stringify(item.title)}, which doesn't hold the count ${count}`];
  return [];
}

export async function closedWindowFailures(app: App): Promise<string[]> {
  await app.closeWindow();
  if (app.exited) return ['⌘W quit the app'];
  if ((await settled(async () => ((await app.windows()).length ? ['open'] : []), 10_000)).length) return ['⌘W left the window open'];
  return [];
}

export const DOORS = ['a click on the count', 'a Dock click', 'a second launch'] as const;
export type Door = (typeof DOORS)[number];

async function knock(app: App, door: Door): Promise<string | null> {
  if (door === 'a click on the count') {
    const pressed = await probe<{ found: boolean; pressed?: boolean; code?: number }>('pressitem', String(app.pid));
    return pressed.found ? null : `${door}: the app has no status item to press`;
  }
  if (door === 'a Dock click') {
    const pressed = await probe<{ found: boolean; items?: unknown[] }>('dock', String(app.pid), realpathSync(app.bin));
    return pressed.found ? null : `${door}: the Dock shows no icon for ${app.bin}; it lists ${JSON.stringify(pressed.items ?? []).slice(0, 400)}`;
  }
  const second = spawn(app.bin, [], { cwd: REPO, env: t26.childEnv(app.home, app.env), stdio: ['ignore', 'ignore', 'ignore'] });
  t26.own(second.pid);
  const deadline = Date.now() + 30_000;
  while (second.exitCode === null && second.signalCode === null && Date.now() < deadline) await sleep(200);
  return null;
}

export async function doorFailure(app: App, door: Door, want: string): Promise<string | null> {
  const refused = await knock(app, door);
  if (refused) return refused;
  const seen: { at: string | null; windowed: boolean } = { at: null, windowed: false };
  await settled(async () => {
    seen.windowed = (await app.windows()).length > 0;
    seen.at = seen.windowed ? await app.address() : null;
    return seen.at === want ? [] : ['not yet'];
  }, 20_000);
  if (!seen.windowed) return `${door} left the app windowless for 20 s after its window was closed`;
  if (seen.at !== want) return `${door} opened the window on ${JSON.stringify(seen.at)}, not on the first open ask ${want}`;
  return null;
}

export interface Option { id: string; label: string; decision: string }
export interface AskSpec { kind: 'taste' | 'choice'; question: string; options: Option[]; recommended: string; default: string }
export interface RealAsk { handle: string; question: string; session: string }
export interface Real { world: t26.World; asks: RealAsk[] }
export const TASTE_ASK: AskSpec = { kind: 'taste', question: 'Which header colour for the cart page?', options: [{ id: 'blue', label: 'Blue header', decision: 'none' }, { id: 'green', label: 'Green header', decision: 'none' }], recommended: 'blue', default: 'blue' };
export const CHOICE_ASK: AskSpec = { kind: 'choice', question: 'Which store keeps the release notes?', options: [{ id: 'sqlite', label: 'SQLite', decision: 'none' }, { id: 'files', label: 'Plain files', decision: 'none' }], recommended: 'sqlite', default: 'sqlite' };
const sourceOf = (kind: AskKind): string => askSources().find((row) => row.kind === kind && !/^(asks|request)\./.test(row.source))!.source;

export async function realWorld(asks: readonly AskSpec[]): Promise<Real> {
  await hookBinary();
  const raised: RealAsk[] = [];
  const world = await t26.agentWorld({
    seeded: async (s) => {
      for (const [n, a] of asks.entries()) {
        const id = randomUUID();
        s.at(s.now() + 1000);
        await s.start(id);
        const who = { actor: 'you', scope: 'you', session: id, project: t26.PROJECT };
        await s.record.append({ writer: 'app', ...who }, { v: 1, id: t26.ulid(s.now()), kind: 'task.created', ts: s.now(), data: { task_ref: `task:${t26.ulid(s.now())}`, thread: id, owner: 'you', title: `Task ${n + 1}` } } as never);
        const data = { ...t26.askData(a.kind, a.question, s.now()), options: a.options, recommended: a.recommended, default: a.default };
        const handle = await (s.asks.raise as (...args: unknown[]) => Promise<string>)({ writer: 'core', ...who }, sourceOf(a.kind), data);
        raised.push({ handle, question: a.question, session: id });
      }
    },
  });
  const version = (JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
  writeFileSync(join(t26.rootOf(world.home), 'setup-finished.json'), JSON.stringify({ version }));
  return { world, asks: raised };
}

export function plantedEnv(plant: Plant | null, setting: 'denied' | 'allowed', extra: Record<string, string> = {}): Record<string, string> {
  return { DEEP_APP_NOTIFICATION_SETTING: setting, ...(plant ? { DEEP_HUB_PLANT: plant } : {}), ...extra };
}
export const binaryFor = (plant: Plant | null): Promise<string> => appBinary(plant ? 'env-plants' : 'plain');

export const SCREENS = process.env.DA1809_SCREENS ?? join(tmpdir(), `dd1809-screens-${userInfo().uid}`);
