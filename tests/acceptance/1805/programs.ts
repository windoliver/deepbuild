import { createHash } from 'node:crypto';
import type { Program } from '../190/helpers.ts';
import { assemble } from '../416/interfaces/wat.ts';
import type { V3 } from './sight.ts';

export const PAGES = 256, MEMORY_MIB = 16;
export const WRITES_AT = 65_536, DATA_AT = 1 << 20, RECORDS_AT = 2 << 20, SERVICES_AT = 3 << 20, ASSETS_AT = 4 << 20, STATE_AT = 8 << 20;
export const BOARDS_AT = RECORDS_AT + 4096;
export const BOARD_BYTES = 256;
export const AGENT_BYTES = 48, TARGET_BYTES = 24, FORM_BYTES = 40, REQUEST_BYTES = 160, ASK_BYTES = 304, CLAIM_ASK_BYTES = 8;

export const SIG = {
  bt_init: '(param i32 i32 i32 i32) (result i32)',
  bt_step: '(param i32 i32 i32) (result i32)',
  sense_init: '(param i32 i32 i32 i32 i32 i32) (result i32)',
  sense_step: '(param i32 i32 i32 i32 i32 i32) (result i32)',
  sense_seen: '(param i32 i32 i32) (result i32)',
  sense_memory: '(param i32 i32 i32 i32) (result i32)',
  sense_heard: '(param i32 i32 i32) (result i32)',
  pick: '(param i32 i32 i32 i32) (result i32)',
  claim_init: '(param i32 i32 i32) (result i32)',
  claim_step: '(param i32 i32 i32 i32 i32) (result i32)',
} as const;
export type Export = keyof typeof SIG;
export const exportsOf = (names: Export[]): { name: string; params: string[]; results: string[] }[] => names.map((name) => {
  const [, params, results] = /^\(param ([^)]*)\) \(result ([^)]*)\)$/.exec(SIG[name])!;
  return { name, params: params!.split(' '), results: results!.split(' ') };
});
export const BT_EXPORTS: Export[] = ['bt_init', 'bt_step'];
export const SENSE_EXPORTS: Export[] = ['sense_init', 'sense_step', 'sense_seen', 'sense_memory', 'sense_heard'];

export type WriteType = 'i32' | 'f64' | 'vec3';
export type Writes = Record<string, { type: WriteType; count?: number }>;
export type Offsets = Record<string, number>;

const i32 = (x: number): string => `(i32.const ${x | 0})`;
const dataText = (b: Buffer): string => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
const nameOf = (kind: string, module: string, text: string): string =>
  `b1805_${kind}_${module.replace(/[^a-z0-9]/gi, '_')}_${createHash('sha256').update(text).digest('hex').slice(0, 12)}`;

export function assetAddresses(lengths: number[]): number[] {
  const out: number[] = [];
  let at = ASSETS_AT;
  for (const n of lengths) { out.push(at + 4); at += 4 + n; }
  return out;
}

function head(module: string, uses: Export[], services: boolean): string {
  return `(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
${uses.map((n) => `  (import "${module}" "${n}" (func $${n} ${SIG[n]}))`).join('\n')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))${services ? `
  (global (export "services_at") i32 (i32.const ${SERVICES_AT}))` : ''}`;
}
const program = (kind: string, module: string, text: string): Program => assemble(nameOf(kind, module, text), text, 'program');

export const layoutProbe = (): Program => assemble('b1805_layout_probe', `
(module
  (memory (export "memory") ${PAGES} ${PAGES})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param i64))
  (func (export "step") (param i64)))`);

export const ANSWER = { running: 0, success: 1, failure: 2, hashed: 3 } as const;
export interface FlagEvent { step: number; flag: number; value: number }
export interface TreeDrive { agents: number; rate: number; treeLength: number; events: FlagEvent[]; hashedFlags: number; answers: number[]; constants?: Record<string, Buffer> }
export const treeWrites = (agents: number, extra: Writes = {}): Writes => ({ leaf: { type: 'i32', count: agents }, ret: { type: 'i32' }, ...extra });

