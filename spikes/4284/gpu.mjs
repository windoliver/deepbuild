import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HERE = new URL('.', import.meta.url).pathname;
const LOOK = JSON.parse(readFileSync(join(HERE, 'look.json'), 'utf8'));
export const FIXTURES = ['free_fall', 'projectile', 'bounce', 'slide'];
export const RATE = 120;
export const EVERY = 60;
const G_STEP = 43600;
const SLIDE_STEP = 17440;
const LAUNCH_STEP = 3771236;
const SLIDE_START = 2666667;
const UNITS = 64e6;
const HELD_AT = 1e9;
const HELD_SPEED = 1e8;
const DT = 1 / 120;

const step = (op, args = {}) => ({ op, args });
const cvt = (x, to) => step('convert@1', { x, to });

function starts(fixture, kind) {
  const int = kind === 'integer';
  const zero = step('const@1', { value: 0, type: int ? 'i32' : 'f32' });
  const off = int ? { ec: cvt('e', 'i32') } : { ecf: cvt('e', 'f32'), ec: step('mul@1', { a: 'ecf', b: 1e-6 }) };
  const at = (base) => step('add@1', { a: 'ec', b: base });
  const launch = step('const@1', { value: int ? LAUNCH_STEP : 7.071068, type: int ? 'i32' : 'f32' });
  const s = {
    free_fall: { sx: zero, sy: at(int ? 640000000 : 10), svx: zero, svy: zero },
    projectile: { sx: zero, sy: at(int ? 64000000 : 1), svx: launch, svy: launch },
    bounce: { sx: zero, sy: at(int ? 64000000 : 1), svx: zero, svy: zero },
    slide: { sx: at(0), sy: zero, svx: step('const@1', { value: int ? SLIDE_START : 5, type: int ? 'i32' : 'f32' }), svy: zero },
  }[fixture];
  return { ...off, ...s };
}

function moves(fixture, kind) {
  const int = kind === 'integer';
  const fall = int ? G_STEP : 9.81 / 120;
  const scaled = (v) => (int ? step('add@1', { a: v, b: 0 }) : step('mul@1', { a: v, b: DT }));
  if (fixture === 'slide') {
    return {
      vs: step('sub@1', { a: 'vx', b: int ? SLIDE_STEP : (0.4 * 9.81) / 120 }), nx: step('max@1', { a: 'vs', b: 0 }),
      dx: scaled('nx'), nx1: step('add@1', { a: 'x', b: 'dx' }), ny: step('add@1', { a: 'y', b: 0 }), nvx: step('add@1', { a: 'nx', b: 0 }), nvy: step('add@1', { a: 'vy', b: 0 }),
    };
  }
  const flight = {
    vy1: step('sub@1', { a: 'vy', b: fall }), dx: scaled('vx'), dy: scaled('vy1'),
    nx1: step('add@1', { a: 'x', b: 'dx' }), y1: step('add@1', { a: 'y', b: 'dy' }), nvx: step('add@1', { a: 'vx', b: 0 }),
  };
  if (fixture !== 'bounce') return { ...flight, ny: step('add@1', { a: 'y1', b: 0 }), nvy: step('add@1', { a: 'vy1', b: 0 }) };
  const back = int
    ? { up9: step('mul@1', { a: 'vy1', b: -9 }), kept: step('div@1', { a: 'up9', b: 10 }) }
    : { up: step('neg@1', { x: 'vy1' }), kept: step('mul@1', { a: 'up', b: 0.9 }) };
  return {
    ...flight, ...back,
    under: step('lt@1', { a: 'y1', b: 0 }), down: step('lt@1', { a: 'vy1', b: 0 }), hit: step('and@1', { a: 'under', b: 'down' }),
    ny: step('select@1', { f: 'y1', t: 0, cond: 'hit' }), nvy: step('select@1', { f: 'vy1', t: 'kept', cond: 'hit' }),
  };
}

