import { expect } from 'vitest';
import { assemble } from '../546/helpers.ts';
import { type Bake, type Program } from './helpers.ts';

export const SIDE = 96;
export const CELLS = SIDE * SIDE;
export const CENTRE = { x: 48, y: 48 };
export const CENTRE_VALUE = CENTRE.y * SIDE + CENTRE.x;
const SHARE = /^[ \t]*\(global \$share i32 \(i32\.const (\d+)\)\)[ \t]*$/gm;

export function shareOf(source: string): number {
  const found = [...source.matchAll(SHARE)];
  expect(found.length, 'the stamp\'s source holds its share as exactly one line (global $share i32 (i32.const <n>))').toBe(1);
  return Number(found[0]![1]);
}
export function withShare(source: string, n: number): Program {
  shareOf(source);
  return assemble(`stamp_share_${n}`, source.replace(SHARE, (line, old: string) => line.replace(`(i32.const ${old})`, `(i32.const ${n})`)));
}

export const gridAt = (b: Bake, k: number): number[] => (b.steps.find((s) => s.step === k)?.arrays['stamp.grid'] ?? []).map(Number);
export const valueAt = (b: Bake, k: number, name: string): number => Number(b.steps.find((s) => s.step === k)?.arrays[`stamp.${name}`]?.[0] ?? Number.NaN);
export const doneStep = (b: Bake): number | undefined => b.steps.find((s) => valueAt(b, s.step, 'done') === 1)?.step;

export interface Cell { x: number; y: number }
const d2 = (c: Cell): number => (c.x - CENTRE.x) ** 2 + (c.y - CENTRE.y) ** 2;
export const ringOrder = (cells: Cell[]): Cell[] => [...cells].sort((a, b) => d2(a) - d2(b) || a.y - b.y || a.x - b.x);
export const rowOrder = (cells: Cell[]): Cell[] => [...cells].sort((a, b) => a.y - b.y || a.x - b.x);
const at = (i: number): Cell => ({ x: i % SIDE, y: Math.floor(i / SIDE) });
export const cellName = (c: Cell): string => `(${c.x}, ${c.y})`;

export function claimedOf(grid: number[]): Cell[] {
  return grid.map((v, i) => ({ v, c: at(i) })).filter((e) => e.v > 0).sort((a, b) => a.v - b.v).map((e) => e.c);
}
export function discOf(claimed: Cell[]): Cell[] {
  const r2 = Math.max(...claimed.map(d2));
  return Array.from({ length: CELLS }, (_, i) => at(i)).filter((c) => d2(c) <= r2);
}

export function orderProblems(b: Bake, landing: number, share: number, what: string): string[] {
  const out: string[] = [];
  const end = doneStep(b);
  if (end === undefined) return [`${what}: the stamp never reads done`];
  const grid = gridAt(b, end);
  const values = grid.filter((v) => v > 0).sort((x, y) => x - y);
  if (values.some((v, i) => v !== i + 1)) out.push(`${what}: its claims aren't numbered 1 to ${values.length}, one each`);
  if (valueAt(b, end, 'claimed') !== values.length) out.push(`${what}: claimed reads ${valueAt(b, end, 'claimed')} where its grid holds ${values.length} claims`);
  const claimed = claimedOf(grid);
  const disc = discOf(claimed);
  if (disc.length !== claimed.length) out.push(`${what}: it claims ${claimed.length} cells, not the ${disc.length} cells within its radius of the centre`);
  const want = ringOrder(disc);
  const first = claimed.findIndex((c, i) => want[i] === undefined || c.x !== want[i]!.x || c.y !== want[i]!.y);
  if (first >= 0) out.push(`${what}: claim ${first + 1} is cell ${cellName(claimed[first]!)} where the spec's order, nearest the centre first and ties by row then column, holds ${want[first] ? cellName(want[first]!) : 'no cell'}: the first cell out of order`);
  const counts: number[] = [];
  for (let k = landing; k <= end; k++) counts.push(gridAt(b, k).filter((v) => v > 0).length - (k === 0 ? 0 : gridAt(b, k - 1).filter((v) => v > 0).length));
  if (gridAt(b, landing - 1).some((v) => v > 0)) out.push(`${what}: it claims cells before step ${landing}, the step its entry lands in`);
  const short = counts.slice(0, -1).findIndex((n) => n !== share);
  if (short >= 0) out.push(`${what}: step ${landing + short} claims ${counts[short]} cells, not its fixed ${share}`);
  if ((counts.at(-1) ?? 0) < 1 || (counts.at(-1) ?? 0) > share) out.push(`${what}: its last ring, at step ${end}, claims ${counts.at(-1)} cells, not 1 to ${share}`);
  return out;
}
