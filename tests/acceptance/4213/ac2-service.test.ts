import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { docId, median, openSide, panelOfMany, scratch, show, showBinary } from '../4215/core.mjs';
import { AC, load, revision, wholeRevision } from './panel.mjs';

const RUNS = 5;
const RATIO = 1.5;
let open: { side: { close(): Promise<void> }; space: { remove(): void } }[] = [];
afterEach(async () => { for (const o of open.splice(0)) { await o.side.close(); o.space.remove(); } });
beforeAll(() => { showBinary(); }, 900_000);

async function service(count: number) {
  const space = scratch();
  const side = openSide();
  open.push({ side, space });
  await panelOfMany(side, space.evidence, count);
  await wholeRevision(side, 1, 1);
  const times: number[] = [];
  for (let k = 2; k < 2 + RUNS; k++) {
    const { answer, ms } = await side.timed({ call: show(docId(1), revision(1, k)) });
    if (answer?.reply?.outcome !== 'presented') throw Error(`BLOCKED: the whole revision ${k} of document 1 with ${count} documents on the panel wasn't presented: ${JSON.stringify(answer).slice(0, 600)}`);
    times.push(ms);
  }
  const reading = { documents: count, median: median(times), times: times.map((t) => Math.round(t * 10) / 10), load: load() };
  console.log(`${AC[2]} reading: ${JSON.stringify(reading)}`);
  return reading;
}

describe(`${AC[2]} a whole revision's service does not follow the documents on its panel`, () => {
  it(`${AC[2]} a whole revision's service with 256 documents on the panel is at most ${RATIO} times its service with one, median of ${RUNS}, each reading with its load`, async () => {
    const one = await service(1);
    const many = await service(256);
    const ratio = many.median / one.median;
    console.log(`${AC[2]} ratio ${ratio.toFixed(2)}: ${many.median.toFixed(1)} ms with 256 against ${one.median.toFixed(1)} ms with one`);
    expect(ratio, `the median whole revision with 256 documents on the panel (${many.median.toFixed(1)} ms, load ${many.load.join(' ')}) against one (${one.median.toFixed(1)} ms, load ${one.load.join(' ')})`).toBeLessThanOrEqual(RATIO);
  }, 1_080_000);
});
