import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ID = '#211.c0b6687b';
export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const CORES = os.cpus().length;
export const PINNED_LOAD = CORES * 2 + 1;

os.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();

export const bench = await import(pathToFileURL(join(REPO, 'scripts/benchmark.mjs')).href);

export const TARGET = process.env.CARGO_TARGET_DIR || join(REPO, 'target');
export const DEEP_LOGIC = join(TARGET, 'release', 'deep-logic');

export function buildDeepLogic() {
  const built = spawnSync(process.execPath, [join(REPO, 'scripts/throttle.mjs'), 'build', '--', 'cargo', 'build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'], {
    cwd: REPO,
    env: { ...process.env, RUSTC_WRAPPER: '' },
    encoding: 'utf8',
    stdio: ['ignore', 'ignore', 'pipe'],
    // deadline: one release build of deep-logic, queued behind the machine's build slot
    timeout: 12 * 60_000,
  });
  if (built.status !== 0 || !existsSync(DEEP_LOGIC)) throw Error(`BLOCKED: cargo build --release -p deep-logic exited ${built.status}: ${(built.stderr ?? '').slice(-2000)}`);
  return DEEP_LOGIC;
}

const made = [];
export function tempDir() {
  const dir = realpathSync(mkdtempSync(join(os.tmpdir(), 'deep-211r-')));
  made.push(dir);
  return dir;
}
export function cleanUp() {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const uleb = (n) => {
  const out = [];
  let v = n >>> 0;
  do {
    let byte = v & 0x7f;
    v >>>= 7;
    if (v) byte |= 0x80;
    out.push(byte);
  } while (v);
  return out;
};
const sleb = (n) => {
  const out = [];
  let v = BigInt(n);
  for (;;) {
    const byte = Number(v & 0x7fn);
    v >>= 7n;
    if ((v === 0n && !(byte & 0x40)) || (v === -1n && byte & 0x40)) {
      out.push(byte);
      return out;
    }
    out.push(byte | 0x80);
  }
};
const name = (s) => [...uleb(Buffer.byteLength(s)), ...Buffer.from(s)];
const vec = (items) => [...uleb(items.length), ...items.flat()];
const section = (id, body) => [id, ...uleb(body.length), ...body];

const I32 = 0x7f, I64 = 0x7e;
const op = {
  i32: (n) => [0x41, ...sleb(n)],
  i64: (n) => [0x42, ...sleb(n)],
  get: (k) => [0x20, ...uleb(k)],
  set: (k) => [0x21, ...uleb(k)],
  gget: (k) => [0x23, ...uleb(k)],
  gset: (k) => [0x24, ...uleb(k)],
  call: (k) => [0x10, ...uleb(k)],
  brIf: (k) => [0x0d, ...uleb(k)],
  add: [0x6a], and: [0x71], shl: [0x74], ltU: [0x49], select: [0x1b],
  store: [0x36, 0x02, 0x00], wrap: [0xa7], i64GeS: [0x59], i64Sub: [0x7d],
  ifVoid: [0x04, 0x40], loopVoid: [0x03, 0x40], end: [0x0b],
};

export const PAGES_AT = 65_536;
export const SLOTS = 64;
export const MOVES = 8;
export const LEAD = 4;
export const WRITTEN_A_STEP = 5;
const SLOTS_AT = 2 * 65_536;
const MEMORY_PAGES = 2 + SLOTS;

function program({ paged, asks, world }) {
  const ask = [
    ...op.loopVoid,
    ...op.gget(2), ...op.get(0), ...op.add, ...op.i32(world - 1), ...op.and, ...op.set(1),
    ...op.i32(PAGES_AT), ...op.get(0), ...op.i32(3), ...op.shl, ...op.add,
    ...op.get(1), ...op.i32(-1), ...op.i32(asks ? 1 : 0), ...op.select,
    ...op.store,
    ...op.i32(PAGES_AT + 4), ...op.get(0), ...op.i32(3), ...op.shl, ...op.add,
    ...op.get(1), ...op.i32(SLOTS - 1), ...op.and,
    ...op.store,
    ...op.get(0), ...op.i32(1), ...op.add, ...op.set(0),
    ...op.get(0), ...op.i32(MOVES), ...op.ltU, ...op.brIf(0),
    ...op.end,
    ...op.gget(2), ...op.i32(MOVES), ...op.add, ...op.gset(2),
    ...op.end,
  ];
  const init = [...op.call(0), ...op.end];
  const step = [
    ...op.get(0), ...op.i64(LEAD - 1), ...op.i64GeS,
    ...op.ifVoid,
    ...op.get(0), ...op.i64(LEAD - 1), ...op.i64Sub, ...op.wrap, ...op.i32(3), ...op.shl, ...op.set(2),
    ...op.loopVoid,
    ...op.i32(SLOTS_AT), ...op.get(2), ...op.get(1), ...op.add, ...op.i32(SLOTS - 1), ...op.and, ...op.i32(16), ...op.shl, ...op.add,
    ...op.get(0), ...op.wrap, ...op.i32(1), ...op.add,
    ...op.store,
    ...op.get(1), ...op.i32(1), ...op.add, ...op.set(1),
    ...op.get(1), ...op.i32(WRITTEN_A_STEP), ...op.ltU, ...op.brIf(0),
    ...op.end,
    ...op.end,
    ...op.i32(4096), ...op.get(0), ...op.wrap, ...op.store,
    ...op.call(0),
    ...op.end,
  ];
  const body = (locals, code) => {
    const inner = [...vec(locals), ...code];
    return [...uleb(inner.length), ...inner];
  };
  const globals = [
    [I32, 0x00, ...op.i32(0), ...op.end],
    [I32, 0x00, ...op.i32(4096), ...op.end],
    [I32, 0x01, ...op.i32(0), ...op.end],
    ...(paged ? [[I32, 0x00, ...op.i32(PAGES_AT), ...op.end]] : []),
  ];
  const exports = [
    [...name('memory'), 0x02, 0],
    [...name('reads_at'), 0x03, 0],
    [...name('writes_at'), 0x03, 1],
    ...(paged ? [[...name('pages_at'), 0x03, 3]] : []),
    [...name('init'), 0x00, 1],
    [...name('step'), 0x00, 2],
  ];
  const bytes = [
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 1, I64, 0], [0x60, 0, 0]])),
    ...section(3, vec([[1], [0], [0]])),
    ...section(5, vec([[0x01, ...uleb(MEMORY_PAGES), ...uleb(MEMORY_PAGES)]])),
    ...section(6, vec(globals)),
    ...section(7, vec(exports)),
    ...section(10, vec([body([[2, I32]], ask), body([], init), body([[2, I32]], step)])),
  ];
  return Buffer.from(bytes);
}

