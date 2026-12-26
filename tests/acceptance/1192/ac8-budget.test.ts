import { afterAll, describe, expect, it } from 'vitest';
import { VIEW, liveCall, liveFrames, liveRows, pan, writePayload, zoom } from '../1548/helpers.ts';
import { clusterSet, figure, gpuLook, heatSet, ramp } from './fixtures.ts';
import { AC, TIMEOUT, arr, gpu, loadNow, none, num, obj, removeTemps, requireMetal, show, temp, type JsonObject } from './helpers.ts';
import { keyOf, normal, seeded, type Xy } from './points.ts';

afterAll(removeTemps);

const PAGE: Xy = [1920, 1080];
const ROWS = 200_000;
const WARM = 30;
const PANNED = 60;
const ZOOMED = 120;
const FRAMES = WARM + PANNED + ZOOMED;
const FRAME_MS = 1000 / 60;
const CLUSTER_MS = 40;
const HEAT_GPU_MS = 2;
const NEW_BUCKETS = [1, 2, 3];
const EVENTS = Array.from({ length: PANNED + ZOOMED }, (_, i) => {
  const frame = WARM + 1 + i;
  return i < PANNED ? pan(frame, i < PANNED / 2 ? [8, 4] : [-8, -4]) : zoom(frame, 1.02, [PAGE[0] / 2, PAGE[1] / 2]);
});

function runs(): { key: string; x: number; y: number }[] {
  const next = seeded(200_000);
  const spots = Array.from({ length: 200 }, (): Xy => [PAGE[0] * next(), PAGE[1] * next()]);
  return Array.from({ length: ROWS }, (_, i) => {
    const [x, y] = i % 3 === 0 ? [PAGE[0] * next(), PAGE[1] * next()] : [spots[i % 200]![0] + 30 * normal(next), spots[i % 200]![1] + 30 * normal(next)];
    return { key: keyOf('r', i), x, y };
  });
}

type Status = 'PASS' | 'FAIL' | 'INCONCLUSIVE';
interface Reading { name: string; ms: number; limit: number }
function judged(readings: Reading[], loaded: boolean): Status {
  if (loaded) return 'INCONCLUSIVE';
  return readings.every(({ ms, limit }) => ms < limit) ? 'PASS' : 'FAIL';
}
const p95 = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1]!;

interface Live { frameMs: number[]; gpuMs: number[]; clustered: JsonObject[] }
function live(id: string, items: JsonObject[]): Live {
  const out = temp(id);
  const doc = figure(`doc-1192-${id}`, `Two hundred thousand rows as ${id}`, PAGE, items, { budget: { class: 'data_view' } });
  const [reply] = gpu(out, [liveCall([{ session: VIEW, doc: writePayload(out, `${id}.json`, doc), size: PAGE }], FRAMES, EVENTS, { look: gpuLook() })], true);
  const frames = liveFrames(reply!, FRAMES, id);
  const rows = liveRows(reply!, FRAMES, id);
  const moved = Array.from({ length: PANNED + ZOOMED }, (_, i) => WARM + 1 + i);
  none(moved.filter((k) => rows.get(k)!['drawn'] !== true).map((k) => `${id}: frame ${k} isn't drawn`), 'every panned and zoomed frame is drawn');
  const read = (k: number, field: string): number => num(frames.get(k)![field], `${id}: frame ${k}'s ${field}`);
  const session = arr(reply!['sessions'], `${id}: sessions`).map((s) => obj(s, 'a session')).find((s) => s['session'] === VIEW)!;
  return {
    frameMs: moved.map((k) => read(k, 'cpu_ms') + read(k, 'gpu_ms')), gpuMs: moved.map((k) => read(k, 'gpu_ms')),
    clustered: Array.isArray(session['clustered']) ? session['clustered'].map((c) => obj(c, 'a clustered bucket')) : [],
  };
}

describe(`${AC[8]} two hundred thousand rows in the live view at 1080p`, () => {
  it(`${AC[8]} a new bucket clusters off the UI thread in under 40 ms, heat renders in under 2 ms GPU a frame, and both pan and zoom at 60 fps, one reading`, () => {
    requireMetal();
    const rows = runs();
    const before = loadNow();
    const clusters = live('clusters', [clusterSet('runs', rows)]);
    const heat = live('heat', [ramp('density'), heatSet('runs', rows, { sigma: { px: 12 } }, 'density')]);
    const load = Math.max(before.load, loadNow().load);
    const fresh = clusters.clustered.filter((c) => c['item'] === 'runs' && NEW_BUCKETS.includes(Number(c['bucket'])));
    expect(fresh.map((c) => Number(c['bucket'])).sort(), `zooming past 2, 4 and 8 clusters each new bucket once: ${show(clusters.clustered)}`).toEqual(NEW_BUCKETS);
    none(fresh.filter((c) => c['ui_thread'] !== false).map((c) => `bucket ${show(c['bucket'])} is clustered on the UI thread`), 'clustering off the UI thread');
    const readings: Reading[] = [
      { name: 'the slowest new bucket', ms: Math.max(...fresh.map((c) => num(c['ms'], 'a bucket\'s ms'))), limit: CLUSTER_MS },
      { name: 'heat, 95th-percentile GPU a frame', ms: p95(heat.gpuMs), limit: HEAT_GPU_MS },
      { name: 'clusters, 95th-percentile frame', ms: p95(clusters.frameMs), limit: FRAME_MS },
      { name: 'heat, 95th-percentile frame', ms: p95(heat.frameMs), limit: FRAME_MS },
    ];
    const text = `${readings.map((r) => `${r.name} ${r.ms.toFixed(3)} ms against ${r.limit.toFixed(3)}`).join('; ')}; one reading at load ${load.toFixed(2)} on ${before.cores} cores; the merge base refuses these transforms, so it has no reading`;
    console.log(`${AC[8]}: ${text}`);
    const status = judged(readings, load > before.cores);
    expect(status, `${status === 'INCONCLUSIVE' ? 'INCONCLUSIVE: the machine was loaded' : status}: ${text}`).toBe('PASS');
  }, TIMEOUT);
});
