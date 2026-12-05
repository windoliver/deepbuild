import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FIXTURES, ID, SIZE, type JsonObject, benchmark, classLimits, fiveRuns, framesOf, judge, look3, num, obj, onMetal, p95, runGpu, settle, useOut, useReleaseGpu, writeJson,
} from './helpers.ts';

const gpu = useReleaseGpu();
const out = useOut();
const PACK = { id: 'test/mosaic', dir: join(FIXTURES, 'packs', 'test-mosaic-1.0.0'), op: 'mosaic.dissolve@1' };
const LABEL = 'transition/mz';
const CLASS = 'showpiece';
const FPS = 60;
const FROM = 60;
const FRAMES = 91;

const looks = (): Record<string, JsonObject> => ({ a: look3('mosaic-a-468', '#f0d282'), b: look3('mosaic-b-468', '#3c6ec8') });

function mosaicFilm(): JsonObject {
  const pose = { move: 'hold', target: [0, 0.5, 0], orbit: { azimuth: 0, elevation: 0, distance: 7 } };
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0.5, 0], orbit: { azimuth: 0, elevation: 0, distance: 7 }, fov: 40, near: 0.1 } },
    sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, shadow: false, angle: 0.53 }, at: { rot: [0, 0, 0] } },
    wall: { kind: 'mark.box@1', params: { size: [12, 8, 0.2], paint: { fill: { role: 'body' } } }, at: { pos: [0, 0.5, 0] } },
  };
  let k = 0;
  return {
    format: 1, id: 'mosaic-468', profile: 'scene', title: 'A composed mosaic transition at 1080p', description: 'Two shots of one wall in two looks, joined by a pack\'s composed mosaic dissolve aligned on its reveal.',
    size: [...SIZE], seed: 468, camera: 'cam', requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: CLASS },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, transport: { span: '4s' }, packs: [`${PACK.id}@1.0.0`],
    shots: { a: { start: '0s', end: '2s', camera: 'cam', ...pose, look: 'a' }, b: { start: '2s', end: '4s', camera: 'cam', ...pose, look: 'b' } },
    transitions: { mz: { from: 'a', to: 'b', kind: 'operator', operator: { op: PACK.op, reads: ['outgoing', 'incoming', 'progress'] }, span: '1s', align: 'reveal', progress: 'linear' } },
    items: Object.fromEntries(Object.entries(items).map(([id, item]) => [id, { id, name: id, order: `a${k++}`, layer: 'main', ...item }])),
  };
}

describe(`${ID} a composed transition at 1080p`, () => {
  it(`${ID} a composed mosaic transition's pass stays within its declared cost and its frames within the showpiece class's GPU budget at 1080p, in five runs judged by the cores each run left idle`, async (ctx) => {
    const pack = JSON.parse(readFileSync(join(PACK.dir, 'pack.json'), 'utf8')) as { operators: Record<string, { cost: { ns_per_px: number } }> };
    const declared = (pack.operators[PACK.op]!.cost.ns_per_px * SIZE[0] * SIZE[1]) / 1e6;
    const classGpu = (await classLimits())[CLASS]?.gpu_ms;
    expect(typeof classGpu === 'number' && classGpu > 0, `the ${CLASS} class has a GPU limit a frame`).toBe(true);
    onMetal(ctx);
    const bin = gpu();
    const runs = await fiveRuns(() => {
      const dir = out();
      const l = looks();
      const [reply] = runGpu(ctx, bin, dir, [{
        call: 'view3d', doc: writeJson(dir, 'mosaic', mosaicFilm()), look: l['a']!, looks: l, size: [...SIZE], fps: FPS, from: FROM, frames: FRAMES, timings: true,
        packs: [{ id: PACK.id, dir: PACK.dir }],
      }]);
      const frames = framesOf(reply!, 'the mosaic film');
      expect(frames.length, `the mosaic film draws frames ${FROM} to ${FROM + FRAMES - 1}`).toBe(FRAMES);
      const inside = frames.filter((f) => LABEL in obj(f['declared_ms'], `frame ${String(f['frame'])}'s declared_ms`));
      expect(inside.length, `the transition's 1 s window holds at least 50 of the frames drawn at ${FPS} fps`).toBeGreaterThanOrEqual(50);
      const pass = inside.map((f) => {
        const at = `frame ${String(f['frame'])}`;
        expect(num(obj(f['declared_ms'], `${at}'s declared_ms`)[LABEL], `${at}'s declared ${LABEL}`), `${at} prices the pass at the pack's 0.015 ns a pixel over 1920 × 1080`).toBeCloseTo(declared, 9);
        const timed = obj(f['passes_ms'], `${at}'s passes_ms`)[LABEL];
        if (typeof timed !== 'number') throw Error(`BLOCKED: ${at} draws the transition but times no ${LABEL} pass: ${JSON.stringify(f['passes_ms'])}`);
        return timed;
      });
      return { pass: p95(pass), frame: p95(inside.map((f) => num(f['gpu_ms'], `frame ${String(f['frame'])}'s gpu_ms`))) };
    });
    const { fingerprint } = await benchmark();
    const machine = fingerprint();
    const loads = runs.map((r) => r.load);
    const idle = runs.map((r) => r.idle);
    await settle(ctx, machine, [
      await judge(`the transition pass's p95 GPU ms a frame against its declared ${declared.toFixed(6)} ms`, declared, runs.map((r) => r.value.pass), machine, loads, idle),
      await judge(`the transition's frames' p95 GPU ms against the ${CLASS} class's ${String(classGpu)} ms`, classGpu as number, runs.map((r) => r.value.frame), machine, loads, idle),
    ]);
  });
});
