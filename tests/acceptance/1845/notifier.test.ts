import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test } from 'vitest';
import {
  Agent, childEnv, CLI, cleanup, deep, makeHome, own, question, raise, REPO, run, startHub, writeSettings, type Hub,
} from '../667/helpers.ts';

const ID = {
  key: '#1845.da1644fb',
  notKey: '#1845.e254a496',
} as const;

const SUITE = fileURLToPath(new URL('./', import.meta.url));
const OUT = join(SUITE, 'out');
const BIN = join(tmpdir(), `dd1845-bin-${userInfo().uid}`);
const APP = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'DeepBuild.app/Contents/MacOS/deep-app');
const ADDRESS = /^(ask|session|project|page)\/\S+$/;
const POSTED_WITHIN = 30_000;

const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
// deadline: the pause between two reads of a poll, or the bound on an event, each ended by its own deadline
const pause = (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms).unref(); });

interface Held { tag: string; title: string; body: string }
interface State { front: number; frontmost: boolean; focusedWindow: boolean; main: boolean; windows: { id: number; frame: number[] }[]; ids: string[] }
interface Access { ax: boolean; screen: boolean; locked: boolean; displays: number }

let compiled: Promise<string> | undefined;
function probeBin(): Promise<string> {
  compiled ??= (async () => {
    const source = join(SUITE, 'probe.swift');
    const out = join(BIN, `probe-${createHash('sha256').update(readFileSync(source)).digest('hex').slice(0, 12)}`);
    if (!existsSync(out)) {
      mkdirSync(BIN, { recursive: true });
      const r = await run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), source, '-o', out], process.env, 600_000);
      if (r.code !== 0) blocked(`probe.swift didn't compile: ${r.stderr.slice(-400)}`);
    }
    return out;
  })();
  return compiled;
}
async function probe<T>(...args: (string | number)[]): Promise<T> {
  const r = await run(await probeBin(), args.map(String), process.env, 60_000);
  if (r.code !== 0) blocked(`probe ${String(args[0])} failed: ${r.stderr.slice(-300)}`);
  return JSON.parse(r.stdout) as T;
}

class Proof {
  private readonly lines: string[] = [];
  private step = 0;
  constructor(readonly name: string) { mkdirSync(OUT, { recursive: true }); }
  note(text: string): void { this.lines.push(text); }
  file(slug: string, ext: string): string { return join(OUT, `${this.name}-${String(++this.step).padStart(2, '0')}-${slug}.${ext}`); }
  save(): void { writeFileSync(join(OUT, `${this.name}.txt`), `${this.lines.join('\n')}\n`); }
}

class App {
  readonly lines: string[] = [];
  private said = 0;
  private constructor(readonly child: ChildProcess) {
    child.stderr!.setEncoding('utf8').on('data', (d: string) => this.lines.push(...d.split('\n').filter(Boolean)));
  }
  get pid(): number { return this.child.pid!; }
  get exited(): boolean { return this.child.exitCode !== null || this.child.signalCode !== null; }
  since(): string[] { const fresh = this.lines.slice(this.said); this.said = this.lines.length; return fresh; }
  notified(session: string, ask: string): boolean { return this.lines.includes(`deep-app: notified ${session} ${ask}`); }
  refused(session: string, ask: string): string | undefined { return this.lines.find((l) => l.startsWith(`deep-app: not notified ${session} ${ask}`)); }
  static async launch(home: string): Promise<App> {
    const child = spawn(APP, [], { cwd: REPO, env: childEnv(home), stdio: ['ignore', 'ignore', 'pipe'] });
    own(child.pid);
    const app = new App(child);
    const drawn = new Promise<boolean>((done) => {
      const look = (): void => { if (app.lines.some((l) => l.startsWith('first-frame-ms '))) done(true); };
      child.stderr!.on('data', look);
      child.once('exit', () => done(false));
    });
    const outcome = await Promise.race([drawn, pause(120_000).then(() => undefined)]);
    if (outcome === false) blocked(`deep-app exited (${String(child.exitCode ?? child.signalCode)}) before its first frame: ${app.lines.join(' | ').slice(-600)}`);
    if (outcome === undefined) blocked(`deep-app drew no first frame in 120 s (no display?): ${app.lines.join(' | ').slice(-600)}`);
    return app;
  }
  async quit(): Promise<void> {
    if (this.exited) return;
    const exited = new Promise((resolve) => this.child.once('exit', resolve));
    this.child.kill('SIGTERM');
    await Promise.race([exited, pause(10_000)]);
  }
}