export function treeProgram(d: TreeDrive, module: string, at: Offsets): Program {
  const [tree] = assetAddresses([d.treeLength]);
  const modes = Buffer.alloc(128);
  d.answers.forEach((m, j) => modes.writeInt32LE(m, 4 * j));
  const events = Buffer.alloc(12 * Math.max(1, d.events.length));
  d.events.forEach((e, i) => { events.writeInt32LE(e.step, 12 * i); events.writeInt32LE(e.flag, 12 * i + 4); events.writeInt32LE(e.value, 12 * i + 8); });
  const MODES = DATA_AT, EVENTS = DATA_AT + 128, SEED = RECORDS_AT;
  const W = (n: string): number => WRITES_AT + at[n]!;
  let constAt = EVENTS + events.length;
  const copies = Object.entries(d.constants ?? {}).map(([name, bytes]) => {
    const line = `
    (memory.copy ${i32(W(name))} ${i32(constAt)} ${i32(bytes.length)})`;
    constAt += bytes.length;
    return line;
  }).join('');
  const text = `${head(module, BT_EXPORTS, false)}
  (func $mix (param $x i32) (result i32)
    (local.set $x (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 16))))
    (local.set $x (i32.mul (local.get $x) (i32.const 0x7feb352d)))
    (local.set $x (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 15))))
    (local.set $x (i32.mul (local.get $x) (i32.const 0x846ca68b)))
    (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 16))))
  (func $h (param $a i32) (param $k i32) (param $j i32) (result i32)
    (call $mix (i32.xor (i32.xor (i32.load ${i32(SEED)}) (i32.mul (local.get $a) (i32.const 0x9e3779b1)))
      (i32.xor (i32.mul (local.get $k) (i32.const 0x85ebca77)) (i32.mul (local.get $j) (i32.const 0xc2b2ae3d))))))
  (func (export "init") (param $seed i64)
    (i32.store ${i32(SEED)} (i32.wrap_i64 (local.get $seed)))${copies}
    (i32.store ${i32(W('ret'))} (call $bt_init ${i32(STATE_AT)} ${i32(tree!)} ${i32(d.agents)} ${i32(d.rate)})))
  (func (export "step") (param $k64 i64) (local $k i32) (local $a i32) (local $j i32) (local $e i32) (local $b i32) (local $m i32) (local $v i32) (local $ev i32)
    (local.set $k (i32.wrap_i64 (local.get $k64)))
    (block $evdone (loop $evs
      (br_if $evdone (i32.ge_u (local.get $e) ${i32(d.events.length)}))
      (local.set $ev (i32.add ${i32(EVENTS)} (i32.mul (local.get $e) (i32.const 12))))
      (if (i32.eq (i32.load (local.get $ev)) (local.get $k)) (then
        (local.set $a (i32.const 0))
        (loop $each
          (i32.store (i32.add (i32.add ${i32(BOARDS_AT)} (i32.mul (local.get $a) ${i32(BOARD_BYTES)})) (i32.shl (i32.load offset=4 (local.get $ev)) (i32.const 2))) (i32.load offset=8 (local.get $ev)))
          (local.set $a (i32.add (local.get $a) (i32.const 1)))
          (br_if $each (i32.lt_u (local.get $a) ${i32(d.agents)})))))
      (local.set $e (i32.add (local.get $e) (i32.const 1)))
      (br $evs)))
    (local.set $a (i32.const 0))
    (loop $agents
      (local.set $b (i32.add ${i32(BOARDS_AT)} (i32.mul (local.get $a) ${i32(BOARD_BYTES)})))
      (local.set $j (i32.const 0))
      (loop $flags
        (if (i32.and ${i32(d.hashedFlags)} (i32.shl (i32.const 1) (local.get $j))) (then
          (i32.store (i32.add (local.get $b) (i32.shl (local.get $j) (i32.const 2))) (i32.and (call $h (local.get $a) (local.get $k) (local.get $j)) (i32.const 1)))))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br_if $flags (i32.lt_u (local.get $j) (i32.const 32))))
      (local.set $j (i32.const 0))
      (loop $leaves
        (local.set $m (i32.load (i32.add ${i32(MODES)} (i32.shl (local.get $j) (i32.const 2)))))
        (local.set $v (local.get $m))
        (if (i32.eq (local.get $m) (i32.const 3)) (then
          (local.set $v (i32.rem_u (call $h (local.get $a) (local.get $k) (i32.add (local.get $j) (i32.const 32))) (i32.const 3)))))
        (if (i32.ge_u (local.get $m) (i32.const 4)) (then
          (local.set $v (i32.eqz (i32.rem_u (i32.add (local.get $k) (i32.const 1)) (local.get $m))))))
        (i32.store (i32.add (local.get $b) (i32.shl (i32.add (local.get $j) (i32.const 32)) (i32.const 2))) (local.get $v))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br_if $leaves (i32.lt_u (local.get $j) (i32.const 32))))
      (local.set $a (i32.add (local.get $a) (i32.const 1)))
      (br_if $agents (i32.lt_u (local.get $a) ${i32(d.agents)})))
    (drop (call $bt_step ${i32(STATE_AT)} ${i32(BOARDS_AT)} ${i32(W('leaf'))})))
  (data (i32.const ${DATA_AT}) "${dataText(Buffer.concat([modes, events, ...Object.values(d.constants ?? {})]))}"))`;
  return program('tree', module, text);
}