function reads(kind) {
  const read = (i) => step('read@1', { buf: 'prev', i });
  if (kind !== 'integer') return { x: read('i0'), y: read('i1'), vx: read('i2'), vy: read('i3') };
  const kept = (v, bound) => step('clamp@1', { x: v, lo: -bound, hi: bound });
  return {
    rx: read('i0'), ry: read('i1'), rvx: read('i2'), rvy: read('i3'),
    x: kept('rx', HELD_AT), y: kept('ry', HELD_AT), vx: kept('rvx', HELD_SPEED), vy: kept('rvy', HELD_SPEED),
  };
}

export function operator(fixture, kind, copies) {
  const type = kind === 'integer' ? 'i32' : 'f32';
  const id = `${fixture}_${kind}`;
  const steps = {
    e: step('element@1'), i0: step('mul@1', { a: 'e', b: 4 }), i1: step('add@1', { a: 'i0', b: 1 }), i2: step('add@1', { a: 'i0', b: 2 }), i3: step('add@1', { a: 'i0', b: 3 }),
    ...reads(kind),
    first: step('eq@1', { a: 'k', b: 0 }),
    ...starts(fixture, kind), ...moves(fixture, kind),
    ox: step('select@1', { f: 'nx1', t: 'sx', cond: 'first' }), oy: step('select@1', { f: 'ny', t: 'sy', cond: 'first' }),
    ovx: step('select@1', { f: 'nvx', t: 'svx', cond: 'first' }), ovy: step('select@1', { f: 'nvy', t: 'svy', cond: 'first' }),
    w0: step('write@1', { buf: 'state', i: 'i0', v: 'ox' }), w1: step('write@1', { buf: 'state', i: 'i1', v: 'oy' }),
    w2: step('write@1', { buf: 'state', i: 'i2', v: 'ovx' }), w3: step('write@1', { buf: 'state', i: 'i3', v: 'ovy' }),
  };
  return {
    id, kind: 'compute', origin: 'composed', about: `The kit's ${fixture} in ${kind} steps, one copy an element.`,
    inputs: { prev: { type, count: 4 * copies, ...(kind === 'integer' ? {} : { range: [-1000, 1000] }), from: { storage: { op: id, output: 'state', step: 'previous' } } }, k: { type: 'u32', from: { time: 'step' } } },
    steps, outputs: { state: { storage: { type, count: 4 * copies }, carry: { every: EVERY, budget: 16 * 1024 * 1024 } } },
    elements: copies, workgroup: 64, stepped: { rate: RATE }, cost: { ns_per_element: 1 },
  };
}

export function sceneDoc(id, op) {
  const params = JSON.parse(JSON.stringify(op));
  delete params.id;
  delete params.kind;
  const items = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 7], target: [0, 0, 0], fov: 40 } },
    b0: { kind: 'mark.box@1', params: { size: [1, 1, 1], paint: { fill: { role: 'accent' } } }, at: { pos: [0, 0, 0] } },
    [op.id]: { kind: `gpu.${op.kind}@1`, params },
  };
  let n = 0;
  const withIds = Object.fromEntries(Object.entries(items).map(([key, item]) => [key, { id: key, name: key, order: `a${String(n++).padStart(3, '0')}`, layer: 'main', ...item }]));
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #4284 spike scene.`, size: [64, 64], camera: 'cam',
    transport: { span: '65s' }, requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:alpha', title: 'Main', order: 'a0' } }, items: withIds,
  };
}

