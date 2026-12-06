import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';
import {
  AC, BASE, DARK_SKY, DOWN, HOUSE, type JsonObject, type ViewFrame, area, bakeAssets, bakeTimes, box, camera, framesOf, houseDuskDoc, lightInputsOf, linearChannel, load,
  look, matte, median, none, physicalSky, point, REPO, reflectionProbe, irradianceProbe, requireMetal, runGpu, sessionDoc, sun, toward, useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const ID = AC[6];
const bin = useGpu();
const dir = useDir();
const DISPLAY: [number, number] = [2560, 1664];
const HD: [number, number] = [1920, 1080];

function castleDoc(moving: boolean): JsonObject {
  const stone = { material: 'stone' };
  return sessionDoc(moving ? 'castle-sunset-moving' : 'castle-sunset-still', DISPLAY, {
    cam: camera([0, 2, -14], [0, 6, 30], 65), sky: physicalSky(), stone: matte(0.5), grass: matte(0.2),
    ground: box([600, 0.2, 600], [0, -0.1, 0], { material: 'grass' }),
    keep: box([6, 12, 6], [0, 6, 18], stone), tower_l: box([3, 16, 3], [-8, 8, 22], stone), tower_r: box([3, 16, 3], [8, 8, 22], stone), wall: box([16, 6, 1.5], [0, 3, 22], stone),
    gate_l: box([2, 4, 2], [-3, 2, 12], stone), gate_r: box([2, 4, 2], [3, 2, 12], stone),
    sun: sun(100_000, toward(4), { shadow: true }),
    court: reflectionProbe([0, 3, 10], [12, 6, 8]), hall: reflectionProbe([0, 6, 18], [6, 12, 6]),
  }, {
    budget: { class: 'showpiece' }, light_policy: { soft: { method: 'pcss' }, contact: { length: 0.3, samples: 16 } },
    ...(moving ? { channels: { walk: linearChannel('items/cam/params/position/0', 0, 3, 2) } } : {}),
  });
}
const pass = (f: ViewFrame, key: string): number | undefined => f.passes_ms?.get(key);

function gpuFailures(): string[] {
  const out = dir();
  const failures: string[] = [];
  const [moving, still] = runGpu(bin(), out, [
    view3dCall({ doc: writeJson(out, 'castle-moving', castleDoc(true)), look: look('filmic', 14), size: DISPLAY, fps: 10, frames: 12, capture: [11], timings: true, atmosphere: true, probes: true }),
    view3dCall({ doc: writeJson(out, 'castle-still', castleDoc(false)), look: look('filmic', 14), size: DISPLAY, fps: 10, frames: 6, capture: [5], timings: true }),
  ]);
  const frames = framesOf(moving!, 'the castle at sunset, moving');
  console.log(`${ID}: castle GPU ms per frame ${frames.map((f) => f.gpu_ms?.toFixed(2)).join(' ')} at load ${load()}`);
  for (const f of frames.filter((x) => x.frame >= 2)) if (!(f.gpu_ms !== null && f.gpu_ms < 10)) failures.push(`the castle at sunset, moving: frame ${f.frame} takes ${f.gpu_ms} ms of GPU, not under 10`);
  const first = frames[0]!;
  const tables = pass(first, 'scene3d.atmosphere_tables');
  if (!(tables !== undefined && tables < 0.5)) failures.push(`the atmosphere's tables rebuild in ${tables} ms at frame 0, not under 0.5`);
  for (const probe of ['court', 'hall']) {
    const ms = pass(first, `scene3d.probe_capture.${probe}`);
    if (!(ms !== undefined && ms < 5)) failures.push(`the reflection capture of ${probe} takes ${ms} ms at frame 0, not under 5`);
  }
  for (const f of framesOf(still!, 'the castle at sunset, still').filter((x) => x.frame >= 2)) {
    if (f.passes_ms === null || f.passes_ms.size !== 0) failures.push(`the still castle: frame ${f.frame} issues passes ${JSON.stringify([...(f.passes_ms ?? new Map())])}`);
  }

  const areaDoc = sessionDoc('area-map', HD, {
    cam: camera([1.2, 1.0, 2.6], [1.2, 0, 0], 45), sky: DARK_SKY, white: matte(1),
    floor: box([6, 0.2, 6], [0, -0.1, 0], { material: 'white' }), post: box([0.1, 1, 0.2], [0.5, 0.5, 0], { material: 'white' }),
    lamp: area(800, [0, 2, 0], DOWN, { size: [0.5, 0.5], shadow: true }),
  }, { light_policy: { shadowed: { spots: 2, points: 2 } } });
  const [areaReply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'area-map', areaDoc), size: HD, timings: true, shadows: true })]);
  const map = pass(framesOf(areaReply!, 'the area light')[0]!, 'scene3d.shadow_local.lamp');
  if (!(map !== undefined && map < 1)) failures.push(`the area light's shadow map renders in ${map} ms at 1080p, not under 1`);

  const mixed = houseDuskDoc({ drift: true, size: HD, id: 'house-mixed' });
  const single = houseDuskDoc({ drift: true, size: HD, id: 'house-single', times: ['10s'] });
  const mixedPath = writeJson(out, 'house-mixed', mixed); const singlePath = writeJson(out, 'house-single', single);
  const two = bakeTimes(bin(), out, mixedPath, 'bounce', 2); const one = bakeTimes(bin(), out, singlePath, 'bounce', 1);
  const timed = (doc: string, bakes: typeof two): JsonObject => view3dCall({
    doc, look: HOUSE.look, size: HD, fps: HOUSE.fps, from: 25, frames: 10, capture: [34], timings: true,
    assets: bakeAssets(bakes), bakes: { 'bake.dusk': bakes.map((b) => ({ inputs: b.inputs, grid: b.grid })) },
  });
  const [withMix, withOne] = runGpu(bin(), out, [timed(mixedPath, two), timed(singlePath, one)]);
  const ms = (r: JsonObject, what: string): number => median(framesOf(r, what).filter((f) => f.frame >= 27).map((f) => f.gpu_ms ?? Infinity));
  const extra = ms(withMix!, 'two probe times') - ms(withOne!, 'one probe time');
  console.log(`${ID}: mixing two probe times adds ${extra.toFixed(3)} ms at 1080p at load ${load()}`);
  if (!(extra < 0.2)) failures.push(`mixing two probe times adds ${extra.toFixed(3)} ms of GPU at 1080p, not under 0.2`);
  return failures;
}