export const WORLD = 8192;

export function piece(id, { paged, asks, every }) {
  const bytes = program({ paged, asks, world: WORLD });
  const sha = createHash('sha256').update(bytes).digest('hex');
  const pages = { max: WORLD, slots: SLOTS, moves: MOVES, lead: LEAD, init: 'zero', written_max: 256, web_max: 256 };
  return {
    seed: 211,
    assets: { [sha]: bytes.toString('base64') },
    items: {
      [id]: {
        kind: 'logic@1',
        params: {
          program: sha,
          step_rate: 60,
          writes: { n: { type: 'i32' } },
          checkpoint: { every, budget: 1_073_741_824 },
          budget: { memory: 5 },
          ...(paged ? { pages } : {}),
        },
      },
    },
  };
}

export const bakeLine = (p, steps) => ({ call: 'bake', piece: p, steps, track: [] });

export function writeInput(lines) {
  const file = join(tempDir(), 'input.jsonl');
  writeFileSync(file, lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
  return file;
}

export function replies(stdout) {
  return stdout.trim().split('\n').filter((line) => line.trim().startsWith('{')).map((line) => JSON.parse(line));
}

export function once(input) {
  const run = bench.measureOnce(['/bin/sh', '-c', 'exec "$0" < "$1"', DEEP_LOGIC, input], REPO, false,
    // deadline: one deep-logic process baking at most a few thousand steps
    180_000,
    false);
  assert.equal(run.status, 0, `deep-logic exited ${run.status}: ${run.output.slice(-2000)}`);
  return run;
}

export function bakeOnce(line) {
  const run = spawnSync(DEEP_LOGIC, [], {
    input: `${JSON.stringify(line)}\n`,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    // deadline: one bake of at most a few thousand steps
    timeout: 180_000,
  });
  assert.equal(run.status, 0, `deep-logic exited ${run.status}: ${(run.stderr ?? '').slice(-2000)}`);
  const [reply] = replies(run.stdout);
  return reply;
}

export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export function fitReference(machine) {
  const hardware = ['model', 'chip', 'memoryBytes'];
  return bench.references.some((reference) => hardware.every((key) => machine?.[key] === reference[key]))
    && machine?.power === 'ac' && machine?.lowPowerMode === false && machine?.thermalState === 'nominal' && Boolean(machine?.macosBuild);
}

export function settle(t, what, { limit, runs, loads, idle, machine, shown }) {
  assert.ok(loads.length === 5 && loads.every((load) => load.start > CORES && load.end > CORES),
    `the planted one-minute load must read above the ${CORES} cores at every run's start and end, so a judge that reads the load can't call these runs unloaded: ${JSON.stringify(loads)}`);
  const verdict = bench.judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  const said = `${what}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}; ${shown}; idle ${JSON.stringify(idle)} thousandths of a core; planted load ${PINNED_LOAD} on ${CORES} cores`;
  console.log(`${ID} ${said}`);
  assert.notEqual(verdict.status, 'BLOCKED', said);
  assert.notEqual(verdict.status, 'FAIL', said);
  if (verdict.status === 'INCONCLUSIVE') {
    const everyCoreRead = idle.length === 5 && idle.every((cores) => Number.isFinite(cores) && cores >= 1000);
    if (fitReference(machine) && everyCoreRead) {
      assert.equal(verdict.status, 'PASS', `on a fit reference Mac with every run leaving a core or more idle, the judge must not read INCONCLUSIVE: it read the load. ${said}`);
    }
    t.skip(`INCONCLUSIVE: ${said}`);
    return;
  }
  assert.equal(verdict.status, 'PASS', said);
}
