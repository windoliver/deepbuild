import { spawnSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { VIEW, fixed, liveCall, liveFrames, liveRows, pan, requireMetal, runGpu, useDeepGpu, writePayload, zoom } from '../1548/helpers.ts';
import type { Xy } from './closed-forms.ts';
import { perDegree } from './fixtures.ts';
import { AC, REALM_OVER_KEY_BORDERS, REPO, TIMEOUT, arr, figure, inconclusive, land, none, num, obj, projection, putShapes, realms, shapesAsset, show, useDir, type JsonObject } from './helpers.ts';
import { mesh, shapeBytes, verticesOf } from './shapes.ts';

const debug = useDeepGpu();
const dir = useDir();
const PAGE: Xy = [1280, 800];
const REGIONS = mesh({ columns: 60, rows: 50, west: -30, south: -25, cell: 1, steps: 81, bend: (arc, k) => 0.05 * Math.sin(arc * 1.7 + k * 2.399) });
const WARM = 30;
const PANNED = 60;
const ZOOMED = 120;
const FRAMES = WARM + PANNED + ZOOMED;
const CPU_LIMIT_MS = 2;
const FRAME_MS = 1000 / 60;
const SIMPLIFY_LIMIT_MS = 50;
const CROSSINGS = [2, 4, 8];
const EVENTS = Array.from({ length: PANNED + ZOOMED }, (_, i) => {
  const frame = WARM + 1 + i;
  return i < PANNED ? pan(frame, i < PANNED / 2 ? [4, 2] : [-4, -2]) : zoom(frame, 1.02, [PAGE[0] / 2, PAGE[1] / 2]);
});

interface Reading { cpu: number[]; gpu: number[]; simplified: JsonObject[]; undrawn: number[] }
function run(bin: string, what: string): Reading {
  const out = dir();
  const sha = putShapes(out, shapeBytes(REGIONS));
  const document = figure('Three thousand regions', PAGE, [projection({ kind: 'equirectangular', center: [0, 0], scale: perDegree(16), at: [PAGE[0] / 2, PAGE[1] / 2] }), realms('accent', 'warm'), land({ borders: REALM_OVER_KEY_BORDERS })], { ...shapesAsset(sha), budget: { class: 'data_view' } });
  const call = liveCall([{ session: VIEW, doc: writePayload(out, 'regions.json', document), size: PAGE }], FRAMES, EVENTS, { assets: { [sha]: join(out, sha) } });
  const [reply] = runGpu(bin, out, [call]);
  const rows = liveRows(reply!, FRAMES, what);
  const frames = liveFrames(reply!, FRAMES, what);
  const session = arr(reply!['sessions'], `${what}: sessions`).map((s) => obj(s, 'a session')).find((s) => s['session'] === VIEW)!;
  expect(session['class'], `${what}: the session draws under the data view class`).toBe('data_view');
  const judged = Array.from({ length: PANNED + ZOOMED }, (_, i) => WARM + 1 + i);
  const read = (k: number, field: string): number => num(frames.get(k)![field], `${what}: frame ${k}'s ${field}`);
  return {
    cpu: judged.map((k) => read(k, 'cpu_ms')), gpu: judged.map((k) => read(k, 'gpu_ms')),
    undrawn: judged.filter((k) => rows.get(k)!['drawn'] !== true),
    simplified: arr(session['simplified'], `${what}: the session's simplified buckets`).map((s) => obj(s, 'a simplified bucket')),
  };
}
function workFailures(r: Reading): string[] {
  const buckets = r.simplified.filter((s) => s['item'] === 'land').map((s) => Number(s['bucket']));
  return [
    ...r.undrawn.map((k) => `frame ${k} isn't drawn`),
    ...(new Set(buckets).size === buckets.length ? [] : [`a bucket is simplified more than once: ${show(buckets)}`]),
    ...(buckets.length >= CROSSINGS.length ? [] : [`zooming past ${CROSSINGS.join('×, ')}× simplifies ${buckets.length} buckets: ${show(r.simplified)}`]),
    ...r.simplified.filter((s) => s['ui_thread'] !== false).map((s) => `bucket ${show(s['bucket'])} is simplified on the UI thread`),
  ];
}
const p95 = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1]!;
function releaseBinary(into: string): string {
  const args = ['build', '--locked', '--release', '--bin', 'deep-gpu'];
  const built = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, CARGO_INCREMENTAL: '0' } });
  expect(built.status, `cargo ${args.join(' ')}: ${(built.stderr ?? '').slice(-3000)}`).toBe(0);
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const path = join(into, 'deep-gpu-release');
  copyFileSync(join(target, 'release', 'deep-gpu'), path);
  return path;
}

describe(`${AC[10]} a layer of 3,000 regions with 500,000 vertices`, () => {
  it(`${AC[10]} pans and zooms at 60 fps with frame CPU under 2 ms, and simplifies each new bucket off the UI thread in under 50 ms`, () => {
    requireMetal();
    expect(REGIONS.regions.length, 'the layer\'s regions').toBe(3000);
    expect(verticesOf(REGIONS), 'the layer\'s vertices').toBeGreaterThanOrEqual(500_000);
    none(workFailures(run(debug(), 'AC10 the layer, unoptimized')), 'what is timed is the layer drawn and simplified per bucket');

    const release = releaseBinary(dir());
    const before = loadavg()[0]!;
    const timed = run(release, 'AC10 the layer, timed');
    const load = Math.max(before, loadavg()[0]!);
    const cores = availableParallelism();
    none(workFailures(timed), 'the timed run');
    const cpu = p95(timed.cpu), gpu = p95(timed.gpu), frame = p95(timed.cpu.map((c, i) => c + timed.gpu[i]!));
    const slowest = Math.max(...timed.simplified.map((s) => num(s['ms'], 'a bucket\'s simplify time')));
    const reading = `frame CPU p95 ${fixed(cpu, 3)} ms against ${CPU_LIMIT_MS}, frame GPU p95 ${fixed(gpu, 3)} ms, both ${fixed(frame, 3)} ms against ${fixed(FRAME_MS)}, slowest bucket ${fixed(slowest)} ms against ${SIMPLIFY_LIMIT_MS}; one reading at load ${fixed(load)} on ${cores} cores; the merge base draws no regions, so it has no reading`;
    console.log(`${AC[10]}: ${reading}`);
    if (load > cores) inconclusive(`the machine was loaded: ${reading}`);
    expect(cpu < CPU_LIMIT_MS && frame <= FRAME_MS && slowest < SIMPLIFY_LIMIT_MS, reading).toBe(true);
  }, TIMEOUT);
});
