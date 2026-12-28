import { describe, expect, it } from 'vitest';
import {
  DOC, TIMEOUT, arr, bench, binOf, box, inconclusive, load, median, none, obj, one, physics, prebuildPhysics, rayBytes, sceneDoc, show, sphere,
  useBuilds, useTemp, world, type JsonObject, type Vec3,
} from '../213/helpers.ts';
import { withoutLogic } from '../213/fixtures.ts';
import { CRITERIA, FUEL_PER_CALL, VOLLEY_WRITES, perItemNumber, runLogic, syncParams, volley } from './helpers.ts';

const ID = CRITERIA[3];
useBuilds(['show']);
prebuildPhysics();
const temp = useTemp();

const LEVEL = 'level';
const SHAPES = 2000;
const BALLS = 24;
const WALLS = 4;
const PILLARS = SHAPES - BALLS - WALLS - 1;
const QUERIES = 500;
const STEPS = 30;
const RUNS = 5;
const LIMIT_MS = 1.0;
const ITEMS = ['first', 'second'] as const;

function levelWorld(): JsonObject {
  let a = 3979;
  const next = (): number => { a = (Math.imul(a, 1103515245) + 12345) >>> 0; return a / 4_294_967_296; };
  const use = (shape: string): JsonObject => ({ shape, contact_material: 'stone' });
  const bodies: JsonObject = { floor: { kind: 'static', shapes: [use('floor')], pose: { pos: [0, -0.1, 0] } } };
  for (let i = 0; i < PILLARS;) {
    const x = -20 + 40 * next();
    const z = -20 + 40 * next();
    if (Math.hypot(x, z) < 1.5) continue;
    bodies[`p${String(i).padStart(4, '0')}`] = { kind: 'static', shapes: [use('pillar')], pose: { pos: [x, 1, z] } };
    i++;
  }
  for (const [id, shape, pos] of [['w_n', 'ns', [0, 1, 22]], ['w_s', 'ns', [0, 1, -22]], ['w_e', 'ew', [22, 1, 0]], ['w_w', 'ew', [-22, 1, 0]]] as const) {
    bodies[id] = { kind: 'static', shapes: [use(shape)], pose: { pos: [...pos] } };
  }
  for (let i = 0; i < BALLS; i++) {
    const t = (2 * Math.PI * i) / BALLS;
    bodies[`ball${String(i).padStart(2, '0')}`] = { kind: 'dynamic', shapes: [use('ball')], pose: { pos: [10 * Math.cos(t), 4 + 0.25 * i, 10 * Math.sin(t)] }, sleep: false };
  }
  return world({
    capacity: { bodies: SHAPES, shapes: SHAPES, joints: 0, contacts: 4096, particles: 0 },
    contact_materials: { stone: { friction: 0.5, restitution: 0.3, density: 1000 } },
    shapes: { floor: box([25, 0.1, 25]), pillar: box([0.2, 1, 0.2]), ns: box([23, 2, 0.5]), ew: box([0.5, 2, 23]), ball: sphere(0.2) },
    bodies,
  });
}
const levelScene = (evidence: string, logic: Parameters<typeof sceneDoc>[1]['logic']): JsonObject =>
  sceneDoc(evidence, { title: 'Two-item level', span: '2s', worlds: { [LEVEL]: levelWorld() }, logic });

function rays(): Buffer {
  return Buffer.concat(Array.from({ length: QUERIES }, (_, i) => {
    const t = (2 * Math.PI * i) / QUERIES;
    return rayBytes(0, -1, 100, [0, 1, 0] as Vec3, [Math.cos(t), 0, Math.sin(t)] as Vec3);
  }));
}

