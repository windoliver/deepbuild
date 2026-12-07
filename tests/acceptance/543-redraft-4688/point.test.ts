import { describe, expect, it } from 'vitest';
import {
  DOC, Script, TEST_MS, appendedOf, binOf, flat, judged, mean, none, obj, prebuild, presented, runTimed, scenario, seeded, show, timingOf, useTemp,
  type JsonObject, type Reading,
} from './helpers.ts';

prebuild(['deep-show', true]);
const temp = useTemp();

const D = DOC(1);
const FRAME: [number, number] = [1000, 800];
const SIDE = 4096;
const CLICKS = 2;
const LIMIT_NS = 100_000;

function plateDoc(): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 300, 300], target: [0, 0, 0], fov: 60, near: 0.1, far: 10_000 } },
    ground: { kind: 'plate@1', params: { terrain: { height: '0.0001 * position.x * position.z', size: [SIDE, SIDE], spacing: 1, tile: 64, lod_levels: 1 } } },
  };
  return {
    format: 1, profile: 'scene', title: '#543 terrain point budget', description: 'A 4,097 × 4,097 sample terrain plate under a point control: a #543 budget fixture.', size: FRAME, seed: 543, camera: 'cam',
    transport: { span: '60s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', input: '^1' } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${k}`, ...item }])),
    controls: { aim: { kind: 'point', class: 'document', label: 'Aim', role: 'application', on: 'ground' } },
  };
}

function aims(): [number, number][] {
  const rand = seeded(543_001);
  return Array.from({ length: CLICKS }, () => [Math.round(300 + 400 * rand()), Math.round(300 + 250 * rand())]);
}

function oneRun(bin: string, what: string): Reading {
  const s = new Script();
  s.present(D, plateDoc());
  const clicks = aims().map((p) => s.click(p, 50));
  const run = runTimed(bin, scenario(temp(), D, FRAME, s.calls), what);
  presented(run.replies[0]!, `${what}: the terrain plate`);
  const failures: string[] = [];
  const ns: number[] = [];
  clicks.forEach(([down, up], k) => {
    const pressed = appendedOf(run.replies[down]!).filter((e) => e['control'] === 'aim');
    const ground = pressed.map((e) => flat(obj(e['value'] ?? null, `${what}: click ${k + 1}'s entry value`)['ground'])).find((g) => g.length === 3);
    if (!ground) failures.push(`click ${k + 1}: the press writes no entry of aim with a ground point on the plate: ${show(run.replies[down], 600)}`);
    ns.push(timingOf(run.replies[down]!, 'point_ns', `${what}: click ${k + 1}'s press`), timingOf(run.replies[up]!, 'point_ns', `${what}: click ${k + 1}'s release`));
  });
  none(failures, `${what}: each press on the plate resolves to a ground point`);
  return { ns: mean(ns), run };
}

describe('#543.f5ff3dd2 a point on a 4,097 × 4,097 terrain plate', () => {
  it('#543.f5ff3dd2 a point on a 4,097 × 4,097 terrain plate resolves in under 0.1 ms at the gesture, judged on five runs after warm-up', (ctx) => {
    const bin = binOf('deep-show', true);
    oneRun(bin, 'the warm-up run');
    const readings = [1, 2, 3, 4, 5].map((k) => oneRun(bin, `run ${k} of ${CLICKS} clicks on the plate`));
    expect(readings.every((r) => Number.isFinite(r.ns) && r.ns > 0), 'each run reads a time per point').toBe(true);
    judged(ctx, `a point's ground on the 4,097 × 4,097 plate, the mean of ${2 * CLICKS} gestures a run`, LIMIT_NS, readings);
  }, TEST_MS); // deadline: six deep-show runs, each evaluating the 16.8 million sample plate at its present and at each of four gestures; this only turns a hang into a failure
});
