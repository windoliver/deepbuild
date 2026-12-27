import type { Rgb } from '../428/reference.ts';

export interface Expected { x: number; y: number; value: Rgb }

const WITHIN = 0.01;
const NEAR_ZERO = 0.02;
const AROUND: [number, number][] = [[0, 0], [2, 2], [2, -2], [-2, 2], [-2, -2]];
const shown = (x: number): string => String(Number(x.toPrecision(4)));

export const insideOutline = <P extends Expected>(pixels: P[], idAt: (x: number, y: number) => string | null, isPart: (id: string) => boolean): P[] =>
  pixels.filter(({ x, y }) => { const id = idAt(x, y); return id !== null && isPart(id) && AROUND.every(([dx, dy]) => idAt(x + dx, y + dy) === id); });

export function missedReference(name: string, pixels: Expected[], drawnAt: (x: number, y: number) => Rgb): string[] {
  const channels = pixels.flatMap(({ x, y, value }) => {
    const drawn = drawnAt(x, y);
    return [0, 1, 2].filter((c) => value[c]! >= NEAR_ZERO).map((c) => ({ x, y, c, drawn: drawn[c]!, wanted: value[c]!, off: drawn[c]! / value[c]! - 1 }));
  });
  const missed = channels.filter(({ off }) => !(Math.abs(off) <= WITHIN));
  if (missed.length === 0) return [];
  const worst = missed.reduce((a, b) => (Math.abs(a.off) >= Math.abs(b.off) ? a : b));
  return [`${name}: ${missed.length} of ${channels.length} channels miss the reference by more than 1%; the worst is ${shown(worst.off * 100)}% off at (${worst.x}, ${worst.y}) channel ${worst.c}: drawn ${shown(worst.drawn)}, reference ${shown(worst.wanted)}`];
}
