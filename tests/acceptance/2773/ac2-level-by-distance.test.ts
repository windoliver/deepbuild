import { describe, expect, it } from 'vitest';
import { LEVELS, levelAskedAt, levelReadFrom, levelsSeenDirectly, levelsSeenInMirror } from './fixtures.ts';
import { AC, TIMEOUT, failsNaming, finalCall, fmt, idsOf, linearOf, none, realtimeCall, runTraced, useDir, useGpu, type Drawn, type JsonObject, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const MAP = 'level_panel (material sheet, maps.base_color)';
const CENTER: [number, number][] = [[31, 31], [32, 31], [31, 32], [32, 32]];

interface View { how: string; front: string; draw: (dir: string, distance: number) => Drawn; call: (drawn: Drawn) => JsonObject }
const inAFinal = (drawn: Drawn): JsonObject => finalCall(drawn, { samples: 16 });
const DIRECT: View = { how: 'seen directly in a final', front: 'level_panel', draw: levelsSeenDirectly, call: inAFinal };
const MIRRORED: View = { how: 'seen in a mirror in a final', front: 'mirror', draw: levelsSeenInMirror, call: inAFinal };
const REFLECTED: View = { how: 'seen in a real-time frame\'s traced reflection', front: 'mirror', draw: levelsSeenInMirror, call: (drawn) => realtimeCall(drawn) };

interface LevelRead { what: string; asked: number; read: number }
function levelsRead(views: View[], planted?: Planted): LevelRead[] {
  const out = dir();
  const shots = views.flatMap((view) => LEVELS.distances.map((distance) => ({ view, distance, drawn: view.draw(out, distance) })));
  const replies = runTraced(gpu(), out, shots.map((s) => s.view.call(s.drawn)), planted);
  return shots.flatMap(({ view, distance, drawn }, k) => {
    const what = `the map of ${MAP}, ${distance} m along the path, ${view.how}`;
    const picture = linearOf(out, replies[k]!, drawn.size, what); const ids = idsOf(out, replies[k]!, what);
    return CENTER.map(([x, y]) => {
      expect(ids(x, y), `${what}: the part at pixel (${x}, ${y})`).toBe(view.front);
      return { what: `${what}: pixel (${x}, ${y})`, asked: levelAskedAt(distance), read: levelReadFrom(picture.at(x, y, 0), picture.at(x, y, 1)) };
    });
  });
}
const levelsOff = (reads: LevelRead[]): string[] =>
  reads.filter((r) => !(Math.abs(r.read - r.asked) <= 0.5)).map((r) => `${r.what} reads level ${fmt(r.read)}, not the ${fmt(r.asked)} its footprint asks for within half a level`);

describe(`${AC[2]} a map with one flat color a level, at five distances`, () => {
  it(`${AC[2]} the level read is the one the footprint asks for within half a level, seen directly and in a mirror, where the distance is both legs' sum, in a final and in a real-time reflection`, () => {
    none(levelsOff(levelsRead([DIRECT, MIRRORED, REFLECTED])), 'the levels read');
  }, TIMEOUT);

  it(`${AC[2]} a planted footprint that starts again at the mirror reads level 0 there, naming the map`, () => {
    const reads = levelsRead([MIRRORED], 'footprint_restarts_at_mirror');
    failsNaming(levelsOff(reads), MAP, '--planted footprint_restarts_at_mirror');
    none(reads.filter((r) => !(r.read <= 0.5)).map((r) => `${r.what} reads level ${fmt(r.read)}, not level 0`), '--planted footprint_restarts_at_mirror');
  }, TIMEOUT);
});
