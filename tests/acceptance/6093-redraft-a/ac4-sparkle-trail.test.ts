import { describe, it } from 'vitest';
import {
  AC, CASTLE, STORYBOOK, failsNaming, isObject, itemsOf, none, readScene, requireMetal, trailFailures, useDir, useGpu,
  type JsonObject, type Scene,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function orbitingCastleWithASparkleTrail(): Scene {
  const castle = readScene('castle-with-sparkles', CASTLE);
  const requires = isObject(castle.doc['requires']) ? castle.doc['requires'] : {};
  const modules = isObject(requires['modules']) ? requires['modules'] : {};
  const sparkles: JsonObject = {
    kind: 'particles@1', at: { pos: [0, 12, 0] },
    params: {
      count: 2000, emit: { shape: 'sphere', rate: 2000, span: 4 }, life: [1, 2], motion: { ballistic: { v0: [0.5, 1.5], gravity: [0, -1, 0], drag: 0.2 } },
      size: 3, opacity: 1, color: [{ at: 0, role: 'warm' }, { at: 1, role: 'accent' }], draw: 'dot',
    },
  };
  return {
    name: castle.name,
    doc: { ...castle.doc, requires: { ...requires, modules: { ...modules, effects: '^1' } }, items: { ...itemsOf(castle), sparkles } },
    look: castle.look,
  };
}

describe(`${AC[4]} a sparkle trail moves, and only it moves`, () => {
  it(`${AC[4]} the storybook castle holds a particles@1 trail; its frames 0.5 s apart differ in at least 200 px, and with the trail removed the same two times draw identically`, () => {
    requireMetal();
    const scene = readScene('storybook-castle', STORYBOOK);
    none(trailFailures(gpu(), dir(), scene), 'the storybook castle\'s sparkle trail');
  }, 1_800_000);

  it(`${AC[4]} planted: the castle example with a particles@1 trail added, whose camera orbits, still moves with the trail removed, and the check fails naming it`, () => {
    requireMetal();
    const twin = orbitingCastleWithASparkleTrail();
    failsNaming(trailFailures(gpu(), dir(), twin), 'do not draw identically', 'the orbiting castle with sparkles');
  }, 1_800_000);
});
