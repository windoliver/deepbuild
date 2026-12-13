import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const BENCHMARK = new URL('../../../scripts/benchmark.mjs', import.meta.url).href;
const GALLERY = join(CHECKOUT, 'crates', 'deep-show', 'gallery');
export const HEADER = 27;
export const DOC = { rally: '01JB553B000000000000000001', army: '01JB553B000000000000000002', bare: '01JB553B000000000000000003', drawn: '01JB553B000000000000000004', undrawn: '01JB553B000000000000000005' };

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function showBinary() {
  const target = process.env.CARGO_TARGET_DIR || join(CHECKOUT, 'target');
  return join(target, 'release', 'deep-show');
}

export function evidenceStore(programs) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-553-redraft-')));
  for (const bytes of programs) {
    const sha = sha256(bytes);
    mkdirSync(join(dir, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(dir, sha.slice(0, 2), sha.slice(2)), bytes);
  }
  return { dir, drop: () => rmSync(dir, { recursive: true, force: true }) };
}

export function scenario(evidence, docs, calls) {
  return {
    evidence,
    sessions: { 'sess-553': { thread: 'thread-553', name: 'blind-553', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 }],
    panels: { main: { rect: [0, 0, 640, 360] } },
    docs: Object.fromEntries(docs.map((id) => [id, { panel: 'main' }])),
    calls,
  };
}

export const showCall = (id, document) => ({ call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: id, document, include: ['issues'] });

