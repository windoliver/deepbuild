import { describe, it } from 'vitest';
import { failsNaming, inconclusive, isObject, none, useDir, type JsonObject, type JsonValue } from '../../423/helpers.ts';
import { probeCall, probedOf, putFile } from '../../435/import/helpers.ts';
import { readAccessor, readGlb, type Glb } from '../../1988/glb.ts';
import { runGpu } from '../../526-redraft-b/helpers.ts';
import { requireMetal, useBin } from '../../526/gpu/helpers.ts';
import { refusedByFormat } from '../../526/import/helpers.ts';
import { LAYOUTS, layoutsScene } from './fixtures.ts';
import { AC, ITEM, TIMEOUT, evaluatedOf, largestGap, layoutDoc, probeEach, sameF32, shownRow, view3d, type Planted } from './helpers.ts';
import { meshNodes, morphedPrimitives, unit } from './reference.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const EXAMPLE = 'gltf-example';
const TOLERANCE = 1e-5;
const PATH = `items/${ITEM}/skinned`;

interface State { label: string; weights: Record<string, number> | null; values: number[] }
const STATES: State[] = [
  { label: 'the file\'s own weights 0.5 and 1.75', weights: null, values: [0.5, 1.75] },
  { label: 'weights 1.75 and 0.5', weights: { 0: 1.75, 1: 0.5 }, values: [1.75, 0.5] },
  { label: 'weights 0.5 and 0.5', weights: { 0: 0.5, 1: 0.5 }, values: [0.5, 0.5] },
  { label: 'weights 1.75 and 1.75', weights: { 0: 1.75, 1: 1.75 }, values: [1.75, 1.75] },
];

const said = (v: JsonValue | undefined): string => JSON.stringify(v ?? null).slice(0, 600);

function probeFailures(entry: JsonObject): string[] {
  const spec = layoutsScene().imports[EXAMPLE]!;
  if (entry['code'] !== undefined) return [`${EXAMPLE} was refused ${String(entry['code'])} at ${String(entry['path'])}: ${String(entry['what'])}`];
  const failures: string[] = [];
  const mesh = isObject(entry['probe']) && isObject(entry['probe']['mesh']) ? entry['probe']['mesh'] : {};
  const rows = Array.isArray(mesh['targets']) ? mesh['targets'].filter(isObject) : [];
  const row = rows.find((r) => r['mesh'] === 0);
  if (!row) failures.push(`${EXAMPLE}: probe.mesh.targets has no row for mesh 0: ${said(mesh['targets'])}`);
  else {
    if (row['count'] !== spec.targets) failures.push(`${EXAMPLE}: probe.mesh.targets counts ${said(row['count'])} targets on mesh 0, not ${spec.targets}`);
    if (!(Array.isArray(row['dropped']) && row['dropped'].includes('COLOR_0'))) failures.push(`${EXAMPLE}: probe.mesh.targets' row for mesh 0 doesn't list COLOR_0 in its dropped: ${said(row)}`);
  }
  const dropped = Array.isArray(entry['dropped']) ? entry['dropped'].filter(isObject) : [];
  for (const d of spec.dropped) {
    if (!dropped.some((x) => x['primitive'] === d.primitive && x['input'] === d.input)) failures.push(`${EXAMPLE}: the probe's dropped has no {primitive: "${d.primitive}", input: "${d.input}"}: ${said(entry['dropped'])}`);
  }
  return failures;
}

