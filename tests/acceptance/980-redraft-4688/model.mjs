import { createHash } from 'node:crypto';

export const ID = '#980.238de3e1';
export const INTERFACE = 'process@1';
export const ITEM = 'model';
export const RATE = 60;
export const TICK = 1 / 60;
export const LINES = 10;
export const PERIOD = 60;
export const IN_SYSTEM = 12_000;
export const LIVE = LINES * (IN_SYSTEM / PERIOD);
export const ROWS = 2048;
export const RING = 64;
export const WINDOW = 3600;
export const WARMUP = 0;
export const CAPACITY = 64;
export const BELT = { length: 10, speed: 0.5, spacing: 0.4, ticks: 1200 };
export const WARM = 3720;
export const WARM_TICKS = 60;
export const LIMIT_MS = 0.3;
export const STATE_AT = 1 << 20;
export const WRITES_AT = 4096;
export const DATA_AT = 196_608;
export const PAGES = 32;
export const FUEL = 10_000_000;

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function holds(line) {
  const a = 3601 + 6 * line;
  const b = 3602;
  const c = IN_SYSTEM - a - b - BELT.ticks;
  return { a, b, belt: BELT.ticks, c };
}

export function builders() {
  const calls = [];
  let stations = 0;
  let resources = 0;
  const station = (op, args, line, role) => { calls.push({ op, args, line, role, want: stations }); stations += 1; return stations - 1; };
  const resource = (line, role) => { calls.push({ op: 'resource', args: { capacity: CAPACITY }, line, role, want: resources }); resources += 1; return resources - 1; };
  for (let line = 0; line < LINES; line++) {
    const h = holds(line);
    const sink = station('sink', {}, line, 'sink');
    const rc = resource(line, 'c');
    const reqC = station('request', { r: rc, hold: h.c, to: sink }, line, 'c');
    const q4 = station('queue', { to: reqC }, line, 'q4');
    const belt = station('conveyor', { to: q4 }, line, 'belt');
    const q3 = station('queue', { to: belt }, line, 'q3');
    const rb = resource(line, 'b');
    const reqB = station('request', { r: rb, hold: h.b, to: q3 }, line, 'b');
    const q2 = station('queue', { to: reqB }, line, 'q2');
    const ra = resource(line, 'a');
    const reqA = station('request', { r: ra, hold: h.a, to: q2 }, line, 'a');
    const q1 = station('queue', { to: reqA }, line, 'q1');
    station('source', { to: q1 }, line, 'source');
  }
  return { calls, stations, resources };
}

export function writesOf(stations, resources, built) {
  const n1 = stations + 1;
  const list = [
    ['kind', 'i32', ROWS], ['gen', 'i32', ROWS], ['at', 'i32', ROWS], ['batch', 'i32', ROWS], ['holds', 'i32', ROWS], ['rank', 'i32', ROWS],
    ['made', 'f64', ROWS], ['d', 'f64', ROWS], ['made_n', 'i32', 1], ['out_n', 'i32', 1], ['count', 'i32', n1], ['left', 'i32', n1],
    ['area', 'f64', n1], ['dwell', 'f64', n1], ['busy', 'i32', resources], ['cap', 'i32', resources], ['busy_area', 'f64', resources],
    ['thru', 'f64', n1], ['mean', 'f64', n1], ['p90', 'f64', n1], ['wip', 'f64', n1], ['clock', 'f64', 3], ['rec_n', 'i32', 1],
    ['rec_t', 'f64', RING], ['rec_w', 'f64', RING], ['built', 'i32', built],
  ];
  const writes = {};
  const offsets = {};
  let at = 0;
  for (const [name, type, count] of list) {
    writes[name] = { type, count };
    offsets[name] = at;
    at = (at + (type === 'f64' ? 8 : 4) * count + 7) & ~7;
  }
  return { writes, offsets, size: at };
}

