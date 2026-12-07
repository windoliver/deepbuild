import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const PAGE = 65_536;
export const MIB = 1024 * 1024;

export const show = (value) => (JSON.stringify(value) ?? 'undefined').slice(0, 1500);
export const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
export const countOf = (value) => (Array.isArray(value) ? value.length : value && typeof value === 'object' ? Object.keys(value).length : -1);

const uleb = (value) => {
  let n = value;
  const out = [];
  do {
    let b = n & 0x7f;
    n = Math.floor(n / 128);
    if (n) b |= 0x80;
    out.push(b);
  } while (n);
  return out;
};
const sleb = (value) => {
  let v = BigInt(value);
  const out = [];
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    const done = (v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0);
    out.push(done ? b : b | 0x80);
    if (done) return out;
  }
};
const vec = (items) => [...uleb(items.length), ...items.flat()];
const section = (id, bytes) => [id, ...uleb(bytes.length), ...bytes];
const named = (s) => {
  const b = [...Buffer.from(s, 'utf8')];
  return [...uleb(b.length), ...b];
};
const I32 = 0x7f;
const I64 = 0x7e;
const op = {
  i32: (n) => [0x41, ...sleb(n)],
  i64: (n) => [0x42, ...sleb(n)],
  f64: (x) => {
    const b = Buffer.alloc(8);
    b.writeDoubleLE(x);
    return [0x44, ...b];
  },
  get: (i) => [0x20, ...uleb(i)],
  set: (i) => [0x21, ...uleb(i)],
  gget: (i) => [0x23, ...uleb(i)],
  gset: (i) => [0x24, ...uleb(i)],
  load32: (offset = 0) => [0x28, 0, ...uleb(offset)],
  store32: (offset = 0) => [0x36, 0, ...uleb(offset)],
  store64: (offset = 0) => [0x37, 0, ...uleb(offset)],
  storef64: (offset = 0) => [0x39, 0, ...uleb(offset)],
  add: [0x6a],
  mul: [0x6c],
  and: [0x71],
  shl: [0x74],
  geu: [0x4f],
  wrap: [0xa7],
  i64add: [0x7c],
  i64or: [0x84],
  f64add: [0xa0],
  f64u32: [0xb8],
  f64s64: [0xb9],
};
const loop = (local, n, body) => [
  ...op.i32(0), ...op.set(local),
  0x02, 0x40, 0x03, 0x40,
  ...op.get(local), ...op.i32(n), ...op.geu, 0x0d, 1,
  ...body,
  ...op.get(local), ...op.i32(1), ...op.add, ...op.set(local),
  0x0c, 0, 0x0b, 0x0b,
];

function program(name, { pages, consts, mutable = [], funcs }) {
  const sections = [
    ...section(1, vec([[0x60, ...vec([[I64]]), ...vec([])]])),
    ...section(3, vec(funcs.map(() => [0]))),
    ...section(5, vec([[0x01, ...uleb(pages), ...uleb(pages)]])),
    ...section(6, vec([
      ...consts.map(([, v]) => [I32, 0x00, ...op.i32(v), 0x0b]),
      ...mutable.map((v) => [I64, 0x01, ...op.i64(v), 0x0b]),
    ])),
    ...section(7, vec([
      [...named('memory'), 0x02, 0],
      ...funcs.map(([n], i) => [...named(n), 0x00, ...uleb(i)]),
      ...consts.map(([n], i) => [...named(n), 0x03, ...uleb(i)]),
    ])),
    ...section(10, vec(funcs.map(([, locals, body]) => {
      const b = [...(locals ? vec([[...uleb(locals), I32]]) : [0]), ...body, 0x0b];
      return [...uleb(b.length), ...b];
    }))),
  ];
  const bytes = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, ...sections]);
  try {
    new WebAssembly.Module(bytes);
  } catch (error) {
    throw Error(`BLOCKED: this suite's program ${name} is not valid WebAssembly: ${error.message}`);
  }
  return { name, bytes, b64: bytes.toString('base64'), sha: createHash('sha256').update(bytes).digest('hex') };
}

const storeK = (at) => [...op.i32(at), ...op.get(0), ...op.wrap, ...op.store32()];
const base = [['reads_at', 0], ['writes_at', 1024]];

export const PREVIEW_AT = 8192;
export const POINT_BYTES = 248;
export const ROWS = 64;
export const BOIDS = 1000;
export const BIG_PAGES = 64;
export const MEMORY_PAGES = 512;
export const WRITTEN_PAGES = [0, 200, 400];