function stateFailures(reply: JsonObject, s: State, g: Glb, node: number, warned: boolean): string[] {
  const how = `${EXAMPLE} at ${s.label}`;
  if (reply['code'] === 'unsupported_platform' || reply['code'] === 'gpu_unavailable') inconclusive(`${how}: view3d answers ${String(reply['code'])}`);
  if (reply['code'] !== undefined) return [`${how}: view3d refused the document ${String(reply['code'])}: ${String(reply['what'])}`];
  const frame = Array.isArray(reply['frames']) && isObject(reply['frames'][0]) ? reply['frames'][0] : {};
  const values = isObject(frame['values']) ? frame['values'] : {};
  if (!Array.isArray(values[PATH])) return [`${how}: ${PATH} is ${said(values[PATH])}, not the evaluated primitives`];
  const got = evaluatedOf(values[PATH]!, `${how}: ${PATH}`);
  const primitives = g.json['meshes'][0]['primitives'] as { attributes: Record<string, number>; targets?: unknown[] }[];
  const failures: string[] = [];
  morphedPrimitives(g, node, s.values).forEach((want, k) => {
    const prim = got.find((e) => e.primitive === k);
    if (!prim || prim.positions.length !== want.positions.length) { failures.push(`${how}: primitive ${k} reports ${prim ? prim.positions.length : 'no'} vertices, not ${want.positions.length}`); return; }
    const untargeted = primitives[k]!.targets === undefined;
    const base = (semantic: string): number[][] => readAccessor(g, primitives[k]!.attributes[semantic]!);
    want.positions.forEach((v, i) => {
      if (untargeted && !sameF32(prim.positions[i]!, base('POSITION')[i]!)) failures.push(`${how}: primitive ${k}, which has no targets, moves vertex ${i} to ${shownRow(prim.positions[i]!)}, not its base ${shownRow(base('POSITION')[i]!)} bit for bit`);
      const gap = largestGap(prim.positions[i]!, v);
      if (!untargeted && !(gap <= TOLERANCE)) failures.push(`${how}: primitive ${k} vertex ${i} is at ${shownRow(prim.positions[i]!)}, ${gap} from the f64 reference ${shownRow(v)}`);
    });
    want.normals?.forEach((n, i) => {
      const normal = prim.normals?.[i];
      if (!normal) { failures.push(`${how}: primitive ${k} reports no normal for vertex ${i}`); return; }
      if (untargeted && !sameF32(normal, base('NORMAL')[i]!)) failures.push(`${how}: primitive ${k}, which has no targets, turns vertex ${i}'s normal to ${shownRow(normal)}, not its base ${shownRow(base('NORMAL')[i]!)} bit for bit`);
      const gap = largestGap(unit(normal), n);
      if (!untargeted && !(gap <= TOLERANCE)) failures.push(`${how}: primitive ${k} vertex ${i}'s normal points along ${shownRow(unit(normal))}, ${gap} from the f64 reference ${shownRow(n)}`);
    });
  });
  if (warned) {
    const receipt = isObject(reply['receipt']) ? reply['receipt'] : {};
    const warnings = Array.isArray(receipt['warnings']) ? receipt['warnings'].filter(isObject) : [];
    if (!warnings.some((w) => w['item'] === ITEM && JSON.stringify(w).includes('COLOR_0'))) failures.push(`${how}: the receipt holds no warning on the item ${ITEM} naming COLOR_0: ${said(receipt['warnings'])}`);
  }
  return failures;
}

function exampleFailures(planted?: Planted): string[] {
  const bytes = LAYOUTS[EXAMPLE]!();
  const file = putFile(dir(), bytes);
  const g = readGlb(bytes);
  const assets = { [file.sha]: file.path };
  const calls = [
    probeCall(assets),
    ...STATES.map((s, k) => view3d({ doc: layoutDoc(dir(), `layouts-${k}`, file.sha, s.weights), fps: 30, from: 0, frames: 1, evaluate: [PATH], assets }, { imports: true, receipt: true })),
  ];
  const [probed, ...views] = runGpu(gpu(), dir(), calls, planted);
  const failures = probeFailures(probedOf(probed!, [file.sha], EXAMPLE).entries[0]!);
  STATES.forEach((s, k) => failures.push(...stateFailures(views[k]!, s, g, meshNodes(g)[0]!, k === 0)));
  return failures;
}

describe(`${AC[4]} morph layouts as glTF's own example lays them out (parity/io/gltf-morph-layouts.scene)`, () => {
  it(`${AC[4]} the example imports with two targets, its positions and normals at weights 0.5 and 1.75 match the f64 reference within ${TOLERANCE}, its primitive with no targets keeps its base bit for bit at every weight, and its COLOR_0 deltas are listed in the probe's dropped with a warning naming the item; planted imports that count the targetless primitive or morph it fail`, () => {
    requireMetal();
    none(exampleFailures(), `${EXAMPLE} imported and evaluated`);
    failsNaming(exampleFailures('targets_count_strict'), ['MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT'], 'targets_count_strict');
    failsNaming(exampleFailures('untargeted_primitive_morphed'), ['primitive 0'], 'untargeted_primitive_morphed');
  }, TIMEOUT);

  it(`${AC[4]} the twin whose third primitive has one target is refused MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT naming the mesh, and the twin whose target moves NORMAL on a primitive without normals is refused MESH_PRIMITIVE_MORPH_TARGET_NO_BASE_ACCESSOR`, () => {
    const scene = layoutsScene();
    const names = Object.keys(scene.refused);
    const entries = probeEach(gpu(), dir(), names.map((n) => putFile(dir(), LAYOUTS[n]!())));
    const failures = names.flatMap((n, k) => {
      const want = scene.refused[n]!;
      const entry = entries[k]!;
      const out = refusedByFormat(entry, [{ code: want.code, path: want.path }], n);
      if (want.names_mesh && entry['code'] !== undefined && !String(entry['what'] ?? '').includes(scene.mesh)) out.push(`${n}: the refusal doesn't name the mesh ${scene.mesh}: ${said(entry['what'])}`);
      return out;
    });
    none(failures, 'the two twins of glTF\'s example');
  }, TIMEOUT);
});