export interface ClaimAsk { agent: number; slot: number }
export interface AliveEvent { step: number; agent: number; value: number }
export interface ClaimDrive { agents: number; slots: number; steps: ClaimAsk[][]; alive: AliveEvent[] }
export const claimWrites = (agents: number): Writes => ({ held: { type: 'i32', count: agents }, alive: { type: 'i32', count: agents }, granted: { type: 'i32' }, ret: { type: 'i32' } });

export function claimProgram(d: ClaimDrive, module: string, at: Offsets): Program {
  const K = d.steps.length;
  const indexBytes = 8 * K;
  const asks = Buffer.concat(d.steps.map((s) => { const b = Buffer.alloc(CLAIM_ASK_BYTES * s.length); s.forEach((x, i) => { b.writeInt32LE(x.agent, 8 * i); b.writeInt32LE(x.slot, 8 * i + 4); }); return b; }));
  const index = Buffer.alloc(indexBytes);
  let off = 16 + indexBytes;
  d.steps.forEach((s, k) => { index.writeInt32LE(DATA_AT + off, 8 * k); index.writeInt32LE(s.length, 8 * k + 4); off += CLAIM_ASK_BYTES * s.length; });
  const alive = Buffer.alloc(12 * Math.max(1, d.alive.length));
  d.alive.forEach((e, i) => { alive.writeInt32LE(e.step, 12 * i); alive.writeInt32LE(e.agent, 12 * i + 4); alive.writeInt32LE(e.value, 12 * i + 8); });
  const ALIVE_EVENTS = DATA_AT + off;
  const ALIVE = RECORDS_AT;
  const W = (n: string): number => WRITES_AT + at[n]!;
  const text = `${head(module, ['claim_init', 'claim_step'], false)}
  (func (export "init") (param $seed i64) (local $a i32)
    (loop $each
      (i32.store (i32.add ${i32(ALIVE)} (i32.shl (local.get $a) (i32.const 2))) (i32.const 1))
      (local.set $a (i32.add (local.get $a) (i32.const 1)))
      (br_if $each (i32.lt_u (local.get $a) ${i32(d.agents)})))
    (i32.store ${i32(W('ret'))} (call $claim_init ${i32(STATE_AT)} ${i32(d.slots)} ${i32(d.agents)})))
  (func (export "step") (param $k64 i64) (local $k i32) (local $e i32) (local $ev i32)
    (local.set $k (i32.wrap_i64 (local.get $k64)))
    (if (i32.ge_u (local.get $k) ${i32(K)}) (then (return)))
    (block $done (loop $evs
      (br_if $done (i32.ge_u (local.get $e) ${i32(d.alive.length)}))
      (local.set $ev (i32.add ${i32(ALIVE_EVENTS)} (i32.mul (local.get $e) (i32.const 12))))
      (if (i32.eq (i32.load (local.get $ev)) (local.get $k)) (then
        (i32.store (i32.add ${i32(ALIVE)} (i32.shl (i32.load offset=4 (local.get $ev)) (i32.const 2))) (i32.load offset=8 (local.get $ev)))))
      (local.set $e (i32.add (local.get $e) (i32.const 1)))
      (br $evs)))
    (i32.store ${i32(W('granted'))} (call $claim_step ${i32(STATE_AT)}
      (i32.load (i32.add ${i32(DATA_AT + 16)} (i32.shl (local.get $k) (i32.const 3))))
      (i32.load offset=4 (i32.add ${i32(DATA_AT + 16)} (i32.shl (local.get $k) (i32.const 3))))
      ${i32(ALIVE)} ${i32(W('held'))}))
    (memory.copy ${i32(W('alive'))} ${i32(ALIVE)} ${i32(4 * d.agents)}))
  (data (i32.const ${DATA_AT}) "${dataText(Buffer.concat([Buffer.alloc(16), index, asks, alive]))}"))`;
  return program('claim', module, text);
}

