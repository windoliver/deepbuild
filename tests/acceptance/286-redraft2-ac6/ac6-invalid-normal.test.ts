import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { arr, failsNaming, leasedBuild, none, obj, type JsonValue } from '../526/gpu/helpers.ts';
import { REPO, TIMEOUT, frameOf, framesOf, isObject, plainLook, requireMetal, runGpu, shown, tilde, useBin, useDir, writeAsset, writeJson, type JsonObject } from '../528/bounds/helpers.ts';
import { ASSETS, FIRST_BAD, FLAPS, FLAP_IDS, FPS, FRAMES, NAN_STEPS, SLAB, colliderCall, flapAt, invalidNormalsDoc, isBad, nanEmission, slabAt, type Vertices } from './fixture.ts';

const ID = 'AC6 #286.5706b22b';
const TWIN = 'normal_invalid_written';
const CODE = 'operator.normal_invalid';
const POSITION_TOLERANCE = 1e-5;
const NORMAL_TOLERANCE = 1e-4;
const ITEMS = [...FLAP_IDS, SLAB];

const gpu = useBin('deep-gpu');
const dir = useDir();
const physics = usePhysics();

function usePhysics(): () => string {
  let folder = '';
  let error = '';
  beforeAll(() => {
    const target = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
    folder = mkdtempSync(join(tmpdir(), 'deep-286-physics-'));
    error = leasedBuild(['-p', 'deep-physics-rapier', '--bin', 'deep-physics'], REPO, target);
    if (error === '') copyFileSync(join(target, 'debug', 'deep-physics'), join(folder, 'deep-physics'));
  }, TIMEOUT);
  afterAll(() => { if (folder) rmSync(folder, { recursive: true, force: true }); });
  return () => { expect(error, 'deep-physics builds').toBe(''); return join(folder, 'deep-physics'); };
}

function view(out: string, name: string, doc: JsonObject, extra: JsonObject): JsonObject {
  const assets = Object.fromEntries(ASSETS.map((bytes) => writeAsset(out, bytes)).map((a) => [a.sha, a.path]));
  return { call: 'view3d', doc: writeJson(out, name, doc), look: plainLook(), size: [320, 240], fps: FPS, from: 0, targets: ['final'], assets, ...extra };
}
function drawn(planted?: string): Map<number, JsonObject> {
  const out = dir();
  const call = view(out, 'invalid-normals', invalidNormalsDoc(), { frames: FRAMES, capture: 'every', preskin: ITEMS, evaluate: ITEMS.map((id) => `items/${id}/skinned`) });
  return framesOf(runGpu(gpu(), out, [call], planted)[0]!, `the flaps and the slab${planted ? ` under ${planted}` : ''}`);
}

const rowsOf = (v: JsonValue | undefined, what: string): number[][] => arr(v, what).map((row, i) => arr(row, `${what}[${i}]`).map((x) => (typeof x === 'number' ? x : Number.NaN)));
function verticesOf(v: JsonValue | undefined, what: string): Vertices {
  const primitives = arr(v, what);
  expect(primitives.length, `${what} is the item's one primitive`).toBe(1);
  const primitive = obj(primitives[0], what);
  return { positions: rowsOf(primitive['positions'], `${what}: positions`), normals: rowsOf(primitive['normals'], `${what}: normals`) };
}
const fmt = (p: readonly number[]): string => `(${p.map((x) => x.toFixed(5)).join(', ')})`;
const off = (got: readonly number[] | undefined, want: readonly number[]): number => Math.max(...want.map((x, i) => Math.abs((got?.[i] ?? Number.NaN) - x)));
function gaps(got: number[][], want: number[][], tolerance: number, item: string, says: (v: number) => string): string[] {
  if (got.length !== want.length) return [`${item} has ${got.length} vertices, not ${want.length}`];
  return want.flatMap((w, v) => (off(got[v], w) <= tolerance ? [] : [`${item} vertex ${v} ${says(v)} ${fmt(got[v]!)}, not ${fmt(w)}`]));
}

