const Z = 1.96;
export const LOOKS_AFTER_FIRST = 3;
const MOST_RUNS = 65_535 * 2 ** LOOKS_AFTER_FIRST;

export type Band = [number, number];
export type Reading = 'inside' | 'outside' | 'undecided';

export function wilson(k: number, n: number): [number, number] {
  if (n === 0) return [0, 1];
  const z2 = Z * Z;
  const centre = (k + z2 / 2) / (n + z2);
  const half = (Z / (n + z2)) * Math.sqrt((k * (n - k)) / n + z2 / 4);
  return [k === 0 ? 0 : Math.max(0, centre - half), k === n ? 1 : Math.min(1, centre + half)];
}

const allOrNone = ([min, max]: Band): boolean => min === max && (min === 0 || min === 1);

function readBand([lo, hi]: [number, number], [min, max]: Band): Reading {
  if (lo >= min && hi <= max) return 'inside';
  if (hi < min || lo > max) return 'outside';
  return 'undecided';
}

export function readShare(k: number, n: number, band: Band): Reading {
  if (n === 0) return 'undecided';
  if (allOrNone(band)) return k === band[0] * n ? 'inside' : 'outside';
  return readBand(wilson(k, n), band);
}

export function lastLook(runs: number): number {
  return runs * 2 ** LOOKS_AFTER_FIRST;
}

export function readableAt(band: Band, n: number): boolean {
  if (allOrNone(band)) return true;
  let low = 0;
  let high = n;
  while (low < high) {
    const k = (low + high) >> 1;
    if (wilson(k, n)[0] >= band[0]) high = k;
    else low = k + 1;
  }
  return readBand(wilson(low, n), band) === 'inside';
}

export function fewestRuns(band: Band): number | undefined {
  for (let n = 1; n <= MOST_RUNS; n++) if (readableAt(band, n)) return n;
  return undefined;
}

export const figure = (x: number): string => String(Number(x.toFixed(3)));

export function crossed([lo, hi]: [number, number], [min, max]: Band): string {
  const edges = [lo < min && `lower edge ${min}`, hi > max && `upper edge ${max}`].filter((e): e is string => !!e);
  return edges.join(' and the ');
}