export interface SenseForm { radius: number; lose: number; halfAngle: number; maxAge: number; groups: number; eyeHeight: number }
export interface Agent { pos: V3; facing: V3 }
export interface SenseFrame { agents: Agent[]; targets: V3[] }
export interface SenseDrive { world: number; cap: number; form: SenseForm; frames: SenseFrame[]; requests: boolean }
export const senseWrites = (n: number, m: number, cap: number, requests: boolean): Writes => ({
  seen: { type: 'i32', count: n * m }, age: { type: 'i32', count: n * m }, mem: { type: 'f64', count: 3 * n * m },
  asked: { type: 'i32' }, count: { type: 'i32' }, ret: { type: 'i32' },
  ...(requests ? { req: { type: 'f64', count: (REQUEST_BYTES / 8) * cap } } : {}),
});
export function formBytes(f: SenseForm): Buffer {
  const b = Buffer.alloc(FORM_BYTES);
  b.writeDoubleLE(f.radius, 0); b.writeDoubleLE(f.lose, 8); b.writeDoubleLE(f.halfAngle, 16);
  b.writeInt32LE(f.maxAge, 24); b.writeUInt32LE(f.groups >>> 0, 28); b.writeDoubleLE(f.eyeHeight, 32);
  return b;
}
function frameBytes(f: SenseFrame): Buffer {
  const b = Buffer.alloc(AGENT_BYTES * f.agents.length + TARGET_BYTES * f.targets.length);
  f.agents.forEach((a, i) => [...a.pos, ...a.facing].forEach((v, j) => b.writeDoubleLE(v, AGENT_BYTES * i + 8 * j)));
  f.targets.forEach((t, i) => t.forEach((v, j) => b.writeDoubleLE(v, AGENT_BYTES * f.agents.length + TARGET_BYTES * i + 8 * j)));
  return b;
}

export function senseProgram(d: SenseDrive, module: string, at: Offsets): Program {
  const n = d.frames[0]!.agents.length, m = d.frames[0]!.targets.length, F = d.frames.length;
  const FB = AGENT_BYTES * n + TARGET_BYTES * m;
  const FORM = DATA_AT, FRAMES = DATA_AT + 64;
  const AGENTS = RECORDS_AT, TARGETS = RECORDS_AT + AGENT_BYTES * n;
  const W = (name: string): number => WRITES_AT + at[name]!;
  const req = d.requests ? `
    (memory.copy ${i32(W('req'))} ${i32(SERVICES_AT + 8)} ${i32(REQUEST_BYTES * d.cap)})` : '';
  const text = `${head(module, SENSE_EXPORTS.filter((e) => e !== 'sense_heard'), true)}
  (func (export "init") (param $seed i64)
    (i32.store ${i32(W('ret'))} (call $sense_init ${i32(STATE_AT)} ${i32(n)} ${i32(m)} ${i32(d.world)} ${i32(d.cap)} ${i32(FORM)})))
  (func (export "step") (param $k64 i64) (local $f i32) (local $src i32) (local $p i32)
    (local.set $f (i32.wrap_i64 (local.get $k64)))
    (if (i32.gt_u (local.get $f) ${i32(F - 1)}) (then (local.set $f ${i32(F - 1)})))
    (local.set $src (i32.add ${i32(FRAMES)} (i32.mul (local.get $f) ${i32(FB)})))
    (memory.copy ${i32(AGENTS)} (local.get $src) ${i32(AGENT_BYTES * n)})
    (memory.copy ${i32(TARGETS)} (i32.add (local.get $src) ${i32(AGENT_BYTES * n)}) ${i32(TARGET_BYTES * m)})
    (i32.store ${i32(W('asked'))} (call $sense_step ${i32(STATE_AT)} ${i32(AGENTS)} ${i32(TARGETS)} ${i32(SERVICES_AT)} (i32.const 0) (i32.const 0)))
    (i32.store ${i32(W('count'))} (i32.load ${i32(SERVICES_AT)}))${req}
    (loop $pairs
      (i32.store (i32.add ${i32(W('seen'))} (i32.shl (local.get $p) (i32.const 2)))
        (call $sense_seen ${i32(STATE_AT)} (i32.div_u (local.get $p) ${i32(m)}) (i32.rem_u (local.get $p) ${i32(m)})))
      (i32.store (i32.add ${i32(W('age'))} (i32.shl (local.get $p) (i32.const 2)))
        (call $sense_memory ${i32(STATE_AT)} (i32.div_u (local.get $p) ${i32(m)}) (i32.rem_u (local.get $p) ${i32(m)}) (i32.add ${i32(W('mem'))} (i32.mul (local.get $p) (i32.const 24)))))
      (local.set $p (i32.add (local.get $p) (i32.const 1)))
      (br_if $pairs (i32.lt_u (local.get $p) ${i32(n * m)}))))
  (data (i32.const ${DATA_AT}) "${dataText(Buffer.concat([formBytes(d.form), Buffer.alloc(64 - FORM_BYTES), ...d.frames.map(frameBytes)]))}"))`;
  return program('sense', module, text);
}