function drawnFailures(frame: JsonObject, t: number): string[] {
  const read = obj(frame['preskin'], 'the frame\'s preskin');
  const flaps = FLAP_IDS.flatMap((id) => {
    const got = verticesOf(read[id], `preskin.${id}`);
    const want = flapAt(id, t, true);
    return [
      ...gaps(got.positions, want.positions, POSITION_TOLERANCE, id, () => 'draws at'),
      ...gaps(got.normals, want.normals, NORMAL_TOLERANCE, id, (v) => (isBad(v) ? `was written an invalid normal, and in place of its own draws` : 'draws the normal')),
    ];
  });
  return [...flaps, ...gaps(verticesOf(read[SLAB], `preskin.${SLAB}`).positions, slabAt(true), POSITION_TOLERANCE, SLAB, () => 'draws at')].map((f) => `t = ${t} s: ${f}`);
}
function checkFailures(frame: JsonObject, t: number): string[] {
  const values = obj(frame['values'], 'the frame\'s values');
  const flaps = FLAP_IDS.flatMap((id) => {
    const got = verticesOf(values[`items/${id}/skinned`], `items/${id}/skinned`);
    const want = flapAt(id, t, false);
    return [...gaps(got.positions, want.positions, POSITION_TOLERANCE, id, () => 'is checked at'), ...gaps(got.normals, want.normals, NORMAL_TOLERANCE, id, () => 'is checked with the normal')];
  });
  return [...flaps, ...gaps(verticesOf(values[`items/${SLAB}/skinned`], `items/${SLAB}/skinned`).positions, slabAt(false), POSITION_TOLERANCE, SLAB, () => 'is checked at')].map((f) => `t = ${t} s: ${f}`);
}
function noticeFailures(frame: JsonObject, t: number): string[] {
  const raised = (Array.isArray(frame['notices']) ? frame['notices'] : []).filter(isObject).filter((n) => n['code'] === CODE);
  const seen = raised.map((n) => `${String(n['op'])} on ${String(n['item'])} vertex ${String(n['vertex'])}`).sort();
  const want = FLAP_IDS.map((id) => `${FLAPS[id].op} on ${id} vertex ${FIRST_BAD}`).sort();
  return JSON.stringify(seen) === JSON.stringify(want) ? [] : [`t = ${t} s: ${CODE} is raised for [${seen.join('; ')}], not once each for [${want.join('; ')}]`];
}
function colliderFailures(): string[] {
  const run = spawnSync(physics(), [], { cwd: REPO, input: `${JSON.stringify(colliderCall(invalidNormalsDoc()))}\n`, encoding: 'utf8', timeout: 600_000, killSignal: 'SIGKILL' });
  expect(run.status, `deep-physics exits 0: ${tilde((run.stderr ?? '').slice(-1500))}`).toBe(0);
  const reply = JSON.parse(run.stdout) as JsonObject;
  expect(reply['ok'], `deep-physics builds the slab's collider: ${tilde(shown(reply))}`).toBe(true);
  const collider = obj(obj(reply['shapes'], 'the built shapes')[SLAB], 'the slab\'s collider');
  return gaps(rowsOf(collider['vertices'], 'the slab\'s collider vertices'), slabAt(false), POSITION_TOLERANCE, SLAB, () => 'collides at');
}
const perFrame = (frames: Map<number, JsonObject>, read: (frame: JsonObject, t: number) => string[]): string[] =>
  Array.from({ length: FRAMES }, (_, n) => read(frameOf(frames, n, 'the flaps and the slab'), n / FPS)).flat();

describe(`${ID} an invalid vertex normal keeps the vertex's own`, () => {
  it(`${ID} the operator that writes the NaN is one the check admits: its steps, written to emission by a pack's operator, are accepted, and by a composed one are refused with operator.value, naming the steps`, () => {
    requireMetal();
    const [pack, composed] = runGpu(gpu(), dir(), (['pack', 'composed'] as const).map((origin) => ({ call: 'check_operator', operator: nanEmission(origin) })));
    expect([pack!['outcome'], pack!['issues']], `the check accepts the pack's NaN steps: ${tilde(shown(pack))}`).toEqual(['accepted', []]);
    const refused = arr(composed!['issues'], 'the composed operator\'s issues').map((issue) => obj(issue, 'an issue'));
    expect(composed!['outcome'], `the check refuses the composed NaN steps: ${tilde(shown(composed))}`).toBe('refused');
    expect(refused.filter((i) => i['code'] === 'operator.value').map((i) => String(i['step'])).sort(), `operator.value names the steps that give the NaN's bits back as f32: ${tilde(shown(composed))}`).toEqual(NAN_STEPS);
  }, TIMEOUT);

  it(`${ID} on two waving flaps a composed operator's zero normals and a pack operator's NaN normals each keep the vertex's own normal and raise operator.normal_invalid once per operator and time, naming the first such vertex, while checks and a physics collider read the unmoved shape`, () => {
    requireMetal();
    const frames = drawn();
    none([...perFrame(frames, drawnFailures), ...perFrame(frames, noticeFailures), ...perFrame(frames, checkFailures), ...colliderFailures()], 'the flaps and the slab');
  }, TIMEOUT);

  it(`${ID} the planted program that writes the zero normal in place of the vertex's own fails, naming the item and the vertex`, () => {
    requireMetal();
    failsNaming(perFrame(drawn(TWIN), drawnFailures), [`flap_zero vertex ${FIRST_BAD} was written an invalid normal`], TWIN);
  }, TIMEOUT);
});
