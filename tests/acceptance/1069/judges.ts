import type { Box } from './fixtures.ts';

export interface Arc { rise: number; landing: number; air: number; carry: number; climb: number; speed: number }
export function arcAfter(x: readonly number[], y: readonly number[], from: number, rate: number): Arc | undefined {
  const rise = y.findIndex((v, k) => k > from && k > 0 && v > y[k - 1]!);
  if (rise < 0) return undefined;
  const ground = y[rise - 1]!;
  const landing = y.findIndex((v, k) => k > rise && Math.abs(v - ground) < 1e-9);
  if (landing < 0) return undefined;
  let climb = 0;
  for (let k = rise; k <= landing && y[k]! > y[k - 1]!; k++) climb++;
  return { rise, landing, air: landing - rise + 1, carry: x[landing]! - x[rise - 1]!, climb, speed: (x[rise]! - x[rise - 1]!) * rate };
}

export const firstInside = (b: Box, x: readonly number[], y: readonly number[]): number => x.findIndex((v, k) => v > b.x0 && v < b.x1 && y[k]! > b.y0 && y[k]! < b.y1);

export const fuelTotals = (fuel: Record<string, readonly number[]>): number[] => {
  const lists = Object.values(fuel);
  const n = Math.max(0, ...lists.map((l) => l.length));
  return Array.from({ length: n }, (_, k) => lists.reduce((s, l) => s + (l[k] ?? 0), 0));
};
export function fuelDiffering(run: Record<string, readonly number[]>, policy: Record<string, readonly number[]>): string[] {
  const [a, b] = [fuelTotals(run), fuelTotals(policy)];
  if (!a.length || !b.length) return [`the plays answer logic fuel at ${a.length} and ${b.length} steps, so none can be compared`];
  if (a.length !== b.length) return [`the jumper's run answers logic fuel at ${a.length} steps, and the policy bot's play at ${b.length}`];
  const k = a.findIndex((v, i) => v !== b[i]);
  return k < 0 ? [] : [`the jumper's run takes ${a[k]} logic fuel at step ${k}, where a policy bot sending the same entries takes ${b[k]}`];
}

export function crossingDiffering(onTime: readonly boolean[], late: readonly boolean[]): string[] {
  if (onTime.length !== late.length) return [`${onTime.length} runs are read on the piece and ${late.length} on its twin whose first entry is 1 step later`];
  const i = onTime.findIndex((v, k) => v !== late[k]);
  const says = (v: boolean): string => (v ? 'crosses' : 'does not cross');
  return i < 0 ? [] : [`run ${i} ${says(onTime[i]!)} the gap on the piece and ${says(late[i]!)} it when the piece's first entry shifts 1 step later`];
}

const apart = (a: readonly number[], b: readonly number[]): number => Math.sqrt(a.reduce((s, v, i) => s + (v - (b[i] ?? 0)) ** 2, 0));
export function stuckOf(pos: readonly (readonly number[])[], by: number, within: number): { from: number; at: number } | undefined {
  let anchor = 0;
  for (let k = 1; k < pos.length; k++) {
    if (apart(pos[k]!, pos[anchor]!) >= by) anchor = k;
    else if (k - anchor >= within) return { from: anchor, at: k };
  }
  return undefined;
}

export function launchOf(x: readonly number[], y: readonly number[], rate: number, steps: number): { rise: number; speed: number; carry: number } | undefined {
  const rise = y.findIndex((v, k) => k > 0 && v > y[k - 1]!);
  if (rise < 0 || rise + steps - 1 >= x.length) return undefined;
  return { rise, speed: (x[rise]! - x[rise - 1]!) * rate, carry: x[rise + steps - 1]! - x[rise - 1]! };
}
