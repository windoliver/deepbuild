import { describe, it } from 'vitest';
import {
  AC4, TIMEOUT, arr, drawnFrame, f32, failsNaming, isObject, materialOf, mentions, meshItem, none, obj, operator, refusedWithCode, requireMetal, runGpu,
  sceneDoc, shown, step, tilde, useBin, useDir, vec3, view3d, writeAsset, writeJson, type JsonObject, type JsonValue, type Planted,
} from './helpers.ts';
import { LID, WAVE, patchGlb } from './patch.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const patch = patchGlb();
const ITEM = 'patch_mesh';
const MISSING = '_blink';
const LIFT = 0.02;
const SWAY = 0.01;
const TOLERANCE = 1e-5;
const WANT = [{ mesh: 0, name: LID, type: 'f32' }, { mesh: 0, name: WAVE, type: 'vec3' }];

const attribute = (name: string, type: 'f32' | 'vec3'): JsonObject => ({ from: { attribute: { name, domain: 'point' } }, type });
const readsAttributes = (lid: string): JsonObject => operator(`Lifts each vertex ${LIFT} m per unit of ${lid} and moves it ${SWAY} m per unit of ${WAVE}, before skinning.`, {
  space: 'bind', offsetMax: 0.05,
  inputs: { lid: attribute(lid, 'f32'), wave: attribute(WAVE, 'vec3') },
  steps: {
    ly: step('mul@1', { a: 'lid', b: LIFT }), zero: f32(0), up: step('compose@1', { x: 'zero', y: 'ly', z: 'zero' }),
    wv: step('mul@1', { a: 'wave', b: SWAY }), o: step('add@1', { a: 'up', b: 'wv' }), c: vec3([0.8, 0.5, 0.4]),
  },
  outputs: { vertex_offset: 'o', base_color: 'c' },
});
const wanted = (v: number): number[] => {
  const p = patch.positions[v]!; const w = patch.wave[v]!;
  return [p[0]! + SWAY * w[0]!, p[1]! + LIFT * patch.lid[v]! + SWAY * w[1]!, p[2]! + SWAY * w[2]!];
};
const fmt = (p: readonly number[]): string => `(${p.map((x) => x.toFixed(6)).join(', ')})`;

interface Run { probe: JsonObject; reads: JsonObject; missing: JsonObject }
function run(planted?: Planted): Run {
  const out = dir();
  const asset = writeAsset(out, patch.glb);
  const assets = { [asset.sha]: asset.path };
  const scene = (lid: string): string =>
    writeJson(out, `reads${lid}`, sceneDoc(`patch-reads${lid}`, { reads: readsAttributes(lid), reads_mat: materialOf('reads'), [ITEM]: meshItem(asset.sha, 'reads_mat') }, asset.sha));
  const [probe, reads, missing] = runGpu(gpu(), out, [
    { call: 'probe', files: assets },
    view3d({ doc: scene(LID), assets, extra: { capture: [], preskin: [ITEM] } }),
    view3d({ doc: scene(MISSING), assets, extra: { capture: [], preskin: [ITEM] } }),
  ], planted);
  return { probe: probe!, reads: reads!, missing: missing! };
}

