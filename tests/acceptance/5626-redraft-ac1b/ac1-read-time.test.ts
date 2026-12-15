import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { beforeAll, describe, expect, it } from 'vitest';
import { GRID } from '../3604/circuits.ts';
import { load } from '../405/helpers.ts';
import { ALPHA, PANELS, PROCESSES, SESSIONS, tempDir } from '../411/helpers.ts';
import { BUILD_TIMEOUT, REPO, binOf, isObject, show, type JsonObject, type JsonValue } from '../535/helpers.ts';
import { DIAGRAM, LOGIC, PACK, diagramOf, docId, documentOf, entry, type Fix } from '../3607/helpers.ts';

const AC1 = 'AC1 #5626.81b8ea4a';
const MAIN = '236ecd4c24497208b3da6aeb5a2cd5e7361e5813';
const FLIPS = 100;
const BIG: Fix = { ...GRID, item: LOGIC, steps: 2 * FLIPS + 2, track: Array.from({ length: FLIPS }, (_, j) => entry('x1', 2 * (j + 1), GRID.rate, (j + 1) % 2, j + 1)) };
const PARAMS: JsonObject = { size: [1840, 1000] };
const TIMES = [0, ...Array.from({ length: FLIPS }, (_, j) => 2 * (j + 1))].map((k) => `${k / BIG.rate}s`);
const DOC = docId(5626);
const STATE_OR_ARROW = new RegExp(`^${DIAGRAM}\\.(open|closed|at_a|at_b|arrow)\\.\\d+$`);
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MAIN_DIR = join(TARGET, 'acceptance-5626-main');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

type Reading = { ms: number; paths: string[]; load: { start: number; end: number } };

function mainTree(): string {
  const tree = join(MAIN_DIR, 'tree');
  if (existsSync(join(tree, 'Cargo.toml'))) return tree;
  const part = join(MAIN_DIR, 'tree.part');
  rmSync(part, { recursive: true, force: true });
  mkdirSync(part, { recursive: true });
  const r = spawnSync('bash', ['-o', 'pipefail', '-c', 'git -C "$0" archive "$1" | tar -x -C "$2"', REPO, MAIN, part], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) expect.fail(`BLOCKED: main's tree at ${MAIN} doesn't come out of the checkout's git (fetch main): ${r.stderr || r.error?.message}; this is not a pass`);
  renameSync(part, tree);
  return tree;
}

function mainShow(): string {
  const tree = mainTree();
  const target = join(MAIN_DIR, 'target');
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_TARGET_DIR: target,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  const r = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: tree, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  expect(r.status, `main's deep-show builds from its tree at ${MAIN}: ${(r.stderr ?? r.error?.message ?? '').slice(-4000)}`).toBe(0);
  return join(target, 'debug', process.platform === 'win32' ? 'deep-show.exe' : 'deep-show');
}

let builds: { main: string; test: string; packMain: string } | undefined;
let document: JsonObject | undefined;
let evidence = '';
beforeAll(() => {
  evidence = tempDir('evidence5626');
  document = documentOf(BIG, evidence, PARAMS);
  builds = { main: mainShow(), test: binOf(), packMain: join(mainTree(), 'packs', 'circuit-2.1.0') };
}, 2 * BUILD_TIMEOUT);

const readOf = (rev: JsonValue | undefined, paths: string[], at: string[]): JsonObject =>
  ({ call: 'deep_query', session: ALPHA.id, doc: DOC, ...(typeof rev === 'number' ? { rev } : {}), paths, at, track: BIG.track as unknown as JsonValue });

function readAll(reply: JsonObject, paths: string[], at: string[], what: string): void {
  const values = isObject(reply['values']) ? reply['values'] : {};
  const keys = isObject(reply['keys']) ? reply['keys'] : {};
  const eachTime = (list: JsonValue | undefined, kind: string): boolean => Array.isArray(list) && list.length === at.length && list.every((v) => typeof v === kind);
  const short = paths.filter((p) => !eachTime(values[p], 'number'));
  const keyless = paths.filter((p) => !eachTime(keys[p], 'string'));
  expect({ short: short.slice(0, 5), keyless: keyless.slice(0, 5) }, `${what}: the read returns a number and a content key at each of its ${at.length} times for every one of the ${paths.length} fields: ${show({ code: reply['code'] ?? null, unresolved: reply['unresolved'] ?? null, first: short[0] ?? keyless[0] ?? null, value: values[short[0] ?? keyless[0] ?? ''] ?? null, key: keys[short[0] ?? keyless[0] ?? ''] ?? null }, 1500)}`).toEqual({ short: [], keyless: [] });
}

