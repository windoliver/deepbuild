import { describe, expect, it } from 'vitest';
import {
  AC, FLOOR, LAYER, answered, num, obj, paintDoc, refusalIssues, requireGpu, run, shown, str, useBin, useOut, view3dCall, writeJson,
  type JsonObject, type PaintSpec,
} from './helpers.ts';

const bin = useBin();
const out = useOut();
const SHRINK = 'test263.shrink@1';
const GROW = 'test263.grow@1';

const floorWith = (id: string, layers: PaintSpec[], cls: string, shapes?: JsonObject): JsonObject => paintDoc({
  id, boxes: [{ id: FLOOR.id, size: FLOOR.size, pos: [0, 0, 0] }], layers, seconds: 4, cls, shapes,
  stamps: [{ step: 10, seat: 0, team: 0, tone: 0.5, pos: [0, FLOOR.size[1] / 2, 0], radius: 0.3, shape: 0 }],
});

describe(`${AC[6]} the check refuses a shrinking shape and a layer past the class's caps`, () => {
  it(`${AC[6]} a shape whose coverage shrinks with age is refused at check, naming the shape and the age, and one that grows is accepted`, () => {
    requireGpu();
    const dir = out();
    const shapes: JsonObject = { [SHRINK]: { radius: [[0, 0.3], [1, 0.3], [2, 0.1]] }, [GROW]: { radius: [[0, 0.1], [1, 0.3]] } };
    const layer = (shape: string): PaintSpec[] => [{ onto: [FLOOR.id], density: 80, size: 2048, shapes: [shape] }];
    const shrinking = writeJson(dir, 'shrinking.json', floorWith('shrinking-263', layer(SHRINK), 'showpiece', shapes));
    const growing = writeJson(dir, 'growing.json', floorWith('growing-263', layer(GROW), 'showpiece', shapes));
    const [refused, accepted] = run(bin(), dir, [view3dCall({ doc: shrinking, frames: 1 }), view3dCall({ doc: growing, frames: 1 })]);
    answered(accepted!, 'the layer with a growing shape');
    const issue = refusalIssues(refused!, 'the layer with a shrinking shape').find((i) => i['code'] === 'paint.shape_shrinks');
    expect(issue, `one paint.shape_shrinks issue: ${shown(refused!['issues'])}`).toBeDefined();
    expect(issue!['ids'], 'it names the layer').toContain(LAYER);
    const actual = obj(issue!['actual'], 'paint.shape_shrinks: actual');
    expect(str(actual['shape'], 'actual.shape'), 'it names the shape').toBe(SHRINK);
    const age = num(actual['age'], 'actual.age');
    expect(age > 1 && age <= 2, `it names an age in (1 s, 2 s], where the shape shrinks: ${age}`).toBe(true);
    expect(str(issue!['what'], 'what'), 'its message names the shape').toContain(SHRINK);
  }, 3_600_000);

  it(`${AC[6]} a layer whose bytes, with the document's other GPU memory, pass the class's caps is refused, naming the top three`, () => {
    requireGpu();
    const dir = out();
    const layers: PaintSpec[] = [
      { id: LAYER, onto: [FLOOR.id], density: 80, size: 4096 },
      { id: 'paint_b', onto: [FLOOR.id], density: 40, size: 2048 },
      { id: 'paint_c', onto: [FLOOR.id], density: 40, size: 2048 },
    ];
    const over = writeJson(dir, 'over.json', floorWith('over-263', layers, 'core_view'));
    const inside = writeJson(dir, 'inside.json', floorWith('inside-263', layers, 'showpiece'));
    const [refused, accepted] = run(bin(), dir, [view3dCall({ doc: over, frames: 1 }), view3dCall({ doc: inside, frames: 1 })]);
    answered(accepted!, 'the three layers under the showpiece\'s caps');
    const issue = refusalIssues(refused!, 'the three layers under core_view').find((i) => i['code'] === 'over_budget' && i['severity'] === 'error');
    expect(issue, `one over_budget error: ${shown(refused!['issues'])}`).toBeDefined();
    expect(str(issue!['what'], 'what'), 'it is the GPU memory cap that is passed').toContain('GPU memory');
    const ids = issue!['ids'] as string[];
    expect(ids[0], 'the 4096² layer is named first').toBe(LAYER);
    expect([...ids].sort(), 'it names the top three, the three layers').toEqual([LAYER, 'paint_b', 'paint_c']);
  }, 3_600_000);
});