async function preconditions(): Promise<void> {
  if (process.platform !== 'darwin') blocked(`the app posts to Notification Center on macOS only; this is ${process.platform}`);
  if (!existsSync(APP)) blocked(`no app bundle at ${APP}: build it with scripts/app-bundle (README, How to run)`);
  if (!existsSync(CLI)) blocked(`no built CLI at ${CLI}: run npm run build --workspaces (README, How to run)`);
  const access = await probe<Access>('access');
  if (!access.displays) blocked('no display is attached, so the app has no window to make key');
  if (access.locked) blocked('the screen is locked, so no window can be key');
  if (!access.ax) blocked('this process has no Accessibility permission, so nothing can read which window is key; grant it to the app the tests run under');
}

async function center(): Promise<Held[]> {
  const r = await run(APP, ['--notification-center'], process.env, 60_000);
  if (r.code !== 0) blocked(`deep-app --notification-center exited ${String(r.code)}, so Notification Center's list can't be read: ${r.stderr.trim().slice(-300)}`);
  return r.stdout.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Held);
}
const waiting = (text: string, options: [string, string][]): ReturnType<typeof question> => ({ ...question('taste', text, options, options[0]![0]), recommended: null });
const isKey = (s: State, app: App): boolean => s.front === app.pid && s.frontmost && s.focusedWindow;
const said = (s: State): string => `front pid ${s.front}, frontmost ${s.frontmost}, focused window ${s.focusedWindow}, main ${s.main}, ${s.windows.length} window(s) on screen`;

async function snapshot(proof: Proof, app: App, step: string, tags: Record<string, string>): Promise<{ held: Held[]; state: State }> {
  const state = await probe<State>('state', app.pid);
  const held = await center();
  const slug = step.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
  writeFileSync(proof.file(slug, 'json'), `${JSON.stringify({ step, at: new Date().toISOString(), sessions: tags, window: state, notificationCenter: held }, null, 2)}\n`);
  const png = proof.file(slug, 'png');
  const window = state.windows[0];
  const shot = await run('screencapture', window ? ['-x', '-o', '-l', String(window.id), png] : ['-x', png], process.env, 60_000);
  const mine = held.filter((h) => Object.values(tags).includes(h.tag));
  const name = (tag: string): string => Object.entries(tags).find(([, id]) => id === tag)?.[0] ?? tag;
  proof.note([
    `-- ${new Date().toISOString()} ${step}`,
    `   window: ${isKey(state, app) ? 'key' : 'not key'} (${said(state)}); addresses in its tree: ${state.ids.filter((id) => ADDRESS.test(id)).join(', ') || 'none'}`,
    `   screenshot: ${shot.code === 0 ? png : `none (screencapture exited ${String(shot.code)}: ${shot.stderr.trim()})`}`,
    '   the app said since the last step:', ...app.since().map((l) => `     ${l}`),
    `   Notification Center holds ${held.length} from the app; for this run's sessions:`,
    ...(mine.length ? mine.map((h) => `     session ${name(h.tag)}: ${JSON.stringify(h)}`) : ['     (nothing)']),
  ].join('\n'));
  return { held, state };
}

async function world(proof: Proof, names: string[]): Promise<{ home: string; hub: Hub; agents: Record<string, Agent>; app: App; tags: Record<string, string> }> {
  await preconditions();
  const home = makeHome();
  writeSettings(home);
  const agents: Record<string, Agent> = {};
  for (const name of names) agents[name] = Agent.start(home);
  const hub = await startHub(home, { confirm: 'confirmed' });
  for (const agent of Object.values(agents)) {
    await agent.establish(hub);
    await agent.initialize();
  }
  const tags = Object.fromEntries(names.map((name) => [name, agents[name]!.session]));
  proof.note(`app ${APP}\nsessions: ${names.map((name) => `${name} ${tags[name]}`).join(', ')}`);
  const app = await App.launch(home);
  proof.note(`app pid ${app.pid}`);
  return { home, hub, agents, app, tags };
}