export const PROGRAMS = {
  plain: program('plain', { pages: 1, consts: base, funcs: [['init', 0, []], ['step', 0, storeK(1024)]] }),
  ...Object.fromEntries([ROWS, 0].map((rows) => [`emitter${rows}`, program(`emitter${rows}`, {
    pages: 1,
    consts: [...base, ['emits_at', 4096]],
    funcs: [['init', 0, []], ['step', 2, [
      ...loop(1, ROWS, [
        ...op.get(1), ...op.i32(4), ...op.shl, ...op.i32(4100), ...op.add, ...op.set(2),
        ...op.get(2), ...op.get(1), ...op.store32(0),
        ...op.get(2), ...op.get(0), ...op.wrap, ...op.store32(4),
        ...op.get(2), ...op.get(1), ...op.f64u32, ...op.storef64(8),
      ]),
      ...op.i32(4096), ...op.i32(rows), ...op.store32(),
      ...storeK(1024),
    ]]],
  })])),
  swarm: program('swarm', {
    pages: 1,
    consts: base,
    funcs: [['init', 0, []], ['step', 2, loop(1, BOIDS, [
      ...op.get(1), ...op.i32(24), ...op.mul, ...op.i32(1024), ...op.add, ...op.set(2),
      ...op.get(2), ...op.get(0), ...op.f64s64, ...op.get(1), ...op.f64u32, ...op.f64add, ...op.storef64(0),
      ...op.get(2), ...op.get(1), ...op.f64u32, ...op.storef64(8),
      ...op.get(2), ...op.f64(0), ...op.storef64(16),
    ])]],
  }),
  big: program('big', {
    pages: BIG_PAGES,
    consts: [...base, ['preview_at', PREVIEW_AT]],
    funcs: [
      ['init', 1, loop(1, BIG_PAGES, [
        ...op.get(1), ...op.i32(PAGE), ...op.mul, ...op.i32(PAGE / 2), ...op.add,
        ...op.get(1), ...op.i32(1), ...op.add, ...op.store32(),
      ])],
      ['step', 0, storeK(1024)],
      ['preview', 0, [...op.i32(PREVIEW_AT + POINT_BYTES), ...op.i32(PREVIEW_AT + 8), ...op.load32(), ...op.store32()]],
    ],
  }),
  pages3: program('pages3', {
    pages: MEMORY_PAGES,
    consts: [['reads_at', 0], ['writes_at', 4096]],
    mutable: [1],
    funcs: [
      ['init', 0, [...op.get(0), ...op.i64(1), ...op.i64or, ...op.gset(2)]],
      ['step', 1, [
        ...op.get(0), ...op.wrap, ...op.set(1),
        ...op.gget(2), ...op.get(0), ...op.i64add, ...op.i64(1), ...op.i64add, ...op.gset(2),
        ...op.i32(WRITTEN_PAGES[1] * PAGE), ...op.get(1), ...op.i32(8191), ...op.and, ...op.i32(3), ...op.shl, ...op.add, ...op.gget(2), ...op.store64(),
        ...op.i32(WRITTEN_PAGES[2] * PAGE), ...op.get(1), ...op.i32(63), ...op.and, ...op.i32(3), ...op.shl, ...op.add, ...op.gget(2), ...op.store64(),
        ...op.i32(4096), ...op.gget(2), ...op.wrap, ...op.store32(),
      ]],
    ],
  }),
};

export const piece = (p, id, params, controls) => ({
  seed: 548,
  ...(controls ? { controls } : {}),
  items: { [id]: { kind: 'logic@1', params: { program: p.sha, ...params } } },
  assets: { [p.sha]: p.b64 },
});

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

export function buildLogic() {
  const target = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
  const env = { ...process.env, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env.PATH ?? ''}` } : {}) };
  const run = spawnSync('cargo', ['build', '--locked', '--release', '--bin', 'deep-logic'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: 3_600_000 }); // deadline: a cold release build of deep-logic with wasmtime
  if (run.error) return { error: `cargo build --locked --release --bin deep-logic could not run: ${run.error.message}` };
  if (run.status !== 0) return { error: `cargo build --locked --release --bin deep-logic exited ${run.status}: ${(run.stderr ?? '').slice(-3000)}` };
  const dir = mkdtempSync(join(tmpdir(), 'deep-548-redraft-4688-'));
  const bin = join(dir, 'deep-logic');
  copyFileSync(join(target, 'release', 'deep-logic'), bin);
  return { bin, dir };
}

export function dropBuild(built) {
  if (built?.dir) rmSync(built.dir, { recursive: true, force: true });
}

export function driver(bin) {
  const child = spawn(bin, [], { stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr = (stderr + chunk).slice(-4000);
  });
  const waiting = [];
  createInterface({ input: child.stdout }).on('line', (line) => waiting.shift()?.answer(line));
  child.on('exit', (code, signal) => {
    for (const w of waiting.splice(0)) w.fail(Error(`deep-logic exited ${code ?? signal} before replying: ${stderr}`));
  });
  child.stdin.on('error', () => {});
  const call = (line) => new Promise((done, fail) => {
    const started = performance.now();
    waiting.push({
      answer: (text) => {
        const ms = performance.now() - started;
        let reply;
        try {
          reply = JSON.parse(text);
        } catch {
          reply = { ok: false, unparsed: text.slice(0, 1500) };
        }
        done({ reply, ms });
      },
      fail,
    });
    child.stdin.write(`${JSON.stringify(line)}\n`);
  });
  const stop = () => new Promise((done) => {
    if (child.exitCode !== null || child.signalCode !== null) return done();
    child.once('exit', () => done());
    child.stdin.end();
    child.kill();
  });
  return { call, stop };
}