interface OwnCore { call(call: JsonObject): Promise<JsonObject>; ended(): Promise<void> }
async function openOwnCore(bin: string, world: JsonObject): Promise<OwnCore> {
  const child = spawn(bin, ['canvas'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  child.stderr.resume();
  const exited = new Promise<void>((done) => { child.once('exit', () => done()); });
  const waiting: ((line: JsonObject) => void)[] = [];
  createInterface({ input: child.stdout }).on('line', (line) => {
    let value: JsonObject;
    try { value = JSON.parse(line) as JsonObject; } catch { value = { ok: false, code: 'bad_output', line }; }
    waiting.shift()?.(value);
  });
  child.once('exit', () => { for (const wake of waiting.splice(0)) wake({ ok: false, code: 'canvas_core_exited' }); });
  const send = (line: JsonObject): Promise<JsonObject> => new Promise((done) => {
    waiting.push(done);
    child.stdin.write(`${JSON.stringify(line)}\n`);
  });
  const set = await send({ world });
  if (set['ok'] !== true) {
    child.stdin.end();
    await exited;
  }
  expect(set['ok'], `the canvas core takes the world: ${show(set, 600)}`).toBe(true);
  return {
    async call(call) {
      const answer = await send({ call });
      return answer['ok'] === true && isObject(answer['reply']) ? answer['reply'] : answer;
    },
    async ended() {
      if (child.exitCode === null && child.signalCode === null) child.stdin.end();
      await exited;
    },
  };
}

async function timedRead(bin: string, packDir: string, what: string): Promise<Reading> {
  const core = await openOwnCore(bin, { evidence, sessions: SESSIONS, processes: PROCESSES, panels: PANELS, packs: [{ id: PACK.id, dir: packDir }], docs: { [DOC]: { panel: 'main' } } });
  try {
    const shown = await core.call({ call: 'deep_show', session: ALPHA.id, doc: DOC, document: document!, include: ['issues'] }) as JsonObject;
    expect(shown['outcome'], `${what}: the 128-part board is presented: ${show(shown['issues'] ?? shown, 2000)}`).toBe('presented');
    const paths = Object.keys(diagramOf(shown, what).derived).filter((id) => STATE_OR_ARROW.test(id)).map((id) => `items/${id}/adjust/opacity`).sort();
    expect(paths.length, `${what}: the diagram derives state and arrow items`).toBeGreaterThan(0);
    readAll(await core.call(readOf(shown['rev'], paths.slice(0, 1), TIMES.slice(0, 1))) as JsonObject, paths.slice(0, 1), TIMES.slice(0, 1), `${what}, one field at step 0`);
    const start = load();
    const began = performance.now();
    const reply = await core.call(readOf(shown['rev'], paths, TIMES)) as JsonObject;
    const ms = performance.now() - began;
    const end = load();
    readAll(reply, paths, TIMES, `${what}, every field at its ${TIMES.length} times`);
    return { ms, paths, load: { start, end } };
  } finally {
    await core.ended();
  }
}

describe(`${AC1} a read at many times costs what its paths need`, () => {
  it(`${AC1} on the 128-part board, a deep_query read of every state and arrow field of the diagram at its 101 times takes under a third of main's time, in one reading with its load`, async () => {
    expect(TIMES.length, 'the diagram is read at its 101 times: step 0 and each of the 100 changes').toBe(FLIPS + 1);
    const main = await timedRead(builds!.main, builds!.packMain, `main at ${MAIN.slice(0, 10)}`);
    const tested = await timedRead(builds!.test, PACK.dir, 'the build under test');
    expect(tested.paths, 'both builds read the same state and arrow fields').toEqual(main.paths);
    const line = `${AC1} deep_query of ${tested.paths.length} state and arrow fields at ${TIMES.length} times: ${tested.ms.toFixed(2)} ms against main's ${main.ms.toFixed(2)} ms (a third: ${(main.ms / 3).toFixed(2)} ms); 1-minute load ${tested.load.start.toFixed(1)} to ${tested.load.end.toFixed(1)} (main's read ${main.load.start.toFixed(1)} to ${main.load.end.toFixed(1)})`;
    console.log(line);
    expect(tested.ms, line).toBeLessThan(main.ms / 3);
  }, BUILD_TIMEOUT);
});
