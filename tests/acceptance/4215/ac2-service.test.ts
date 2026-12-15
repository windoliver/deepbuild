import { execFileSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AC, docId, median, openSide, panelOfMany, renderBack, scratch, showBinary } from './core.mjs';

const RUNS = 5;
const RATIO = 1.5;
let open: { side: { close(): Promise<void> }; space: { remove(): void } }[] = [];
afterEach(async () => { for (const o of open.splice(0)) { await o.side.close(); o.space.remove(); } });
beforeAll(() => { showBinary(); }, 900_000);

function thermal() {
  try {
    if (process.platform === 'darwin') return execFileSync('pmset', ['-g', 'therm'], { encoding: 'utf8' }).replace(/\s+/g, ' ').trim();
    return execFileSync('sh', ['-c', 'cat /sys/class/thermal/thermal_zone*/temp 2>/dev/null | tr "\\n" " "'], { encoding: 'utf8' }).trim() || 'no thermal reading';
  } catch (error) {
    return `no thermal reading (${String(error.message).split('\n')[0]})`;
  }
}

async function service(count) {
  const space = scratch();
  const side = openSide();
  open.push({ side, space });
  await panelOfMany(side, space.evidence, count);
  const times = [];
  for (let i = 0; i < RUNS; i++) {
    const { answer, ms } = await side.timed({ call: renderBack(docId(1), 1) });
    if (answer.ok !== true || answer.reply?.rev !== 1) throw Error(`BLOCKED: the render-back with ${count} documents on the panel wasn't answered at revision 1: ${JSON.stringify(answer).slice(0, 600)}`);
    times.push(ms);
  }
  const reading = { documents: count, median: median(times), times: times.map((t) => Math.round(t * 10) / 10), load: loadavg().map((l) => Math.round(l * 100) / 100), thermal: thermal() };
  console.log(`${AC[2]} reading: ${JSON.stringify(reading)}`);
  return reading;
}

describe(`${AC[2]} a render-back's service does not grow with the documents on its panel`, () => {
  it(`${AC[2]} a render-back's service with 256 documents on the panel is at most ${RATIO} times its service with one, median of ${RUNS}, each reading with its load and thermal state`, async () => {
    const one = await service(1);
    const many = await service(256);
    const ratio = many.median / one.median;
    console.log(`${AC[2]} ratio ${ratio.toFixed(2)}: ${many.median.toFixed(1)} ms with 256 against ${one.median.toFixed(1)} ms with one`);
    expect(ratio, `the median render-back with 256 documents on the panel (${many.median.toFixed(1)} ms, load ${many.load.join(' ')}, ${many.thermal}) against one (${one.median.toFixed(1)} ms, load ${one.load.join(' ')}, ${one.thermal})`).toBeLessThanOrEqual(RATIO);
  }, 1_080_000);
});
