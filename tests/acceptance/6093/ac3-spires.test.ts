import { describe, expect, it } from 'vitest';
import { AC, SQUARE_TOWER, castleExample, castleShapeFailures, copyOf, itemsOf, kindOf, spireOf, storybook, type JsonObject } from './helpers.ts';

describe(`AC3 ${AC.spires} the storybook castle is round towers and pointed spires`, () => {
  it(`AC3 ${AC.spires} at least 9 lathe@1 spires narrow to a point, stand at least 2.5 times their base radius and carry a gold band, at least 6 round towers stand, and no ${SQUARE_TOWER} is used`, () => {
    expect(castleShapeFailures(storybook()), 'how the castle misses its towers and spires').toEqual([]);
  });

  it(`AC3 ${AC.spires} planted: the square-towered castle example, spires with blunt tips, spires with no bands and an added ${SQUARE_TOWER} each fail`, () => {
    expect(castleShapeFailures(castleExample()).join('\n'), 'the castle example').toMatch(/0 lathe@1 spires[\s\S]*0 round towers[\s\S]*composites\.tower@1/);
    const scene = storybook();
    const spires = itemsOf(scene.doc).filter(([id, item]) => spireOf(id, item, scene.doc, scene.look) !== null).map(([id]) => id);
    const edit = (change: (item: JsonObject) => void): JsonObject => {
      const doc = copyOf(scene.doc);
      for (const id of spires) change((doc['items'] as JsonObject)[id] as JsonObject);
      return doc;
    };
    const blunt = edit((item) => {
      const outline = (item['params'] as JsonObject)['outline'] as number[][];
      const widest = Math.max(...outline.map((p) => Math.abs(p[0]!)));
      const top = Math.max(...outline.map((p) => p[1]!));
      for (const p of outline) if (p[1] === top) p[0] = widest / 2;
    });
    const bare = edit((item) => { delete (item['params'] as JsonObject)['bands']; });
    const square = copyOf(scene.doc);
    (square['items'] as JsonObject)['square_6093'] = { kind: SQUARE_TOWER, params: {}, at: { pos: [0, 0, 0] } };
    expect(castleShapeFailures({ ...scene, doc: blunt }).join('\n'), 'blunt spires').toMatch(/lathe@1 spires narrow to a point/);
    expect(castleShapeFailures({ ...scene, doc: bare }).join('\n'), 'spires with no bands').toMatch(/carry a gold band/);
    expect(castleShapeFailures({ ...scene, doc: square }).join('\n'), `an added ${SQUARE_TOWER}`).toMatch(/square_6093/);
    expect(itemsOf(scene.doc).some(([, item]) => kindOf(item) === 'lathe@1'), 'the storybook castle holds lathe@1 items to plant on').toBe(true);
  });
});
