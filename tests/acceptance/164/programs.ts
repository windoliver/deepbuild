import { createHash } from 'node:crypto';
import { JudgeDefect } from './judges.ts';

export interface Program { name: string; bytes: Uint8Array; sha: string }

const uleb = (value: number): number[] => {
  const out: number[] = [];
  let n = value >>> 0;
  do { const b = n & 0x7f; n >>>= 7; out.push(n ? b | 0x80 : b); } while (n);
  return out;
};
const sleb = (value: number): number[] => {
  const out: number[] = [];
  let n = value | 0;
  for (;;) {
    const b = n & 0x7f;
    n >>= 7;
    if ((n === 0 && (b & 0x40) === 0) || (n === -1 && (b & 0x40) !== 0)) { out.push(b); return out; }
    out.push(b | 0x80);
  }
};
const f64le = (x: number): number[] => [...new Uint8Array(new Float64Array([x]).buffer)];
const text = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'ascii')];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];

const op = {
  i32: (n: number): number[] => [0x41, ...sleb(n)],
  f64: (x: number): number[] => [0x44, ...f64le(x)],
  load: (at: number): number[] => [0x28, 2, ...uleb(at)],
  loadAt: [0x28, 2, 0],
  store: (at: number): number[] => [0x36, 2, ...uleb(at)],
  loadF64At: (offset: number): number[] => [0x2b, 3, ...uleb(offset)],
  storeF64: (at: number): number[] => [0x39, 3, ...uleb(at)],
  get: (local: number): number[] => [0x20, local],
  set: (local: number): number[] => [0x21, local],
  add: [0x6a], mul: [0x6c], and: [0x71], eq: [0x46], ne: [0x47], ltU: [0x49], ltS: [0x48], eqz: [0x45], gtF64: [0x64], wrap: [0xa7],
  if: [0x04, 0x40], else: [0x05], end: [0x0b], block: [0x02, 0x40], loop: [0x03, 0x40], br: (depth: number): number[] => [0x0c, depth], brIf: (depth: number): number[] => [0x0d, depth],
};
const seq = (...parts: number[][]): number[] => parts.flat();

export const READS_AT = 0;
export const WRITES_AT = 4096;
export const FIRES_AT = 4352;
export const ROW_BYTES = 64;
export const ROWS_MAX = 16;
export const LIST_BYTES = 8 + ROWS_MAX * ROW_BYTES;
export const HIT_KIND = 2;
export const ROW = { step: 0, kind: 4, a: 8, b: 12, point: 16, speed: 40, impulse: 48 } as const;
export const LANDING_SPEED = 1;

function moduleOf(name: string, globals: Record<string, number>, locals: number, step: number[]): Program {
  const names = Object.keys(globals);
  const bytes = new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 1, 0x7e, 0]])),
    ...section(3, vec([[0], [0]])),
    ...section(5, vec([[0x01, 1, 1]])),
    ...section(6, vec(names.map((g) => [0x7f, 0x00, ...op.i32(globals[g]!), 0x0b]))),
    ...section(7, vec([[...text('memory'), 2, 0], ...names.map((g, i) => [...text(g), 3, i]), [...text('init'), 0, 0], [...text('step'), 0, 1]])),
    ...section(10, vec([[2, 0, 0x0b], ((): number[] => { const body = [...vec(locals ? [[locals, 0x7f]] : []), ...step, 0x0b]; return [...uleb(body.length), ...body]; })()])),
  ]);
  return { name, bytes, sha: createHash('sha256').update(bytes).digest('hex') };
}

const [I, M, BASE, N] = [1, 2, 3, 4];
const eachLanding = (onLanding: number[]): number[] => seq(
  op.i32(READS_AT), op.loadAt, op.set(M), op.i32(0), op.set(I),
  op.block, op.loop,
  op.get(I), op.get(M), op.ltU, op.eqz, op.brIf(1),
  op.get(I), op.i32(ROW_BYTES), op.mul, op.i32(READS_AT + 8), op.add, op.set(BASE),
  op.get(BASE), [0x28, 2, ROW.kind], op.i32(HIT_KIND), op.eq,
  op.if,
  op.get(BASE), op.loadF64At(ROW.speed), op.f64(LANDING_SPEED), op.gtF64,
  op.if, onLanding, op.end,
  op.end,
  op.get(I), op.i32(1), op.add, op.set(I), op.br(0),
  op.end, op.end,
);

export const REFEREE = { count: WRITES_AT, presses: WRITES_AT + 8, kick: FIRES_AT, lob: FIRES_AT + 12, fire: READS_AT + LIST_BYTES } as const;
export function refereeProgram(): Program {
  const step = seq(
    op.i32(REFEREE.fire), op.loadAt,
    op.if,
    op.i32(REFEREE.presses), op.loadAt, op.set(N),
    op.get(N), op.i32(1), op.and,
    op.if, op.i32(REFEREE.lob), op.i32(1), op.store(0), op.else, op.i32(REFEREE.kick), op.i32(1), op.store(0), op.end,
    op.i32(REFEREE.presses), op.get(N), op.i32(1), op.add, op.store(0),
    op.end,
    eachLanding(seq(op.i32(REFEREE.count), op.i32(REFEREE.count), op.loadAt, op.i32(1), op.add, op.store(0))),
  );
  return moduleOf('referee_164', { reads_at: READS_AT, writes_at: WRITES_AT, fires_at: FIRES_AT }, 4, step);
}