const uleb = (value) => {
  const out = [];
  let n = value;
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    out.push(b);
  } while (n > 0);
  return out;
};
const sleb = (value) => {
  const out = [];
  let v = BigInt(value);
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    const done = (v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0);
    out.push(done ? b : b | 0x80);
    if (done) return out;
  }
};
const leb5 = (n) => [(n & 0x7f) | 0x80, ((n >>> 7) & 0x7f) | 0x80, ((n >>> 14) & 0x7f) | 0x80, ((n >>> 21) & 0x7f) | 0x80, (n >>> 28) & 0x7f];
const text = (s) => { const b = Buffer.from(s, 'utf8'); return [...uleb(b.length), ...b]; };
const section = (id, body) => [id, ...uleb(body.length), ...body];
const f64 = (x) => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return [...b]; };
const VALTYPE = { i32: 0x7f, i64: 0x7e, f32: 0x7d, f64: 0x7c };

class Body {
  constructor() { this.bytes = [0x00]; this.calls = []; }
  i32(v) { this.bytes.push(0x41, ...sleb(v)); return this; }
  i64(v) { this.bytes.push(0x42, ...sleb(v)); return this; }
  f64(x) { this.bytes.push(0x44, ...f64(x)); return this; }
  local(i) { this.bytes.push(0x20, ...uleb(i)); return this; }
  storeI32(off) { this.bytes.push(0x36, 2, ...uleb(off)); return this; }
  storeI64(off) { this.bytes.push(0x37, 3, ...uleb(off)); return this; }
  storeF64(off) { this.bytes.push(0x39, 3, ...uleb(off)); return this; }
  call(fn) { this.bytes.push(0x10); this.calls.push({ at: this.bytes.length, fn }); this.bytes.push(...leb5(fn)); return this; }
  op(...codes) { this.bytes.push(...codes); return this; }
  end() { this.bytes.push(0x0b); return this; }
}

