import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, bakeLevel, hexNamed, levelReach, logicNaming, passedWrong, physics, prebuild, refusedNaming, show } from './helpers.ts';
import { BOX_GOAL, BOX_START, LOGIC_ID, MOVED_BOX, boxLevel, boxMovedLevel, boxParams } from './level.ts';
import type { Shapes } from './shapes.ts';

prebuild();

function movedShapes(real: Shapes, copy: Shapes): string[] {
  return real.shapes.flatMap((s, i) => {
    const c = copy.shapes[i];
    if (JSON.stringify(c) === JSON.stringify(s)) return [];
    if (!c || c.id !== s.id || c.kind !== s.kind || JSON.stringify([c.rot, c.sizes]) !== JSON.stringify([s.rot, s.sizes])) return [`${s.id} changed more than its position: ${show(c)}`];
    return [`${s.id} moved ${Math.hypot(...c.pos.map((v, k) => v - s.pos[k]!)).toFixed(3)} m`];
  });
}

describe(`${AC[5]} nav.reach's level ties the asset a logic item collides against to the world it reads`, () => {
  it(`${AC[5]} with level, nav.reach passes when the logic item names the job's static.shapes@1, and fails naming the item and both asset hashes when it names a planted copy with one box moved 0.5 m (copy_box_moved)`, async () => {
    const w = boxLevel();
    const { graph, shapes } = await bakeLevel(boxParams(), w);
    const copy = (await bakeLevel(boxParams(), w, 'copy_box_moved')).shapes;
    expect(copy.source, 'the planted copy keeps the graph\'s source').toBe(shapes.source);
    expect(movedShapes(shapes, copy), 'the planted copy moves one box 0.5 m').toEqual([`${MOVED_BOX} moved 0.500 m`]);
    const [named, copied] = physics([
      levelReach({ world: w, graph, starts: [BOX_START], goals: [BOX_GOAL], level: { asset: shapes.bytes, piece: logicNaming(shapes.bytes) } }),
      levelReach({ world: w, graph, starts: [BOX_START], goals: [BOX_GOAL], level: { asset: shapes.bytes, piece: logicNaming(copy.bytes) } }),
    ]);
    expect(passedWrong(named!, 'the logic item names the level asset'), 'nav.reach passes').toEqual([]);
    expect(refusedNaming(copied!, [new RegExp(LOGIC_ID), hexNamed(shapes.sha), hexNamed(copy.sha)], 'the logic item names the planted copy'), 'nav.reach fails naming the item and both asset hashes').toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} after one box moves, nav.reach with the old static.shapes@1 as level refuses it as stale, naming its source and the world's static shapes now`, async () => {
    const { shapes } = await bakeLevel(boxParams(), boxLevel());
    const moved = boxMovedLevel();
    const now = (await bakeLevel(boxParams(), moved)).graph;
    expect(now.source, 'moving the box changes the static shapes\' hash').not.toBe(shapes.source);
    const [stale] = physics([levelReach({ world: moved, graph: now, starts: [BOX_START], goals: [BOX_GOAL], level: { asset: shapes.bytes, piece: logicNaming(shapes.bytes) } })]);
    expect(refusedNaming(stale!, [hexNamed(shapes.source), hexNamed(now.source), /stale/], 'the old level asset on the moved world'), 'nav.reach refuses the asset as stale, naming both hashes').toEqual([]);
  }, TIMEOUT);
});
