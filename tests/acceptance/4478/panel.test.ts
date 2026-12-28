import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';

const AC = '#4478.6b80686f';
const PLANTED = '#4478.a208bbe6';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const APP = join(TARGET, 'debug', 'deep-app');
const HOST = join(TARGET, 'debug', 'deep-panel-host');
const FRAME_MS = 16;
const made: string[] = [];
const started: ChildProcessWithoutNullStreams[] = [];
let built = 'not built';

type Line = Record<string, unknown>;
interface Served { child: ChildProcessWithoutNullStreams; next: () => Promise<Line>; ask: (command: Line) => Promise<Line> }
interface PanelState { state: string; crashes: number; hostPid: number | null; version: string | null }

function tempDir(tag: string): string {
  const dir = mkdtempSync(`/tmp/dh4478-${tag}-`);
  made.push(dir);
  return dir;
}

function writeBoard(root: string, version: string): string {
  const dir = join(root, `board-${version}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'gpui-shell.json'), JSON.stringify({ id: 'dev.acme.board', name: 'Acme board', version, entry: 'main.js' }));
  writeFileSync(join(dir, 'main.js'), `import { View, div } from "@deepbuild/panel";

export default class Panel extends View {
  render() {
    return div().size_full().child("acme board ${version}");
  }
}
`);
  return dir;
}

function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

function textsOf(tree: unknown): string[] {
  if (!tree || typeof tree !== 'object') return [];
  const node = tree as { text?: unknown; children?: unknown };
  return [...(typeof node.text === 'string' ? [node.text] : []), ...(Array.isArray(node.children) ? node.children.flatMap(textsOf) : [])];
}

async function serve(current: string, previous?: string): Promise<Served> {
  const out = join(tempDir('out'), 'report.json');
  const args = ['panel-check', '--host', HOST, '--panel', current, '--origin', 'agent_built', '--window', '1512x982', '--panel-area', '40,40,900,600',
    '--card', '980,40,480,240', '--question', 'Ship build 4478?', '--updates', '1', '--out', out, '--serve', ...(previous ? ['--previous', previous] : [])];
  const child = spawn(APP, args, { cwd: REPO, env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: tempDir('home') }, stdio: ['pipe', 'pipe', 'pipe'] });
  started.push(child);
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => { said = (said + d).slice(-4000); });
  const lines: Line[] = [];
  const waiters: ((line: Line) => void)[] = [];
  createInterface({ input: child.stdout }).on('line', (text) => {
    const line = JSON.parse(text) as Line;
    const waiter = waiters.shift();
    if (waiter) waiter(line); else lines.push(line);
  });
  let exited: string | undefined;
  const failures: ((error: Error) => void)[] = [];
  child.once('exit', (code, signal) => { exited = `deep-app panel-check exited (${code ?? signal}); its stderr: ${said}`; for (const fail of failures.splice(0)) fail(Error(exited)); });
  const next = () => new Promise<Line>((resolve, reject) => {
    const line = lines.shift();
    if (line) return resolve(line);
    if (exited) return reject(Error(exited));
    failures.push(reject);
    const timer = setTimeout(() => reject(Error(`deep-app panel-check answered nothing within 60 s; its stderr: ${said}`)), 60_000);
    waiters.push((got) => { clearTimeout(timer); resolve(got); });
  });
  const ask = async (command: Line) => { child.stdin.write(`${JSON.stringify(command)}\n`); return next(); };
  const ready = await next();
  expect(ready, `deep-app panel-check --serve is ready; its stderr: ${said}`).toMatchObject({ ready: true });
  return { child, next, ask };
}

async function stateOf(app: Served): Promise<PanelState> {
  const reply = await app.ask({ cmd: 'panel_state' });
  expect(reply.error, `panel_state answers: ${JSON.stringify(reply)}`).toBeUndefined();
  return reply as unknown as PanelState;
}

async function crashUntilCounted(app: Served, crashes: number, pings: number[]): Promise<PanelState> {
  const before = await stateOf(app);
  expect(before.hostPid, `a panel host runs before crash ${crashes}: ${JSON.stringify(before)}`).toEqual(expect.any(Number));
  process.kill(before.hostPid!, 'SIGKILL');
  const deadline = Date.now() + 30_000;
  for (let seq = 0; Date.now() < deadline; seq += 1) {
    const sent = performance.now();
    const pong = await app.ask({ cmd: 'ping', seq });
    pings.push(performance.now() - sent);
    expect(pong, 'the app answers its own ping while the panel host is down').toEqual({ pong: seq });
    const now = await stateOf(app);
    if (now.crashes >= crashes) return now;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw Error(`the app never counted crash ${crashes} of its panel host within 30 s`);
}

async function shownTexts(app: Served): Promise<string[]> {
  const shown = await app.ask({ cmd: 'shown' });
  expect(shown.error, `the window draws a frame: ${JSON.stringify(shown)}`).toBeUndefined();
  return textsOf(shown.tree);
}

function reading(pings: number[]): string {
  const sorted = [...pings].sort((a, b) => a - b);
  return `${pings.length} pings, max ${sorted.at(-1)?.toFixed(2)} ms, p50 ${sorted[Math.floor(sorted.length / 2)]?.toFixed(2)} ms, load ${loadavg().map((l) => l.toFixed(2)).join('/')} on ${cpus().length} cores`;
}

beforeAll(() => {
  const run = spawnSync('cargo', ['build', '--locked', '-p', 'deep-app', '--features', 'panel-check', '--bin', 'deep-app', '-p', 'deep-panel-host', '--bin', 'deep-panel-host'],
    { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, CARGO_TARGET_DIR: TARGET } });
  built = run.error ? `cargo could not run: ${run.error.message}` : run.status === 0 ? '' : `cargo build of deep-app (panel-check) and deep-panel-host failed:\n${run.stderr.slice(-4000)}`;
}, 3_600_000);

afterEach(() => {
  for (const child of started.splice(0)) if (child.pid && alive(child.pid)) { child.stdin.end(); child.kill('SIGKILL'); }
});

afterAll(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

it(`${AC} ${PLANTED} a self-built panel whose host crashes 3 times is quarantined on the 3rd crash and rolled back to v1, while the app answers within ${FRAME_MS} ms`, async () => {
  expect(built, 'deep-app (panel-check) and deep-panel-host build').toBe('');
  const boards = tempDir('boards');
  const app = await serve(writeBoard(boards, '2.0.0'), writeBoard(boards, '1.0.0'));
  expect(await shownTexts(app), 'v2 is shown first').toContain('acme board 2.0.0');
  const pings: number[] = [];
  for (const crash of [1, 2]) {
    const crashed = (await stateOf(app)).hostPid;
    const state = await crashUntilCounted(app, crash, pings);
    expect(state, `after crash ${crash} the panel is restarted, not quarantined`).toMatchObject({ state: 'live', crashes: crash, version: '2.0.0' });
    expect(state.hostPid, `a fresh panel host replaces the one that crashed (${crashed})`).not.toBe(crashed);
    expect(alive(state.hostPid!), `a fresh panel host runs after crash ${crash}`).toBe(true);
    expect(await shownTexts(app), `the window keeps drawing frames after crash ${crash}`).toContain('acme board 2.0.0');
  }
  const quarantined = await crashUntilCounted(app, 3, pings);
  expect(quarantined, 'the 3rd crash quarantines v2 and rolls back to v1').toMatchObject({ state: 'quarantined', crashes: 3, version: '1.0.0' });
  const texts = await shownTexts(app);
  expect(texts, 'the window shows v1 after the rollback').toContain('acme board 1.0.0');
  expect(texts, 'the window no longer shows v2').not.toContain('acme board 2.0.0');
  const answered = reading(pings);
  console.log(`${AC} reading: ${answered}`);
  expect(Math.max(...pings), `every ping is answered within ${FRAME_MS} ms (${answered})`).toBeLessThan(FRAME_MS);
}, 300_000);

it(`${AC} ${PLANTED} a self-built panel with no v1 is quarantined on its 3rd crash behind a placeholder naming the crashes, and no host is started for it again`, async () => {
  expect(built, 'deep-app (panel-check) and deep-panel-host build').toBe('');
  const app = await serve(writeBoard(tempDir('boards'), '2.0.0'));
  const pings: number[] = [];
  for (const crash of [1, 2]) expect(await crashUntilCounted(app, crash, pings), `after crash ${crash} the panel is restarted`).toMatchObject({ state: 'live', crashes: crash });
  const quarantined = await crashUntilCounted(app, 3, pings);
  expect(quarantined, 'the 3rd crash quarantines the panel with nothing to roll back to').toMatchObject({ state: 'quarantined', crashes: 3, hostPid: null });
  await new Promise((resolve) => setTimeout(resolve, 1500));
  expect(await stateOf(app), 'a quarantined panel stays quarantined, with no host started again').toMatchObject({ state: 'quarantined', crashes: 3, hostPid: null });
  const texts = await shownTexts(app);
  expect(texts.join(' '), 'the placeholder names why the panel is quarantined').toMatch(/crash/i);
  expect(texts, 'the crashing panel is no longer shown').not.toContain('acme board 2.0.0');
  const answered = reading(pings);
  console.log(`${AC} reading: ${answered}`);
  expect(Math.max(...pings), `every ping is answered within ${FRAME_MS} ms (${answered})`).toBeLessThan(FRAME_MS);
}, 300_000);
