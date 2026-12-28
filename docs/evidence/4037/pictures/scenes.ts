import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';
import {
  ISSUE_FIELDS, PLANTED, SLIDES, SLIDE_STEPS, TIMEOUT, activeEdgesCall, ask, bakeCall, flatField, flatFloor, meshShape, onWasm32, prebuild,
  shuffledAndRotated, slideStates, slideWorld, stepHashesOf, type JsonObject,
} from '../../tests/acceptance/4037/helpers.ts';
import {
  SLIDERS, STEPS as STEP_STEPS, STEP_HEIGHT, depthIntoGround, bakeCall as stepBake, meshShape as stepShape, nonManifoldSeamMesh, slidingWorld, statesOf, stepMesh,
} from '../../tests/acceptance/4037/redraft-ac2-a/helpers.ts';

prebuild();

const REPO = join(import.meta.dirname, '..', '..');
const BASES = { main: 'f933c6fb74', pre2238: '154fa80ff2' } as const;
type Side = 'branch' | 'twin' | keyof typeof BASES;
const out: Record<string, unknown> = { bases: BASES };
const r5 = (x: number) => Number(x.toFixed(5));

function onBase(side: keyof typeof BASES, calls: JsonObject[]): JsonObject[] {
  const bin = join(REPO, 'target', 'evidence-4037', side, 'deep-physics');
  const run = spawnSync(bin, [], { input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (run.status !== 0) throw Error(`${side}: ${run.stderr}`);
  return run.stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l) as JsonObject);
}
const withoutFields = (w: JsonObject): JsonObject => {
  const c = structuredClone(w) as { shapes: Record<string, Record<string, unknown>> };
  for (const s of Object.values(c.shapes)) { delete s['active_edge_angle_deg']; delete s['enhanced_internal_edge_removal']; }
  return c as unknown as JsonObject;
};
const run = (side: Side, calls: JsonObject[]): JsonObject[] =>
  side === 'branch' ? ask(calls) : side === 'twin' ? ask(calls, PLANTED) : onBase(side, calls.map((c) => ({ ...c, world: withoutFields(c['world'] as JsonObject) })));

const SIDES: Side[] = ['branch', 'twin', 'main', 'pre2238'];

function slides() {
  const grounds = { mesh: meshShape(flatFloor(), ISSUE_FIELDS), field: flatField() };
  out['slides'] = Object.fromEntries(Object.entries(grounds).map(([g, ground]) => [g, Object.fromEntries(SIDES.map((side) => {
    const replies = run(side, SLIDES.map((s) => bakeCall(slideWorld(ground, s.mover, s.ccd))));
    return [side, SLIDES.map((s, i) => ({
      mover: s.mover, ccd: s.ccd,
      states: slideStates(replies[i], `${g} ${side}`).map((q) => [r5(q.pos[0]), r5(q.pos[1]), r5(Math.hypot(q.linear[0], q.linear[2]))]),
    }))];
  }))]));
}

function step() {
  const w = slidingWorld(stepShape(stepMesh(), { active_edge_angle_deg: 5, enhanced_internal_edge_removal: true }), -3);
  out['step'] = Object.fromEntries((['branch', 'main', 'pre2238'] as Side[]).map((side) => {
    const [baked] = run(side, [stepBake(w)]);
    return [side, Object.fromEntries(SLIDERS.map((s) => [s.id, statesOf(baked!, s.id, STEP_STEPS + 1, side).map((q) => [r5(q.pos[0]), r5(q.pos[1]), r5(q.linear[0]), r5(q.linear[1]), r5(depthIntoGround(s, q.pos, q.rot, STEP_HEIGHT))])]))];
  }));
  const [flags] = ask([activeEdgesCall(w)]);
  out['stepFlags'] = (flags!['shapes'] as JsonObject)['ground'];
}

function flagsOf() {
  const nm = slidingWorld(stepShape(nonManifoldSeamMesh(), { active_edge_angle_deg: 5, enhanced_internal_edge_removal: true }), -3);
  const floor = slideWorld(meshShape(flatFloor(), ISSUE_FIELDS), 'cube', false);
  const [a, b] = ask([activeEdgesCall(floor), activeEdgesCall(nm)]);
  out['flags'] = { floor: (a!['shapes'] as JsonObject)['floor'], nonManifold: (b!['shapes'] as JsonObject)['ground'] };
  out['nonManifoldMesh'] = nonManifoldSeamMesh();
  out['floorMesh'] = flatFloor();
  out['stepMesh'] = stepMesh();
}

function order() {
  const worlds = [
    ['floor', slideWorld(meshShape(flatFloor(), ISSUE_FIELDS), 'cube', false)],
    ['floor-shuffled', slideWorld(meshShape(shuffledAndRotated(flatFloor(), 4037), ISSUE_FIELDS), 'cube', false)],
  ] as const;
  const calls = worlds.flatMap(([, w]) => [activeEdgesCall(w), bakeCall(w)]);
  const read = (replies: JsonObject[]) => worlds.map(([name], i) => {
    const steps = stepHashesOf(replies[2 * i + 1], SLIDE_STEPS, name);
    return { name, flags: ((replies[2 * i]!['shapes'] as JsonObject)['floor'] as JsonObject)['hash'], first: steps[0], last: steps.at(-1), count: steps.length, all: steps };
  });
  const x64 = join(REPO, 'target', 'x64-4037', 'replies');
  const linux = worlds.flatMap(([name]) => ['active_edges', 'bake'].map((k) => JSON.parse(readFileSync(join(x64, `${name}.${k}.json`), 'utf8')) as JsonObject));
  const machines = { arm64: read(ask(calls)), wasm32: read(onWasm32(calls)), x86_64: read(linux) };
  out['order'] = {
    triangles: shuffledAndRotated(flatFloor(), 4037).triangles,
    machines: Object.fromEntries(Object.entries(machines).map(([m, rows]) => [m, rows.map(({ all, ...r }, i) => ({ ...r, sameAsArm64: all.every((h, k) => h === machines.arm64[i]!.all[k]) }))])),
  };
}

it('bakes the #4037 evidence scenes', () => {
  slides();
  step();
  flagsOf();
  order();
  writeFileSync(new URL('./scenes.json', import.meta.url), JSON.stringify(out));
}, 4 * TIMEOUT);