interface Reading { calls: number[][]; hits: number[][]; fuel: number[][]; ns: number[][]; worldHashes: string[] }
function twoItems(bin: string, what: string): Reading {
  const evidence = temp();
  const program = volley(rays(), QUERIES, 'level');
  const scene = levelScene(evidence, Object.fromEntries(ITEMS.map((id) => [id, { program, params: syncParams(QUERIES, { writes: VOLLEY_WRITES, budget: { fuel: 4_000_000 } }) }])));
  const { reply, steps } = runLogic(bin, evidence, DOC(31), scene, STEPS, what, { threads: 2, itemOrder: 'concurrent' });
  expect(reply['traps'] ?? [], `${what}: neither item traps`).toEqual([]);
  return {
    calls: ITEMS.map((id) => steps.map((s) => one(s, `${id}.calls`, what))),
    hits: ITEMS.map((id) => steps.map((s) => one(s, `${id}.hits`, what))),
    fuel: ITEMS.map((id) => steps.map((s) => perItemNumber(s, 'fuel', id, what))),
    ns: ITEMS.map((id) => steps.map((s) => perItemNumber(s, 'query_ns', id, what))),
    worldHashes: steps.map((s) => String(obj(s['world_hashes'], `${what}: step ${String(s['step'])}'s world_hashes`)[LEVEL])),
  };
}

describe(`${ID} two concurrent logic items asking 500 synchronous queries each in a step on a 2,000-shape level finish within 1.0 ms and change no physics state`, () => {
  it(`${ID} the two items' 500 queries each are answered every step with the level's state hashes equal to deep-physics' bake of the same world; the step's query time of both under 1.0 ms, judged on the reference Mac`, async () => {
    const bin = binOf('show');
    const got = twoItems(bin, 'the two volleys');
    const gaps: string[] = [];
    ITEMS.forEach((id, i) => {
      for (let k = 0; k < STEPS; k++) {
        if (got.calls[i]![k] !== QUERIES) gaps.push(`${id} step ${k}: ${got.calls[i]![k]} queries made, not ${QUERIES}`);
        if (got.hits[i]![k]! < QUERIES) gaps.push(`${id} step ${k}: ${got.hits[i]![k]} hits over ${QUERIES} rays inside four walls`);
        if (got.fuel[i]![k]! < QUERIES * FUEL_PER_CALL) gaps.push(`${id} step ${k}: fuel ${got.fuel[i]![k]}, under the ${QUERIES} × ${FUEL_PER_CALL} its queries charge`);
        if (!(got.ns[i]![k]! > 0)) gaps.push(`${id} step ${k}: query_ns ${got.ns[i]![k]}, no time read for its queries`);
      }
    });
    const evidence = temp();
    const idle = levelScene(evidence, {});
    const [baked] = physics([{ call: 'bake', scene: withoutLogic(idle), world: LEVEL, steps: 2 * STEPS, read: [] }]);
    const want = arr(baked!['step_hashes'], `deep-physics' bake of the level: ${show(baked).slice(0, 400)}`).map(String);
    got.worldHashes.forEach((h, k) => { if (h !== want[2 * k]) gaps.push(`step ${k} read the level with hash ${h}; deep-physics' bake without queries holds ${want[2 * k]} after ${2 * k} world steps`); });
    none(gaps, 'the two items\' queries and the level\'s state');

    const bn = await bench();
    const fingerprint = bn.fingerprint();
    const gate = bn.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint, loads: Array.from({ length: RUNS }, () => ({ start: load(), end: load() })) });
    if (gate.status !== 'PASS') inconclusive(`the 1.0 ms is judged only on a reference Mac at rest: ${gate.reason ?? gate.status}`);
    const release = binOf('show-release');
    const read = (): number => {
      const r = twoItems(release, 'the two volleys, release');
      return median(Array.from({ length: STEPS - 1 }, (_, j) => (r.ns[0]![j + 1]! + r.ns[1]![j + 1]!) / 1e6));
    };
    read();
    const runs: number[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let i = 0; i < RUNS; i++) {
      const start = load();
      runs.push(read());
      loads.push({ start, end: load() });
    }
    const j = bn.judgeLimit({ limit: LIMIT_MS, runs, fingerprint, loads });
    expect(j.status === 'FAIL' ? `${show(j.runs)} ms, ${j.reason ?? ''}` : '', 'the two items\' 1,000 queries a step take no more than 1.0 ms').toBe('');
    if (j.status !== 'PASS') inconclusive(`${j.status}: ${show(j.runs)} ms, ${j.reason ?? ''}`);
  }, TIMEOUT * 2);
});