function bakeFailures(): string[] {
  const out = dir();
  const doc = sessionDoc('bake-16', [320, 200], {
    cam: camera([0, 8, 20], [0, 8, 0], 50), sky: DARK_SKY, wall: matte(0.6),
    floor: box([16, 0.2, 16], [0, -0.1, 0], { material: 'wall' }), block: box([4, 4, 4], [-3, 2, -3], { material: 'wall' }),
    lamp: point(2000, [2, 6, 2], { range: 40 }),
    grid: irradianceProbe([0, 8, 0], [16, 16, 16], { spacing: 1, bounces: 2, rays: 128, include: 'statics', bake: 'bake.16' }),
  }, { collections: { statics: { members: ['floor', 'block'] } } });
  const [reply] = runGpu(bin(), out, [{ call: 'light_inputs', doc: writeJson(out, 'bake-16', doc), probe: 'grid' }]);
  const inputs = lightInputsOf(reply!, out, 'the 16³ grid');
  const input = JSON.stringify({ params: inputs.params, inputs: { scene: inputs.scene.toString('base64'), probe: inputs.probe.toString('base64') } });
  const started = performance.now();
  const run = spawnSync('/usr/bin/time', ['-l', process.execPath, join(REPO, 'packages', 'jobs', 'asset-tools', 'mesh', 'run-light.mjs')], { cwd: REPO, input: `${input}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  const seconds = (performance.now() - started) / 1000;
  expect(run.status, `the light job's tool exited 0: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const rss = Number(/(\d+)\s+maximum resident set size/.exec(run.stderr ?? '')?.[1] ?? NaN);
  console.log(`${ID}: the 16³ light bake took ${seconds.toFixed(1)} s and ${(rss / 2 ** 30).toFixed(2)} GiB at load ${load()}`);
  const failures: string[] = [];
  if (!(seconds < 60)) failures.push(`a 16³ light bake takes ${seconds.toFixed(1)} s, not under 60`);
  if (!(rss < 2 * 2 ** 30)) failures.push(`a 16³ light bake peaks at ${rss} bytes, not under 2 GB`);
  return failures;
}

describe(`${ID} the showpiece light's budgets on the reference Mac, against the merge base`, () => {
  it(`${ID} the castle at sunset stays under 10 ms of GPU a moving frame full screen, its tables rebuild under 0.5 ms, a capture under 5 ms, an area map under 1 ms, two probe times add under 0.2 ms at 1080p, and a still scene issues no passes`, () => {
    requireMetal();
    none(gpuFailures(), 'the GPU budgets');
  }, 3_600_000);

  it(`${ID} a 16³ light bake takes under 60 s and 2 GB, and the perf lane holds a task naming #448 valid against the merge base's budgets`, async () => {
    requireMetal();
    none(bakeFailures(), 'the light bake');
    const { validateBudgets } = (await import(join(REPO, 'scripts/benchmark.mjs'))) as { validateBudgets(current: unknown, base: unknown): void };
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks: { id: string; command: string[]; initialReason?: string; changeReason?: string }[] };
    validateBudgets(current, JSON.parse(budgetsTextAt(REPO, BASE)));
    const task = current.tasks.find((t) => /#448\b/.test(`${t.initialReason ?? ''} ${t.changeReason ?? ''}`));
    expect(task, 'benchmarks/budgets.json must have a task whose reason names issue #448, timing the showpiece light against the merge base').toBeDefined();
  }, 3_600_000);
});
