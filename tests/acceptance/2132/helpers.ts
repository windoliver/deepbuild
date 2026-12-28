import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { bakeOf, blocked, goldenCall, logicBin, obj, piece, show, start, type Bake, type JsonObject, type JsonValue } from '../532/helpers.ts';
import { assemble, type Program } from '../533/helpers.ts';

export { TIMEOUT, bakeCall, blocked, live, logicBin, obj, onMac, prebuild, show, type JsonObject, type JsonValue } from '../532/helpers.ts';

export const AC = { 1: '#2132.4f7f2453', 2: '#2132.ea61a5d8', 3: '#2132.7fee8ec4' } as const;

export const FLICKS = 705_600_000;
export const STEP_60 = FLICKS / 60;
export const MIB = 1024 * 1024;

const HERE = dirname(fileURLToPath(import.meta.url));
export const HASHES_FILE = join(HERE, 'hashes.json');

export const tallyPiece = (extra: JsonObject = {}, reads: string[] = []): JsonObject => ({
  ...piece({ seed: 2132, ...(reads.length ? { controls: reads } : {}), items: { tally: { program: tally(), reads, writes: { k: { type: 'i32' } }, checkpoint: { every: 60 } } } }),
  ...extra,
});

export const tally = (): Program => assemble('tally_2132', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (global $sum (mut i64) (i64.const 0))
  (func $init (export "init") (param $seed i64) (global.set $sum (local.get $seed)))
  (func $step (export "step") (param $k i64)
    (global.set $sum (i64.add (i64.mul (global.get $sum) (i64.const 31)) (local.get $k)))
    (i64.store (i32.const 8192) (global.get $sum))
    (i32.store (i32.const 4096) (i32.wrap_i64 (global.get $sum)))))`);

export const WIDE_PAGES = 1024;
export const NARROW_PAGES = 64;
export const BANDS = 8;
export function banded(pages: number): Program {
  const band = (pages * 65_536 - 65_536) / BANDS;
  return assemble(`banded_${pages}`, `
(module
  (memory (export "memory") ${pages} ${pages})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (func $init (export "init") (param $seed i64))
  (func $step (export "step") (param $k i64)
    (local $w i32)
    (local.set $w (i32.wrap_i64 (local.get $k)))
    (if (i32.lt_u (local.get $w) (i32.const ${BANDS}))
      (then (memory.fill
        (i32.add (i32.const 65536) (i32.mul (local.get $w) (i32.const ${band})))
        (i32.add (local.get $w) (i32.const 1))
        (i32.const ${band}))))
    (i32.store
      (i32.add (i32.const 65536) (i32.mul (i32.rem_u (i32.mul (local.get $w) (i32.const 37)) (i32.const ${pages - 1})) (i32.const 65536)))
      (local.get $w))
    (i32.store (i32.const 4096) (local.get $w))))`);
}
export const bandedPiece = (pages: number): JsonObject => piece({
  seed: 2132, items: { banded: { program: banded(pages), writes: { k: { type: 'i32' } }, budget: { fuel: 10_000_000, memory: (pages * 65_536) / MIB } } },
});

export interface Hashes {
  steps: Record<string, (string | null)[]>;
  checkpoints: Record<string, [number, string][]>;
  restores: { from: number; steps: Record<string, (string | null)[]>; checkpoints: Record<string, [number, string][]> }[];
  probes: { at: number; steps: Record<string, (string | null)[]>; deep_hash: Record<string, string> }[];
}
const stepHashes = (steps: Bake['steps']): Record<string, (string | null)[]> => {
  const out: Record<string, (string | null)[]> = {};
  for (const s of steps) for (const [id, x] of Object.entries(s.items)) (out[id] ??= []).push(x.hash);
  return out;
};
const checkpointHashes = (c: Bake['checkpoints']): Record<string, [number, string][]> =>
  Object.fromEntries(Object.entries(c).map(([id, list]) => [id, list.map((x): [number, string] => [x.step, x.deep_hash])]));
export function hashesOf(reply: JsonObject, what: string): Hashes {
  const b = bakeOf(reply, what);
  expect(b.traps, `${what}: no step traps`).toEqual([]);
  return {
    steps: stepHashes(b.steps),
    checkpoints: checkpointHashes(b.checkpoints),
    restores: b.restores.map((r) => ({ from: r.from, steps: stepHashes(r.steps), checkpoints: checkpointHashes(r.checkpoints) })),
    probes: b.probes.map((p) => ({ at: p.at, steps: stepHashes(p.steps), deep_hash: p.deep_hash })),
  };
}
export function recorded(): Record<string, Hashes> {
  return JSON.parse(readFileSync(HASHES_FILE, 'utf8')) as Record<string, Hashes>;
}
export function differences(want: Hashes, got: Hashes, what: string): string[] {
  const out: string[] = [];
  const lines = (h: Hashes): string[] => [
    ...Object.entries(h.steps).flatMap(([id, l]) => l.map((x, k) => `step ${k} ${id} step hash ${x}`)),
    ...Object.entries(h.checkpoints).flatMap(([id, l]) => l.map(([s, x]) => `checkpoint ${s} ${id} full-state hash ${x}`)),
    ...h.restores.flatMap((r) => [
      ...Object.entries(r.steps).flatMap(([id, l]) => l.map((x, k) => `restore from ${r.from}: step #${k} ${id} step hash ${x}`)),
      ...Object.entries(r.checkpoints).flatMap(([id, l]) => l.map(([s, x]) => `restore from ${r.from}: checkpoint ${s} ${id} full-state hash ${x}`)),
    ]),
    ...h.probes.flatMap((p) => [
      ...Object.entries(p.steps).flatMap(([id, l]) => l.map((x, k) => `probe at ${p.at}: step #${k} ${id} step hash ${x}`)),
      ...Object.entries(p.deep_hash).map(([id, x]) => `probe at ${p.at}: ${id} full-state hash ${x}`),
    ]),
  ];
  const a = lines(want);
  const b = lines(got);
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) out.push(`${what}: line ${i}: recorded "${a[i] ?? '(none)'}", now "${b[i] ?? '(none)'}"`);
  return out;
}

export interface Peak { bytes: number; replies: JsonObject[] }
export function peakResident(calls: JsonObject[], what: string): Peak {
  const mac = process.platform === 'darwin';
  if (!mac && process.platform !== 'linux') blocked(`${what}: no /usr/bin/time reading of peak resident memory on ${process.platform}`);
  const s = start('/usr/bin/time', [mac ? '-l' : '-v', logicBin()], calls);
  expect(s.timedOut, `${what} finished`).toBe(false);
  expect(s.status, `${what} exits 0; stderr: ${s.stderr.slice(-1500)}`).toBe(0);
  const m = mac ? /(\d+)\s+maximum resident set size/.exec(s.stderr) : /Maximum resident set size \(kbytes\):\s*(\d+)/.exec(s.stderr);
  if (!m) blocked(`${what}: /usr/bin/time printed no peak resident set size: ${s.stderr.slice(-800)}`);
  const bytes = Number(m![1]) * (mac ? 1 : 1024);
  const replies = s.lines.map((l, i) => obj(l as JsonValue, `${what}: reply ${i}`));
  expect(replies.length, `${what}: one reply per call (${show(s.lines as JsonValue)})`).toBe(calls.length);
  return { bytes, replies };
}
export const goldenOfBanded = (pages: number): JsonObject => goldenCall(bandedPiece(pages), { steps: 600 });