async function openPage(home: string, app: App, session: string): Promise<void> {
  const address = `session/${session}`;
  const known = Date.now() + 20_000;
  let r = await deep(home, ['open', address]);
  while ((r.code !== 0 || !r.stdout.includes(`opened ${address}`)) && Date.now() < known) {
    await pause(500);
    r = await deep(home, ['open', address]);
  }
  if (r.code !== 0 || !r.stdout.includes(`opened ${address}`)) blocked(`deep open ${address} didn't open it (exit ${String(r.code)}): ${(r.stdout + r.stderr).trim().slice(-300)}`);
  const until = Date.now() + 20_000;
  for (;;) {
    const shown = (await probe<State>('state', app.pid)).ids.filter((id) => ADDRESS.test(id));
    if (!shown.length || shown.includes(address)) return;
    if (Date.now() > until) blocked(`after deep open ${address} the window shows ${shown.join(', ')}, not session A's page`);
    await pause(250);
  }
}
async function makeKey(app: App): Promise<State> {
  await probe('front', app.pid);
  const until = Date.now() + 20_000;
  for (;;) {
    const state = await probe<State>('state', app.pid);
    if (isKey(state, app)) return state;
    if (Date.now() > until) blocked(`the app's window never became key in 20 s: ${said(state)}`);
    await pause(250);
  }
}
async function makeNotKey(app: App): Promise<State> {
  const r = await run('/usr/bin/open', ['-a', 'Finder'], process.env, 60_000);
  if (r.code !== 0) blocked(`open -a Finder exited ${String(r.code)}: ${r.stderr.trim()}`);
  const until = Date.now() + 20_000;
  for (;;) {
    const state = await probe<State>('state', app.pid);
    if (state.front !== app.pid && !state.frontmost) return state;
    if (Date.now() > until) blocked(`the app's window stayed key in 20 s after Finder was activated: ${said(state)}`);
    await pause(250);
  }
}
async function heldFor(session: string): Promise<Held[]> {
  const until = Date.now() + POSTED_WITHIN;
  for (;;) {
    const held = (await center()).filter((h) => h.tag === session);
    if (held.length || Date.now() > until) return held;
    await pause(500);
  }
}
function unposted(app: App, session: string, ask: string, label: string): void {
  const refused = app.refused(session, ask);
  if (refused) blocked(`macOS won't show the app's notifications (${refused}); allow DeepBuild in System Settings › Notifications`);
  if (app.notified(session, ask)) blocked(`the app said it notified ${label}'s ${ask}, but Notification Center doesn't list it: allow DeepBuild's notifications in System Settings › Notifications and turn Focus off`);
}
async function tidy(home: string, app: App, asks: [string, string][]): Promise<void> {
  for (const [ask, option] of asks) await deep(home, ['inbox', 'answer', ask, option]);
  await app.quit();
}

afterEach(() => cleanup(), 60_000);