function probeFailures(reply: JsonObject): string[] {
  if (reply['code'] !== undefined) return [`the probe call is refused ${String(reply['code'])}: ${tilde(shown(reply, 800))}`];
  const entry = obj(arr(reply['probes'], 'the probe reply: probes')[0], 'the probe reply: probes[0]');
  if (entry['code'] !== undefined) return [`the probe refuses the patch ${String(entry['code'])} at ${String(entry['path'])}: ${String(entry['what'])}`];
  const mesh = isObject(entry['probe']) && isObject(entry['probe']['mesh']) ? entry['probe']['mesh'] : {};
  const rows = Array.isArray(mesh['attributes']) ? mesh['attributes'] : [];
  const key = (r: JsonValue): string => (isObject(r) ? JSON.stringify([r['mesh'], r['name'], r['type']]) : JSON.stringify(r));
  const got = new Set(rows.map(key));
  const want = new Set(WANT.map((a) => JSON.stringify([a.mesh, a.name, a.type])));
  return [
    ...WANT.filter((a) => !got.has(JSON.stringify([a.mesh, a.name, a.type]))).map((a) => `probe.mesh.attributes has no row {mesh: ${a.mesh}, name: ${a.name}, type: ${a.type}}: it is ${shown(mesh['attributes'] ?? null, 600)}`),
    ...[...got].filter((k) => !want.has(k)).map((k) => `probe.mesh.attributes lists ${k}, which is not one of the patch's application-specific attributes ${LID} (f32) and ${WAVE} (vec3)`),
  ];
}
function readFailures(reply: JsonObject): string[] {
  const frame = drawnFrame(reply, `the bind-space operator reading ${LID} and ${WAVE} on ${ITEM}`);
  if (typeof frame === 'string') return [frame];
  const preskin = isObject(frame['preskin']) ? frame['preskin'][ITEM] : undefined;
  const entries = Array.isArray(preskin) ? preskin.filter(isObject) : [];
  if (entries.length !== 1) return [`frame 0's preskin.${ITEM} holds ${entries.length} primitives, not the patch's one, so no vertex shows what ${LID} and ${WAVE} did: ${shown(frame['preskin'] ?? null, 600)}`];
  const rows = Array.isArray(entries[0]!['positions']) ? entries[0]!['positions'] : [];
  if (rows.length !== patch.positions.length) return [`preskin.${ITEM} reads back ${rows.length} vertices, not the patch's ${patch.positions.length}, so ${LID} and ${WAVE} can't be read on every vertex`];
  return patch.positions.flatMap((_, v) => {
    const r = rows[v];
    const p = Array.isArray(r) && r.length === 3 && r.every((x) => typeof x === 'number') ? (r as number[]) : null;
    const want = wanted(v);
    const off = p ? Math.max(...want.map((x, c) => Math.abs(p[c]! - x))) : Infinity;
    return off <= TOLERANCE ? [] : [`${ITEM} vertex ${v} reads back at ${p ? fmt(p) : shown(r ?? null)}, ${fmt(want)} wanted from ${LID} ${patch.lid[v]!.toFixed(4)} and ${WAVE} ${fmt(patch.wave[v]!)} (off by ${off})`];
  });
}

function missingFailures(reply: JsonObject): string[] {
  if (!refusedWithCode(reply)) return [`the operator reading ${MISSING}, which ${ITEM}'s mesh lacks, is not refused at check: ${tilde(shown(reply, 600))}`];
  return [ITEM, MISSING].filter((name) => !mentions(reply, name)).map((name) => `the refusal of ${MISSING} on ${ITEM} doesn't name ${name}: ${tilde(shown(reply, 800))}`);
}

describe(`${AC4} a mesh asset's own vertex attributes, probed and read in bind space`, () => {
  it(`${AC4} a skinned glb carrying ${LID} (f32) and ${WAVE} (vec3) lists both with their types in probe.mesh.attributes, a bind-space operator reading them moves each of its 49 vertices by that vertex's own values in the pre-skin read-back, and one reading ${MISSING}, which the mesh lacks, is refused at check naming ${ITEM} and ${MISSING}`, () => {
    requireMetal();
    const r = run();
    none([...probeFailures(r.probe), ...readFailures(r.reads), ...missingFailures(r.missing)], `${LID} and ${WAVE} probed and read on every vertex, ${MISSING} refused`);
  }, TIMEOUT);

  it(`${AC4} the planted import drops_app_attributes, which drops application-specific attributes, fails the probe listing and the per-vertex read, naming ${LID} and ${WAVE}`, () => {
    requireMetal();
    const r = run('drops_app_attributes');
    failsNaming([...probeFailures(r.probe), ...readFailures(r.reads)], [LID, WAVE], '--planted drops_app_attributes');
  }, TIMEOUT);
});