export function runShow(input) {
  const bin = showBinary();
  if (!existsSync(bin)) throw Error(`no release deep-show at ${bin}: run cargo build --locked --release -p deep-show --bin deep-show first`);
  const r = spawnSync(bin, ['run'], { input: `${JSON.stringify(input)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 900_000 }); // deadline: a deep-show run that hangs fails the test instead of holding the suite
  if (r.error) throw r.error;
  if (r.status !== 0) throw Error(`deep-show run exited ${r.status}: ${String(r.stderr).slice(-3000)}`);
  const answer = JSON.parse(r.stdout);
  if (!Array.isArray(answer.replies)) throw Error(`deep-show run answered no replies: ${r.stdout.slice(0, 2000)}`);
  return answer.replies;
}

export function presentedProblem(reply, what) {
  const errors = (Array.isArray(reply?.issues) ? reply.issues : []).filter((i) => i?.severity === 'error');
  return reply?.outcome === 'presented' && errors.length === 0 ? null : `${what} was not presented cleanly: ${JSON.stringify(reply).slice(0, 2000)}`;
}

export function rallyProgram() {
  return readFileSync(join(GALLERY, 'net-rally.wasm'));
}

export function rallyDoc(id, net) {
  const doc = JSON.parse(readFileSync(join(GALLERY, 'net-rally.json'), 'utf8'));
  const match = doc.items.match;
  return { ...doc, id, items: { ...doc.items, match: { ...match, params: { ...match.params, ...net } } } };
}

export function bareDoc(id) {
  const doc = JSON.parse(readFileSync(join(GALLERY, 'net-rally.json'), 'utf8'));
  const { match, ...items } = doc.items;
  const { net, ...modules } = doc.requires.modules;
  return { ...doc, id, items, requires: { ...doc.requires, modules } };
}

export function rallyPlays(steps) {
  const out = { 1: [], 2: [] };
  for (let g = 0; g + 3 < steps; g++) {
    if (g % 10 === 0) out[1].push({ step: g, control: 'paddle1', value: ((g / 10) % 21) - 10 });
    if (g % 40 === 0) out[1].push({ step: g, control: 'serve', value: 1 });
    if (g % 10 === 5) out[2].push({ step: g, control: 'paddle2', value: 10 - (((g - 5) / 10) % 21) });
    if (g % 40 === 25) out[2].push({ step: g, control: 'serve', value: 1 });
  }
  return out;
}

export const UNITS = 300;
export const ARMY_RATE = 20;
export const ARMY_FUEL = 10_000_000;
export const ARMY_STEPS = 2400;
const SLOT = 264;
const WRITES_AT = 4096;
const HEADING = WRITES_AT;
const SPREAD = HEADING + 16;
const UX = SPREAD + 8;
const UY = UX + 8 * UNITS;

const uleb = (n) => { const o = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
const sleb = (n) => {
  const o = [];
  let v = BigInt.asIntN(64, BigInt(n));
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    if ((v === 0n && !(b & 0x40)) || (v === -1n && (b & 0x40))) { o.push(b); return o; }
    o.push(b | 0x80);
  }
};
const f64 = (x) => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return [...b]; };
const name = (s) => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id, body) => [id, ...uleb(body.length), ...body];
const vec = (items) => [...uleb(items.length), ...items.flat()];
const op = {
  get: (l) => [0x20, ...uleb(l)], set: (l) => [0x21, ...uleb(l)], tee: (l) => [0x22, ...uleb(l)],
  i32: (n) => [0x41, ...sleb(n)], i64: (n) => [0x42, ...sleb(n)], f64: (x) => [0x44, ...f64(x)],
  load: (o) => [0x28, 0x02, ...uleb(o)], f64load: (o) => [0x2b, 0x03, ...uleb(o)], f64store: (o) => [0x39, 0x03, ...uleb(o)],
  block: [0x02, 0x40], loop: [0x03, 0x40], if: [0x04, 0x40], end: [0x0b], br: (d) => [0x0c, ...uleb(d)], brIf: (d) => [0x0d, ...uleb(d)],
  add: [0x6a], sub: [0x6b], shl: [0x74], and: [0x71], geU: [0x4f], i64remU: [0x82], i64eq: [0x51],
  fadd: [0xa0], fsub: [0xa1], fmul: [0xa2], fsqrt: [0x9f], fromU: [0xb8],
};
const code = (...parts) => parts.flat();
const each = (i, n, body) => code(op.i32(0), op.set(i), op.block, op.loop, op.get(i), op.i32(n), op.geU, op.brIf(1), body, op.get(i), op.i32(1), op.add, op.set(i), op.br(0), op.end, op.end);

export function armyProgram() {
  const init = each(1, UNITS, code(
    op.get(1), op.i32(3), op.shl, op.get(1), op.fromU, op.f64store(UX),
    op.get(1), op.i32(3), op.shl, op.get(1), op.i32(15), op.and, op.fromU, op.f64store(UY),
  ));
  const order = (c) => code(
    op.i32(c * SLOT), op.load(0), op.set(1),
    op.get(1), op.if,
    op.i32(0), op.get(1), op.i32(1), op.sub, op.i32(4), op.shl, op.f64load(c * SLOT + 16), op.f64store(HEADING + 8 * c),
    op.end,
  );
  const move = each(4, UNITS, code(
    op.get(4), op.i32(3), op.shl, op.set(6),
    op.get(4), op.i32(UNITS / 2), op.geU, op.i32(3), op.shl, op.f64load(HEADING), op.set(7),
    op.get(6), op.get(6), op.f64load(UX), op.get(7), op.f64(0.05), op.fmul, op.fadd, op.f64store(UX),
    op.get(6), op.get(6), op.f64load(UY), op.get(7), op.f64(0.02), op.fmul, op.fadd, op.f64store(UY),
  ));
  const pairs = each(4, UNITS, code(
    op.get(4), op.i32(3), op.shl, op.set(6),
    each(5, UNITS, code(
      op.get(5), op.i32(3), op.shl, op.set(2),
      op.get(6), op.f64load(UX), op.get(2), op.f64load(UX), op.fsub, op.tee(9), op.get(9), op.fmul,
      op.get(6), op.f64load(UY), op.get(2), op.f64load(UY), op.fsub, op.tee(7), op.get(7), op.fmul,
      op.fadd, op.fsqrt, op.get(8), op.fadd, op.set(8),
    )),
  ));
  const busiest = code(
    op.get(0), op.i64(ARMY_RATE), op.i64remU, op.i64(ARMY_RATE - 1), op.i64eq, op.if,
    op.f64(0), op.set(8), pairs, op.i32(0), op.get(8), op.f64store(SPREAD),
    op.end,
  );
  const step = code(order(0), order(1), move, busiest);
  const body = (locals, b) => { const f = [...locals, ...b, 0x0b]; return [...uleb(f.length), ...f]; };
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...op.i32(0), 0x0b], [0x7f, 0x00, ...op.i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body([0x01, 0x01, 0x7f], init), body([0x02, 0x06, 0x7f, 0x03, 0x7c], step)])),
  ]);
}

export function armyDoc(id, program) {
  const sha = sha256(program);
  const slider = (label) => ({ kind: 'slider', class: 'document', label, role: 'slider', range: [-1, 1], default: 0, increment: 0.5 });
  return {
    format: 1, profile: 'figure', id, title: 'A 300-unit lockstep piece', description: 'Two players order 300 units at a 20 Hz match step; one step in every 20 measures every pair of units.',
    size: [400, 240], seed: 553, camera: 'cam', transport: { span: '60s', frame_rate: [60, 1] },
    requires: { modules: { input: '^1', logic: '^1', net: '^1' } },
    controls: { order1: slider("Player 1's order"), order2: slider("Player 2's order") },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [200, 120, 0], view_width: 400 } },
      match: { id: 'match', kind: 'net@1', name: 'Match', order: 'a1', params: { relay: 'https://relay.example', players: 2, step_rate: ARMY_RATE, delay: 4, window: 0, hash_every: 60, timeout: 5 } },
      army: { id: 'army', kind: 'logic@1', name: 'Army', order: 'a2', params: {
        program: sha, step_rate: ARMY_RATE, reads: ['order1', 'order2'], budget: { fuel: ARMY_FUEL },
        writes: { heading: { type: 'f64', count: 2 }, spread: { type: 'f64' }, ux: { type: 'f64', count: UNITS }, uy: { type: 'f64', count: UNITS } },
      } },
    },
    assets: { army_program: { sha256: sha, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: "The #553 blind redraft's 300-unit piece." } } },
  };
}

export function armyPlays(steps) {
  const values = [-1, -0.5, 0, 0.5, 1];
  const out = { 1: [], 2: [] };
  for (let g = 0; g + 5 < steps; g++) {
    for (const p of [1, 2]) if (g % 10 === 5 * (p - 1)) out[p].push({ step: g, control: `order${p}`, value: values[(g / 10 + p) % values.length | 0] });
  }
  return out;
}

export function frameSteps(hex) {
  const b = Buffer.from(hex, 'hex');
  if (b.length < HEADER) return { total: b.length, lengths: [], end: -1 };
  const count = b.readUInt16LE(25);
  const lengths = [];
  let at = HEADER;
  for (let i = 0; i < count && at + 2 <= b.length; i++) {
    const len = b.readUInt16LE(at);
    lengths.push(len);
    at += 2 + len;
  }
  return { total: b.length, lengths, end: at };
}

export function messagesOf(relay, what) {
  const rows = Array.isArray(relay?.log) ? relay.log : [];
  const problems = [];
  const messages = [];
  for (const [r, row] of rows.entries()) {
    if (typeof row?.bytes !== 'string') { problems.push(`${what}: relay log row ${r} holds no frame bytes`); continue; }
    const f = frameSteps(row.bytes);
    const decoded = Array.isArray(row.messages) ? row.messages : [];
    if (f.end !== f.total) problems.push(`${what}: relay log row ${r}: ${f.total} bytes, yet its header and ${f.lengths.length} steps end at ${f.end}`);
    if (decoded.length !== f.lengths.length) problems.push(`${what}: relay log row ${r} carries ${f.lengths.length} steps but its log reads back ${decoded.length} messages`);
    for (const [i, m] of decoded.entries()) messages.push({ row: r, count: f.lengths.length, frameBytes: f.total, bytes: f.lengths[i], player: m.player, step: m.step, entries: Array.isArray(m.entries) ? m.entries : [], hashed: m.hash != null });
  }
  return { rows: rows.length, messages, problems };
}

export const isDraw = (e) => Array.isArray(e) && (e[0] === 'draw.commit' || e[0] === 'draw.reveal');