export const FILTER = { reachable: 1, unseen: 2, away: 4 } as const;
export const TERM = { centre: 0, cost: 1, away: 2 } as const;
export interface PickAsk {
  count: number; filters: number; centre: V3; radius: number; from: V3; maxCost: number; eye: V3; lift: number;
  world: number; groups: number; away: V3[]; awayMin: number; terms: { kind: number; weight: number }[];
}
export const pickWrites = (p: number): Writes => ({ index: { type: 'i32', count: p }, reason: { type: 'i32', count: p }, point: { type: 'vec3', count: p }, at: { type: 'i32' }, done: { type: 'i32' } });

function askBytes(a: PickAsk, serial: number, awayAt: number): Buffer {
  const b = Buffer.alloc(ASK_BYTES);
  b.writeInt32LE(serial, 0); b.writeInt32LE(0, 4); b.writeInt32LE(a.count, 8); b.writeInt32LE(a.filters, 12);
  a.centre.forEach((v, j) => b.writeDoubleLE(v, 16 + 8 * j));
  b.writeDoubleLE(a.radius, 40);
  a.from.forEach((v, j) => b.writeDoubleLE(v, 48 + 8 * j));
  b.writeDoubleLE(a.maxCost, 72);
  a.eye.forEach((v, j) => b.writeDoubleLE(v, 80 + 8 * j));
  b.writeDoubleLE(a.lift, 104);
  b.writeUInt32LE(a.world >>> 0, 112); b.writeUInt32LE(a.groups >>> 0, 116);
  b.writeInt32LE(a.away.length, 120); b.writeInt32LE(a.away.length ? awayAt : 0, 124);
  b.writeDoubleLE(a.awayMin, 128);
  b.writeInt32LE(a.terms.length, 136);
  a.terms.forEach((t, i) => { b.writeInt32LE(t.kind, 144 + 16 * i); b.writeDoubleLE(t.weight, 152 + 16 * i); });
  b.writeInt32LE(-1, 272);
  return b;
}

export function pickProgram(asks: PickAsk[], graphLength: number, module: string, at: Offsets): Program {
  const P = asks.length;
  const [graph] = assetAddresses([graphLength]);
  const AWAY = DATA_AT + 16 + ASK_BYTES * P;
  const awayBlocks: Buffer[] = [];
  let awayOff = AWAY;
  const records = asks.map((a, i) => {
    const b = askBytes(a, i + 1, awayOff);
    const pts = Buffer.alloc(24 * a.away.length);
    a.away.forEach((p, j) => p.forEach((v, c) => pts.writeDoubleLE(v, 24 * j + 8 * c)));
    awayBlocks.push(pts);
    awayOff += pts.length;
    return b;
  });
  const W = (name: string): number => WRITES_AT + at[name]!;
  const text = `${head(module, ['pick'], true)}
  (func (export "init") (param $seed i64)
    (memory.copy ${i32(RECORDS_AT)} ${i32(DATA_AT + 16)} ${i32(ASK_BYTES * P)}))
  (func (export "step") (param $k64 i64) (local $i i32) (local $q i32) (local $r i32)
    (local.set $i (i32.load ${i32(W('at'))}))
    (if (i32.ge_u (local.get $i) ${i32(P)}) (then (return)))
    (local.set $q (i32.add ${i32(RECORDS_AT)} (i32.mul (local.get $i) ${i32(ASK_BYTES)})))
    (local.set $r (call $pick ${i32(STATE_AT)} ${i32(graph!)} (local.get $q) ${i32(SERVICES_AT)}))
    (if (i32.eqz (local.get $r)) (then (return)))
    (i32.store (i32.add ${i32(W('index'))} (i32.shl (local.get $i) (i32.const 2))) (i32.load offset=272 (local.get $q)))
    (i32.store (i32.add ${i32(W('reason'))} (i32.shl (local.get $i) (i32.const 2))) (i32.load offset=276 (local.get $q)))
    (memory.copy (i32.add ${i32(W('point'))} (i32.mul (local.get $i) (i32.const 24))) (i32.add (local.get $q) (i32.const 280)) (i32.const 24))
    (local.set $i (i32.add (local.get $i) (i32.const 1)))
    (i32.store ${i32(W('at'))} (local.get $i))
    (if (i32.eq (local.get $i) ${i32(P)}) (then (i32.store ${i32(W('done'))} (i32.const 1)))))
  (data (i32.const ${DATA_AT}) "${dataText(Buffer.concat([Buffer.alloc(16), ...records, ...awayBlocks]))}"))`;
  return program('pick', module, text);
}
