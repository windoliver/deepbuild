import { describe, expect, it } from 'vitest';
import { SEED, look, scene } from '../458/views/rect/fixture.ts';
import { TIMEOUT, insideFailures, outsideFailures, rectangleOf, requireGpu, run, useGpu, viewRectangle, writeJson } from '../458/views/rect/helpers.ts';

const gpu = useGpu();
const EDGE_FRAME = 46;

describe("#5695 view_rectangle away from #458's frame", () => {
  it(`draws frame ${EDGE_FRAME}, where an edge crosses the view's last column, as the view alone draws it`, () => {
    requireGpu();
    const out = gpu.out();
    const doc = writeJson(out, 'doc.json', scene());
    const [reply] = run(gpu.bin(), out, [{ ...viewRectangle(doc, look(), SEED), from: EDGE_FRAME }]);
    const drawn = rectangleOf(out, reply!, `frame ${EDGE_FRAME}`);
    expect([...insideFailures(drawn), ...outsideFailures(drawn)]).toEqual([]);
  }, TIMEOUT);
});
