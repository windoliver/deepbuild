import { afterAll, describe, expect, it } from 'vitest';
import { VIEW, liveCall, liveFrames, liveRows, pan, writePayload } from '../1548/helpers.ts';
import { BIG, BIG_PAGE, bigFigure, bigTiff, dataImport, look3d } from './fixtures.ts';
import { AC, TIMEOUT, binary, gpu, inconclusive, loadNow, none, num, outputOf, putAsset, removeTemps, requireMetal, runImport, sha256, temp } from './helpers.ts';

afterAll(removeTemps);

const WARM = 30;
const PANNED = 120;
const FRAMES = WARM + PANNED;
const FRAME_MS = 1000 / 60;
const EVENTS = Array.from({ length: PANNED }, (_, i) => pan(WARM + 1 + i, i < PANNED / 2 ? [6, 3] : [-6, -3]));
const p95 = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1]!;

describe(`${AC[8]} a ${BIG.side} × ${BIG.side} land-cover grid in the live view`, () => {
  it(`${AC[8]} pans at 60 fps on the reference Mac: every panned frame drawn and the 95th-percentile frame within 16.7 ms, one reading`, () => {
    requireMetal();
    const { params, inputs } = dataImport(bigTiff());
    const bytes = outputOf(runImport(params, inputs), 'grid', `the ${BIG.side} × ${BIG.side} GeoTIFF`);
    const out = temp('live');
    const sha = sha256(bytes);
    const call = liveCall([{ session: VIEW, doc: writePayload(out, 'big.json', bigFigure(sha)), size: BIG_PAGE }], FRAMES, EVENTS, { look: look3d(), assets: { [sha]: putAsset(out, bytes) } });
    const bin = binary('deep-gpu', true);
    const before = loadNow();
    const [reply] = gpu(out, [call], undefined, bin);
    const after = loadNow();
    const what = 'the panned grid';
    const frames = liveFrames(reply!, FRAMES, what);
    const rows = liveRows(reply!, FRAMES, what);
    const judged = Array.from({ length: PANNED }, (_, i) => WARM + 1 + i);
    none(judged.filter((k) => rows.get(k)!['drawn'] !== true).map((k) => `frame ${k} isn't drawn`), 'every panned frame is drawn');
    const ms = judged.map((k) => num(frames.get(k)!['cpu_ms'], `frame ${k}'s cpu_ms`) + num(frames.get(k)!['gpu_ms'], `frame ${k}'s gpu_ms`));
    const load = Math.max(before.load, after.load);
    const reading = `95th-percentile frame ${p95(ms).toFixed(3)} ms (CPU and GPU) against ${FRAME_MS.toFixed(3)} over ${PANNED} panned frames; slowest ${Math.max(...ms).toFixed(3)} ms; one reading at load ${load.toFixed(2)} on ${before.cores} cores; the merge base draws no grid, so it has no reading`;
    console.log(`${AC[8]}: ${reading}`);
    if (load > before.cores) inconclusive(`the machine was loaded: ${reading}`);
    expect(p95(ms) <= FRAME_MS, reading).toBe(true);
  }, TIMEOUT);
});