export const RELAUNCHER = { rounds: WRITES_AT, done: WRITES_AT + 8, due: WRITES_AT + 16, relaunch: FIRES_AT, landings: 3 } as const;
export function relauncherProgram(delaySteps: number): Program {
  const landed = seq(
    op.i32(RELAUNCHER.rounds), op.i32(RELAUNCHER.rounds), op.loadAt, op.i32(1), op.add, op.store(0),
    op.i32(RELAUNCHER.rounds), op.loadAt, op.i32(RELAUNCHER.landings), op.ltS,
    op.if, op.i32(RELAUNCHER.due), op.get(0), op.wrap, op.i32(delaySteps), op.add, op.store(0),
    op.else, op.i32(RELAUNCHER.done), op.i32(1), op.store(0), op.end,
  );
  const step = seq(
    eachLanding(landed),
    op.i32(RELAUNCHER.due), op.loadAt, op.set(N),
    op.get(N), op.i32(0), op.ne, op.get(N), op.get(0), op.wrap, op.eq, op.and,
    op.if, op.i32(RELAUNCHER.relaunch), op.i32(1), op.store(0), op.i32(RELAUNCHER.due), op.i32(0), op.store(0), op.end,
  );
  return moduleOf(`relauncher_164_${delaySteps}`, { reads_at: READS_AT, writes_at: WRITES_AT, fires_at: FIRES_AT }, 4, step);
}

interface Running { memory: DataView; step: (k: number) => void }
function run(p: Program): Running {
  const instance = new WebAssembly.Instance(new WebAssembly.Module(p.bytes as BufferSource), {});
  const exported = instance.exports as { memory: WebAssembly.Memory; step: (k: bigint) => void; init: (seed: bigint) => void; reads_at: WebAssembly.Global; writes_at: WebAssembly.Global; fires_at: WebAssembly.Global };
  if (exported.reads_at.value !== READS_AT || exported.writes_at.value !== WRITES_AT || exported.fires_at.value !== FIRES_AT) throw new JudgeDefect(`${p.name} exports another layout`);
  exported.init(0n);
  return { memory: new DataView(exported.memory.buffer), step: (k) => exported.step(BigInt(k)) };
}
function fill(m: DataView, rows: readonly { kind: number; speed: number }[], presses: number): void {
  for (let i = 0; i < LIST_BYTES + 16; i++) m.setUint8(READS_AT + i, 0);
  m.setUint32(READS_AT, rows.length, true);
  rows.forEach((r, i) => { m.setUint32(READS_AT + 8 + ROW_BYTES * i + ROW.kind, r.kind, true); m.setFloat64(READS_AT + 8 + ROW_BYTES * i + ROW.speed, r.speed, true); });
  m.setUint32(REFEREE.fire, presses, true);
}
const clearFires = (m: DataView): void => { for (let i = 0; i < 32; i++) m.setUint8(FIRES_AT + i, 0); };
export function programsBehaveOnPlantedRegions(): void {
  const must = (ok: boolean, what: string): void => { if (!ok) throw new JudgeDefect(`a program misreads a planted region: ${what}`); };
  const ref = run(refereeProgram());
  const landing = { kind: HIT_KIND, speed: 7.07 };
  fill(ref.memory, [], 1); clearFires(ref.memory); ref.step(1);
  must(ref.memory.getInt32(REFEREE.kick, true) === 1 && ref.memory.getInt32(REFEREE.lob, true) === 0 && ref.memory.getInt32(REFEREE.presses, true) === 1, 'the referee fires kick on its first press');
  fill(ref.memory, [{ kind: 0, speed: 9 }, landing, { kind: HIT_KIND, speed: 0.2 }], 0); clearFires(ref.memory); ref.step(2);
  must(ref.memory.getInt32(REFEREE.count, true) === 1 && ref.memory.getInt32(REFEREE.kick, true) === 0, 'the referee counts the one hit faster than 1 m/s and fires nothing without a press');
  fill(ref.memory, [landing, landing], 2); clearFires(ref.memory); ref.step(3);
  must(ref.memory.getInt32(REFEREE.count, true) === 3 && ref.memory.getInt32(REFEREE.lob, true) === 1 && ref.memory.getInt32(REFEREE.kick, true) === 0, 'the referee fires lob on its second press and counts both landings');
  const again = run(relauncherProgram(25));
  const at = (k: number, rows: { kind: number; speed: number }[]): number => { fill(again.memory, rows, 0); clearFires(again.memory); again.step(k); return again.memory.getInt32(RELAUNCHER.relaunch, true); };
  must(at(10, []) === 0 && again.memory.getInt32(RELAUNCHER.rounds, true) === 0, 'the relauncher does nothing before a landing');
  must(at(100, [landing]) === 0 && again.memory.getInt32(RELAUNCHER.rounds, true) === 1 && again.memory.getInt32(RELAUNCHER.due, true) === 125, 'the relauncher counts round 1 and sets its relaunch 25 steps on');
  must(at(124, []) === 0 && at(125, []) === 1 && at(126, []) === 0, 'the relauncher fires once, at the step it set');
  must(at(200, [landing]) === 0 && again.memory.getInt32(RELAUNCHER.rounds, true) === 2 && at(225, []) === 1, 'the relauncher relaunches after the second landing');
  must(at(300, [landing]) === 0 && again.memory.getInt32(RELAUNCHER.rounds, true) === 3 && again.memory.getInt32(RELAUNCHER.done, true) === 1 && again.memory.getInt32(RELAUNCHER.due, true) === 0, 'the relauncher sets done at the third landing and sets no relaunch');
  must(Array.from({ length: 60 }, (_, i) => at(301 + i, [])).every((f) => f === 0), 'the relauncher fires nothing after done');
}