export function run(bin, out, calls) {
  const r = spawnSync(bin, ['run'], { input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (r.status !== 0) throw Error(`deep-gpu run exited ${r.status} ${r.signal ?? ''}: ${(r.stderr ?? '').slice(-3000)}`);
  const answer = JSON.parse(r.stdout.split('\n').filter(Boolean)[0]);
  if (!answer.ok) throw Error(`deep-gpu refused the run: ${JSON.stringify(answer).slice(0, 2000)}`);
  return answer.replies;
}

const FNV_START = 0xcbf29ce484222325n;
const MASK = (1n << 64n) - 1n;
export function fnv(bytes) {
  let h = FNV_START;
  for (const b of bytes) {
    h ^= BigInt(b);
    h = (h * 0x100000001b3n) & MASK;
  }
  return h.toString(16).padStart(16, '0');
}

export function checks(bin, out, op) {
  const plain = run(bin, out, [{ call: 'check_operator', operator: op }])[0];
  const declared = run(bin, out, [{ call: 'check_operator', operator: { ...op, determinism: 'exact' } }])[0];
  return { class: plain.class, estimate_ns: plain.estimate_ns, outcome: plain.outcome, issues: plain.issues, declared_exact: { outcome: declared.outcome, issues: declared.issues } };
}

function frames(reply) {
  if (reply.code) throw Error(`view3d refused: ${JSON.stringify(reply).slice(0, 2000)}`);
  return reply.frames;
}

export function stateRun(bin, fixture, kind, copies, steps) {
  const out = mkdtempSync(join(tmpdir(), 'spike-4284-gpu-'));
  try {
    const op = operator(fixture, kind, copies);
    const doc = join(out, `${op.id}.json`);
    writeFileSync(doc, JSON.stringify(sceneDoc(`spike-4284-${op.id}`, op)));
    const key = `${op.id}.state`;
    const [reply] = run(bin, out, [{ call: 'view3d', look: LOOK, size: [64, 64], fps: RATE, doc, frames: steps + 1, capture: 'every', read: [key] }]);
    const rows = frames(reply).map((f) => {
      const file = f.read?.[key]?.file;
      const bytes = file ? readFileSync(join(out, `${file}.u32`)) : null;
      return { frame: f.frame, step: f.carried?.[key]?.step ?? null, bytes };
    });
    return rows;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

export function timedRun(bin, fixture, kind, copies, seconds) {
  const out = mkdtempSync(join(tmpdir(), 'spike-4284-gpu-'));
  try {
    const op = operator(fixture, kind, copies);
    const doc = join(out, `${op.id}.json`);
    writeFileSync(doc, JSON.stringify(sceneDoc(`spike-4284-${op.id}`, op)));
    const key = `${op.id}.state`;
    const [reply] = run(bin, out, [{ call: 'view3d', look: LOOK, size: [64, 64], fps: 1, doc, frames: seconds + 1, timings: true }]);
    const fs = frames(reply);
    const stepAt = (f) => f.carried?.[key]?.step;
    const timed = fs.slice(1);
    const wallMs = timed.reduce((sum, f) => sum + (f.wall_ms ?? NaN), 0);
    const stepped = stepAt(fs.at(-1)) - stepAt(fs[0]);
    return { steps: copies * stepped, seconds: wallMs / 1000, frames: fs.length, first_step: stepAt(fs[0]), last_step: stepAt(fs.at(-1)), wall_ms: timed.map((f) => f.wall_ms) };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

export function wordsOf(bytes, kind) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return kind === 'integer' ? Array.from(new Int32Array(buf)) : Array.from(new Float32Array(buf));
}

export function metres(words, kind) {
  return kind === 'integer' ? words.map((w) => w / UNITS) : words;
}

export function measure(fixture, series) {
  const [x0, y0] = series[0];
  if (fixture === 'free_fall') return y0 - series[120][1];
  if (fixture === 'slide') return series.at(-1)[0] - x0;
  if (fixture === 'projectile') {
    for (let k = 2; k < series.length; k++) {
      const [xa, ya] = series[k - 1];
      const [xb, yb] = series[k];
      if (ya >= y0 && yb < y0) return xa + ((xb - xa) * (ya - y0)) / (ya - yb) - x0;
    }
    return null;
  }
  let landed = series.findIndex(([, y], k) => k > 0 && y === 0);
  if (landed < 0) return null;
  let top = 0;
  for (let k = landed + 1; k < series.length; k++) {
    if (series[k][1] < series[k - 1][1]) break;
    top = Math.max(top, series[k][1]);
  }
  return top;
}
