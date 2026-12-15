import { join } from 'node:path';
import { differing, fiveGrid as unorderedFiveGrid, REPO, squareGrid as unorderedSquareGrid, type Grid, type JsonValue, type Tile } from '../934/helpers.ts';

export const TASTE = join(REPO, 'tests', 'acceptance', '934-redraft-a', 'TASTE.json');

const LABELS = { sides: 4, corners_and_sides: 8 } as const;
type SquareRules = keyof typeof LABELS;

const cornerBesideOtherSide = (labels: string[], own: string): boolean =>
  labels.length === 8 && [1, 3, 5, 7].some((k) => labels[k] !== own && (labels[k - 1] !== own || labels[(k + 1) % 8] !== own));

export function tilesForEveryWant(rules: SquareRules, precedence: string[], grassVariants: number): Tile[] {
  const n = LABELS[rules];
  const out: Tile[] = [];
  precedence.forEach((own, rank) => {
    const options = [own, ...precedence.slice(0, rank)];
    for (let code = 0; code < options.length ** n; code++) {
      const labels = Array.from({ length: n }, (_, i) => options[Math.floor(code / options.length ** i) % options.length]!);
      if (cornerBesideOtherSide(labels, own)) continue;
      const copies = code === 0 && own === 'grass' ? grassVariants : 1;
      for (let v = 0; v < copies; v++) out.push({ tile: out.length, terrain: own, labels });
    }
  });
  return out;
}

export function squareGrid(rules: SquareRules): Grid {
  const g = unorderedSquareGrid(rules);
  return { ...g, precedence: g.terrains, tiles: tilesForEveryWant(rules, g.terrains, 4) };
}

export function fiveGrid(): Grid {
  const g = unorderedFiveGrid();
  const precedence = [...g.terrains].reverse();
  return { ...g, precedence, tiles: tilesForEveryWant('corners_and_sides', precedence, 1) };
}

type TileArrays = { tile: JsonValue[]; flip: JsonValue[] };
export const retiledCells = (before: TileArrays, after: TileArrays): number[] =>
  [...new Set([...differing(before.tile, after.tile), ...differing(before.flip, after.flip)])].sort((x, y) => x - y);
