import { createHash } from 'node:crypto';
import type { Program } from '../190/helpers.ts';
import { ASSETS_AT, PAGES, RECORDS_AT, STATE_AT, WRITES_AT, assetAddresses, type Offsets, type Writes } from '../1805/programs.ts';
import { assemble } from '../416/interfaces/wat.ts';
import type { Unit } from './reference.ts';

export const SIG = { 'team.init': 3, 'team.shape': 5, 'team.mark': 5, 'team.choose': 4, 'team.ball': 5, 'team.referee': 5 } as const;
export type Export = keyof typeof SIG;
const ALL = Object.keys(SIG) as Export[];
export const teamExports = (): { name: string; params: string[]; results: string[] }[] => ALL.map((name) => ({ name, params: Array(SIG[name]).fill('i32') as string[], results: ['i32'] }));

export const UNITS = 22, SLOTS = 11;
export const HEAD = { step: 4, holder: 5, lastTouch: 6, contests: 7, dead: 8, call: 9, passStep: 13, to: 16, score: 18 } as const;
export const teamWrites = (): Writes => ({
  ret: { type: 'i32' }, targets: { type: 'f64', count: 4 * SLOTS }, total: { type: 'f64' }, marks: { type: 'i32', count: UNITS }, open: { type: 'i32', count: UNITS }, head: { type: 'i32', count: 32 },
});

export const ASK = { shape: 1, mark: 2, choose: 4, play: 8 } as const;
export const THE_HOLDER = -2;
export interface Act { kind: number; unit: number; other?: number }
export interface Frame { ask: number; units: Unit[]; ball?: { pos: [number, number, number]; vel?: [number, number, number] }; phases?: [number, number]; marking?: 1 | 2; chooser?: number; acts?: Act[] }
const ASKED = 32, UNIT = 40, BALL = ASKED + UNIT * UNITS, ACTS = BALL + 48, FRAME = ACTS + 32;
export function framesBytes(frames: Frame[]): Buffer {
  const b = Buffer.alloc(FRAME * frames.length);
  frames.forEach((f, i) => {
    const at = FRAME * i;
    [f.ask, ...(f.phases ?? [0, 0]), f.marking ?? 1, f.chooser ?? 0].forEach((v, j) => b.writeInt32LE(v, at + 4 * j));
    f.units.forEach((u, j) => {
      const row = at + ASKED + UNIT * j;
      [u.x, u.y, u.facing].forEach((v, c) => b.writeDoubleLE(v, row + 8 * c));
      b.writeInt32LE(u.side, row + 24);
      b.writeInt32LE(Number(u.alive), row + 28);
    });
    [...(f.ball?.pos ?? [0, 0, 0.11]), ...(f.ball?.vel ?? [0, 0, 0])].forEach((v, j) => b.writeDoubleLE(v, at + BALL + 8 * j));
    (f.acts ?? []).forEach((a, j) => [a.kind, a.unit, a.other ?? -1].forEach((v, c) => b.writeInt32LE(v, at + ACTS + 16 * j + 4 * c)));
  });
  return b;
}

const i32 = (x: number): string => `(i32.const ${x | 0})`;
const S = i32(STATE_AT);
const RULES = RECORDS_AT, FRAME_AT = RECORDS_AT + 4096, MARKS = RECORDS_AT + 8192, CHOICE = MARKS + 512;
const U = i32(FRAME_AT + ASKED), B = i32(FRAME_AT + BALL), E = i32(FRAME_AT + ACTS);
const asked = (field: number): string => `(i32.load ${i32(FRAME_AT + 4 * field)})`;
const when = (ask: number, body: string): string => `
    (if (i32.and ${asked(0)} ${i32(ask)}) (then${body}))`;
const copy = (to: number, from: string, bytes: number): string => `
      (memory.copy ${i32(to)} ${from} ${i32(bytes)})`;
const theHolder = (act: number): string => {
  const at = i32(FRAME_AT + ACTS + 16 * act);
  return `
    (if (i32.eq (i32.load offset=4 ${at}) ${i32(THE_HOLDER)}) (then
      (i32.store offset=4 ${at} (i32.load offset=${4 * HEAD.holder} ${S}))
      (if (i32.lt_s (i32.load offset=4 ${at}) (i32.const 0)) (then (i32.store ${at} (i32.const 0))))))`;
};

export function framesProgram(module: string, rulesLength: number, frames: number, rate: number, at: Offsets): Program {
  const [rules, script] = assetAddresses([rulesLength, FRAME * frames]);
  const W = (name: string): number => WRITES_AT + at[name]!;
  const text = `(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
${ALL.map((n) => `  (import "${module}" "${n}" (func $${n} (param ${Array(SIG[n]).fill('i32').join(' ')}) (result i32)))`).join('\n')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func (export "init") (param $seed i64)
    (memory.copy ${i32(RULES)} ${i32(rules!)} ${i32(rulesLength)})
    (i64.store offset=8 ${S} (local.get $seed))
    (i32.store ${i32(W('ret'))} (call $team.init ${S} ${i32(RULES)} ${i32(rate)})))
  (func (export "step") (param $k64 i64) (local $k i32)
    (local.set $k (i32.wrap_i64 (local.get $k64)))
    (memory.copy ${i32(FRAME_AT)} (i32.add ${i32(script!)} (i32.mul (i32.rem_u (local.get $k) ${i32(frames)}) ${i32(FRAME)})) ${i32(FRAME)})${theHolder(0)}${theHolder(1)}${when(ASK.shape, `
      (drop (call $team.shape ${S} (i32.const 1) ${asked(1)} ${B} ${i32(W('targets'))}))
      (drop (call $team.shape ${S} (i32.const 2) ${asked(2)} ${B} ${i32(W('targets') + 16 * SLOTS)}))`)}${when(ASK.mark, `
      (drop (call $team.mark ${S} ${U} ${asked(3)} ${B} ${i32(MARKS)}))${copy(W('total'), i32(MARKS), 8)}${copy(W('marks'), i32(MARKS + 16), 4 * UNITS)}`)}${when(ASK.choose, `
      (drop (call $team.choose ${S} ${U} ${asked(4)} ${i32(CHOICE)}))${copy(W('open'), i32(CHOICE + 16), 4 * UNITS)}`)}${when(ASK.play, `
      (drop (call $team.ball ${S} ${U} ${B} ${E} (local.get $k)))
      (drop (call $team.referee ${S} ${U} ${B} ${E} (local.get $k)))`)}${copy(W('head'), S, 128)}))`;
  return assemble(`s6007_frames_${createHash('sha256').update(text).digest('hex').slice(0, 12)}`, text, 'program');
}