test(`${ID.key} In the real app, with session A's page open in the key window, an ask from A posts no notification and one from B posts one`, async () => {
  const proof = new Proof('ac1-key');
  const asks: [string, string][] = [];
  let w: Awaited<ReturnType<typeof world>> | undefined;
  try {
    w = await world(proof, ['A', 'B']);
    const { home, hub, agents, app, tags } = w;
    const before = await snapshot(proof, app, 'before: the app is up, nothing asked', tags);
    if (before.held.some((h) => h.tag === tags.A || h.tag === tags.B)) blocked('Notification Center already holds a notification for a session this run just made');
    await openPage(home, app, tags.A!);
    await makeKey(app);
    await snapshot(proof, app, "A's page open in the key window", tags);
    const a = await raise(agents.A!, hub, waiting('Which header colour on the checkout total?', [['blue', 'Blue header'], ['green', 'Green header']]));
    const askA = `ask:${a.created.id}`;
    asks.push([askA, 'blue']);
    const b = await raise(agents.B!, hub, waiting('Which tone for the release notes?', [['plain', 'Plain'], ['warm', 'Warm']]));
    const askB = `ask:${b.created.id}`;
    asks.push([askB, 'plain']);
    proof.note(`asks: A ${askA}, raised first; B ${askB}, raised after it`);
    const fromB = await heldFor(tags.B!);
    const after = await snapshot(proof, app, `after: ${askA} from A, then ${askB} from B`, tags);
    if (!isKey(after.state, app)) blocked(`the window stopped being key while the asks came due, so this run can't judge A's ask: ${said(after.state)}`);
    const shown = after.state.ids.filter((id) => ADDRESS.test(id));
    if (shown.length && !shown.includes(`session/${tags.A}`)) blocked(`the window left A's page while the asks came due: it shows ${shown.join(', ')}`);
    if (!fromB.length) unposted(app, tags.B!, askB, 'session B');
    expect(fromB, `${ID.key}: ${askB} from session B, whose page isn't open, posted no notification within ${POSTED_WITHIN / 1000} s; the app said: ${app.lines.filter((l) => l.includes(askB)).join(' | ') || 'nothing about it'}`).toHaveLength(1);
    const fromA = after.held.filter((h) => h.tag === tags.A);
    expect(fromA, `${ID.key}: ${askA} from session A, whose page is open in the key window, posted a notification (Notification Center holds ${JSON.stringify(fromA)}; the app said: ${app.lines.filter((l) => l.includes(askA)).join(' | ') || 'nothing about it'})`).toEqual([]);
    expect(after.held.filter((h) => h.tag === tags.B), `${ID.key}: Notification Center holds one notification for ${askB}`).toHaveLength(1);
  } finally {
    if (w) {
      await tidy(w.home, w.app, asks);
      proof.note(`-- the end: the asks answered with deep inbox answer and the app quit by its PID\n${w.app.since().map((l) => `     ${l}`).join('\n')}`);
    }
    proof.save();
  }
}, 600_000);

test(`${ID.notKey} With the window not key, an ask from A posts one`, async () => {
  const proof = new Proof('ac2-not-key');
  const asks: [string, string][] = [];
  let w: Awaited<ReturnType<typeof world>> | undefined;
  try {
    w = await world(proof, ['A']);
    const { home, hub, agents, app, tags } = w;
    const before = await snapshot(proof, app, 'before: the app is up, nothing asked', tags);
    if (before.held.some((h) => h.tag === tags.A)) blocked('Notification Center already holds a notification for a session this run just made');
    await openPage(home, app, tags.A!);
    await makeNotKey(app);
    await snapshot(proof, app, "A's page open, Finder in front: the window isn't key", tags);
    const a = await raise(agents.A!, hub, waiting('Which header colour on the checkout total?', [['blue', 'Blue header'], ['green', 'Green header']]));
    const askA = `ask:${a.created.id}`;
    asks.push([askA, 'blue']);
    proof.note(`ask: A ${askA}`);
    const fromA = await heldFor(tags.A!);
    const after = await snapshot(proof, app, `after: ${askA} from A`, tags);
    if (!fromA.length && isKey(after.state, app)) blocked(`the window became key while the ask came due, so this run can't judge it: ${said(after.state)}`);
    if (!fromA.length) unposted(app, tags.A!, askA, 'session A');
    expect(fromA, `${ID.notKey}: ${askA} from session A, whose page is open in a window that isn't key, posted no notification within ${POSTED_WITHIN / 1000} s; the app said: ${app.lines.filter((l) => l.includes(askA)).join(' | ') || 'nothing about it'}`).toHaveLength(1);
    expect(after.held.filter((h) => h.tag === tags.A), `${ID.notKey}: Notification Center holds one notification for ${askA}`).toHaveLength(1);
  } finally {
    if (w) {
      await tidy(w.home, w.app, asks);
      proof.note(`-- the end: the ask answered with deep inbox answer and the app quit by its PID\n${w.app.since().map((l) => `     ${l}`).join('\n')}`);
    }
    proof.save();
  }
}, 600_000);