export function driver(exports) {
  const { calls, stations, resources } = builders();
  const { offsets, size } = writesOf(stations, resources, calls.length);
  if (WRITES_AT + size > DATA_AT) throw Error(`the write region ends at ${WRITES_AT + size}, past the data at ${DATA_AT}`);
  const names = ['sink', 'resource', 'request', 'queue', 'conveyor', 'source', 'stats'];
  const sig = (name) => {
    const e = exports.find((x) => x.name === name);
    if (!e) throw Error(`${INTERFACE} exports no ${name}`);
    return { params: e.params, results: e.results };
  };
  const types = [];
  const typeOf = (params, results) => {
    const key = `${params.join(',')}>${results.join(',')}`;
    let i = types.findIndex((t) => t.key === key);
    if (i < 0) { types.push({ key, params, results }); i = types.length - 1; }
    return i;
  };
  const imports = names.map((name) => ({ name, type: typeOf(sig(name).params, sig(name).results) }));
  const fn = Object.fromEntries(names.map((name, i) => [name, i]));
  const stepType = typeOf(['i64'], []);

  const init = new Body();
  init.i32(STATE_AT).f64(TICK).storeF64(0);
  init.i32(STATE_AT).local(0).storeI64(8);
  init.i32(STATE_AT).i32(ROWS).storeI32(16);
  init.i32(STATE_AT).i32(1).storeI32(20);
  init.i32(STATE_AT).i32(RING).storeI32(24);
  init.i32(STATE_AT).f64(WINDOW).storeF64(32);
  init.i32(STATE_AT).f64(WARMUP).storeF64(40);
  calls.forEach((c, i) => {
    init.i32(WRITES_AT + offsets.built + 4 * i).i32(STATE_AT);
    if (c.op === 'sink') init.call(fn.sink);
    else if (c.op === 'resource') init.i32(c.args.capacity).call(fn.resource);
    else if (c.op === 'request') init.i32(c.args.r).i32(1).f64(c.args.hold * TICK).f64(0).i32(c.args.to).call(fn.request);
    else if (c.op === 'queue') init.i32(0).i32(-1).i32(c.args.to).call(fn.queue);
    else if (c.op === 'conveyor') init.f64(BELT.length).f64(BELT.speed).f64(BELT.spacing).i32(c.args.to).call(fn.conveyor);
    else init.i32(0).f64(PERIOD * TICK).f64(0).i32(-1).f64(-1).i32(c.args.to).call(fn.source);
    init.storeI32(0);
  });
  init.end();

  const step = new Body();
  step.i32(STATE_AT).i32(WARM_TICKS).i32(1).local(0).i64(WARM).op(0x53, 0x1b).i32(WRITES_AT).call(fn.stats).end();

  const typeSection = [...uleb(types.length), ...types.flatMap((t) => [0x60, ...uleb(t.params.length), ...t.params.map((p) => VALTYPE[p]), ...uleb(t.results.length), ...t.results.map((r) => VALTYPE[r])])];
  const importSection = [
    ...uleb(imports.length + 1),
    ...text('env'), ...text('__linear_memory'), 0x02, 0x01, ...uleb(PAGES), ...uleb(PAGES),
    ...imports.flatMap((im) => [...text(`lib:${INTERFACE}`), ...text(im.name), 0x00, ...uleb(im.type)]),
  ];
  const functionSection = [...uleb(2), ...uleb(stepType), ...uleb(stepType)];
  const globalSection = [...uleb(2), 0x7f, 0x00, 0x41, ...sleb(0), 0x0b, 0x7f, 0x00, 0x41, ...sleb(WRITES_AT), 0x0b];
  const exportSection = [
    ...uleb(4),
    ...text('init'), 0x00, ...uleb(imports.length), ...text('step'), 0x00, ...uleb(imports.length + 1),
    ...text('reads_at'), 0x03, ...uleb(0), ...text('writes_at'), 0x03, ...uleb(1),
  ];
  const code = [...uleb(2)];
  const relocs = [];
  for (const body of [init, step]) {
    code.push(...uleb(body.bytes.length));
    const base = code.length;
    for (const c of body.calls) relocs.push({ offset: base + c.at, symbol: c.fn });
    code.push(...body.bytes);
  }
  const dataSection = [...uleb(1), 0x00, 0x41, ...sleb(DATA_AT), 0x0b, ...uleb(1), 0x00];
  const symbols = [...uleb(imports.length), ...imports.flatMap((_, i) => [0x00, ...uleb(0x10), ...uleb(i)])];
  const linking = [...text('linking'), ...uleb(2), 0x08, ...uleb(symbols.length), ...symbols];
  const reloc = [...text('reloc.CODE'), ...uleb(5), ...uleb(relocs.length), ...relocs.flatMap((r) => [0x00, ...uleb(r.offset), ...uleb(r.symbol)])];
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, typeSection), ...section(2, importSection), ...section(3, functionSection), ...section(6, globalSection),
    ...section(7, exportSection), ...section(10, code), ...section(11, dataSection), ...section(0, linking), ...section(0, reloc),
  ]);
  return { bytes, sha: sha256(bytes), calls, stations, resources };
}

export function piece(program, lib, writes) {
  return {
    seed: 980,
    items: {
      [ITEM]: {
        kind: 'logic@1',
        params: {
          program: program.sha, step_rate: RATE, writes, process: { kinds: ['case'] }, budget: { fuel: FUEL },
          links: [{ name: lib.name, asset: lib.asset }],
        },
      },
    },
    assets: { [program.sha]: program.bytes.toString('base64'), [lib.asset]: lib.b64 },
  };
}

export function tickAfter(step) {
  return step < WARM ? WARM_TICKS * (step + 1) - 1 : WARM_TICKS * WARM + (step - WARM);
}

export function expectedAt(t, calls, stations) {
  const count = new Array(stations).fill(0);
  const where = (line, role) => calls.find((c) => c.line === line && c.role === role && c.op !== 'resource').want;
  for (let line = 0; line < LINES; line++) {
    const h = holds(line);
    const stages = [['a', h.a], ['b', h.b], ['belt', h.belt], ['c', h.c]].map(([role, span]) => [where(line, role), span]);
    for (let j = Math.max(0, Math.floor((t - IN_SYSTEM) / PERIOD)); PERIOD * j <= t; j++) {
      let enter = PERIOD * j;
      for (const [s, span] of stages) {
        if (enter <= t && t < enter + span) count[s] += 1;
        enter += span;
      }
    }
  }
  return count;
}
