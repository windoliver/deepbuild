import { describe, it } from 'vitest';
import { none, useBuild, useFolders } from '../1938/helpers.ts';
import { useDir, useGpu } from '../423/helpers.ts';
import { hashesOverCarriedAttributes, readGlb, roundtripRows } from '../434/export/helpers.ts';
import { admittedMesh, probeOne } from '../435/import/helpers.ts';
import {
  AC, TIMEOUT, VALIDATOR_REPO, VALIDATOR_TOOL, assetsDoc, boundsOf, brief, errorsOf, exportOnce, exportedFile, glb, isObject, localOf, multiply, packGltf,
  pinnedValidator, readDecoded, receiptOf, upstreamFile, upstreamJson, type JsonObject, type M4,
} from './helpers.ts';

const show = useBuild();
const gpu = useGpu();
const folder = useFolders();
const dir = useDir();

const ROUNDTRIP = { commit: '0a185570987c77ae54d4f77fa7888f08609e2b96', dir: 'tests/files/io_tests/gltf/roundtrip' };
const CASE = {
  gltf: { ...ROUNDTRIP, path: `${ROUNDTRIP.dir}/test_roundtrip.gltf`, sha256: 'c0ae9ee149aceb52d2b6cd06db29f3b7d4d3c86e40070c3d0c907a2ce6ce6e79', size: 14493 },
  bin: { ...ROUNDTRIP, path: `${ROUNDTRIP.dir}/test_roundtrip.bin`, sha256: 'aa3aed9b6bed297c7fa0b6f0b449cd9dbc1e514a18189b2ffeb9c59c2c953b5d', size: 98984 },
  albedo: { ...ROUNDTRIP, path: `${ROUNDTRIP.dir}/texture/Albedo.png`, sha256: '11496a6b862f6b36fdf1759a67028bed30f6ec9f09145432b5a3c24b5209aa95', size: 18853 },
};
const UNBLOCK = 'fetch the upstream round-trip case (test_roundtrip.gltf, test_roundtrip.bin and texture/Albedo.png at 0a18557098) from its large-file store once and place each file at ~/.cache/deepbuild-acceptance/upstream/<its SHA-256>';
const REFERENCE = {
  cube: { indices: 36, position: { min: [-1, -1, -1], max: [1, 1, 1] }, targets: [{ min: [0, 0, -0.623], max: [0.602, 1.261, 0] }, { min: [-1.418, 0, 0], max: [0, 0.491, 0.333] }], names: ['Key 1', 'Key 2'] },
  suzanne: { indices: 2904, position: { min: [-1.367, -0.984, -0.852], max: [1.367, 0.984, 0.852] }, targets: [{ min: [0, 0, 0], max: [0, 2, 0] }], names: ['Key 1'] },
  baseColor: [0.1, 0.2, 0.3, 1],
  joints: 2,
  suzanneAt: [-4, 0, 0],
  triangles: 980,
};
const VALID = {
  gltf: { ...VALIDATOR_REPO, path: 'test/base/data/mesh/valid.gltf', sha256: 'f62aa653ffd9722dc6996c9ab4ddaa47c6682b65a049610230ded68ec1421cf9', size: 2178 },
  report: { ...VALIDATOR_REPO, path: 'test/base/data/mesh/valid.gltf.report.json', sha256: '1ecda4fa4854ef42063dd32d0d6d05231283d4756c4e863b34efd67247ab17c6', size: 895 },
};

type Json = { [key: string]: any };
const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
function worldOf(json: Json, node: number): M4 {
  const parent = (json['nodes'] as Json[]).findIndex((n) => (n['children'] ?? []).includes(node));
  const local = localOf(json['nodes'][node]);
  return parent < 0 ? local : multiply(worldOf(json, parent), local);
}

describe(`${AC[1]} upstream round-trip and validator cases, exported by deep-show and re-imported`, () => {
  it(`${AC[1]} the upstream round-trip case exports with no validator errors and keeps the reference dump's rounded geometry, targets, skin, material, extras and placement`, async () => {
    const json = JSON.parse((await upstreamFile(CASE.gltf, UNBLOCK)).toString('utf8')) as JsonObject;
    const source = packGltf(json, await upstreamFile(CASE.bin, UNBLOCK), { 'texture/Albedo.png': await upstreamFile(CASE.albedo, UNBLOCK) });
    const evidence = folder();
    const e = exportOnce(show(), evidence, assetsDoc('roundtrip-434', [{ item: 'roundtrip', bytes: source }], {}, evidence), {});
    const file = exportedFile(e, 'the round-trip case');
    const failures = errorsOf(await pinnedValidator(file, 'roundtrip.glb')).map((m) => `the pinned validator reports ${String(m['code'])} at ${String(m['pointer'])}`);
    const d = readDecoded(file, 'the exported round-trip case');
    const meshes = (d.json['meshes'] ?? []) as Json[];
    for (const [name, want] of [['Cube', REFERENCE.cube], ['Suzanne', REFERENCE.suzanne]] as const) {
      const at = meshes.findIndex((m) => m['primitives'].some((p: Json) => typeof p['indices'] === 'number' && d.json['accessors'][p['indices']]['count'] === want.indices));
      if (at < 0) { failures.push(`${name}: no exported primitive has the reference's ${want.indices} indices`); continue; }
      const p = (meshes[at]!['primitives'] as Json[]).find((q) => typeof q['indices'] === 'number' && d.json['accessors'][q['indices']]['count'] === want.indices)!;
      const position = boundsOf(d.read(p['attributes']['POSITION']), 3);
      if (!same(position.min, want.position.min) || !same(position.max, want.position.max)) failures.push(`${name}: POSITION spans ${brief(position)} rounded, the reference ${brief(want.position)}`);
      const targets = (p['targets'] ?? []) as Json[];
      if (targets.length !== want.targets.length) failures.push(`${name}: ${targets.length} morph targets, the reference ${want.targets.length}`);
      targets.slice(0, want.targets.length).forEach((t, k) => {
        const b = boundsOf(d.read(t['POSITION']), 3);
        if (!same(b.min, want.targets[k]!.min) || !same(b.max, want.targets[k]!.max)) failures.push(`${name}: target ${k}'s POSITION deltas span ${brief(b)} rounded, the reference ${brief(want.targets[k])}`);
      });
      if (JSON.stringify(meshes[at]!['extras']?.['targetNames']) !== JSON.stringify(want.names)) failures.push(`${name}: extras.targetNames is ${brief(meshes[at]!['extras']?.['targetNames'])}, the reference ${brief(want.names)}`);
      if (name === 'Cube') {
        const color = (d.json['materials']?.[p['material']]?.['pbrMetallicRoughness']?.['baseColorFactor'] ?? []) as number[];
        if (!same(color.map((c) => Number(c.toFixed(3))), REFERENCE.baseColor)) failures.push(`Cube: its material's baseColorFactor is ${brief(color)}, the reference ${brief(REFERENCE.baseColor)}`);
        const drawn = ((d.json['nodes'] ?? []) as Json[]).filter((n) => n['mesh'] === at);
        if (!drawn.some((n) => isObject(n['extras']) && n['extras']['extras_float'] === 1)) failures.push(`Cube: no node drawing it carries extras.extras_float 1: ${brief(drawn.map((n) => n['extras'] ?? null))}`);
        if (!drawn.some((n) => typeof n['skin'] === 'number' && d.json['skins'][n['skin']]['joints'].length === REFERENCE.joints)) failures.push(`Cube: no node drawing it is skinned to ${REFERENCE.joints} joints`);
      } else {
        const node = ((d.json['nodes'] ?? []) as Json[]).findIndex((n) => n['mesh'] === at);
        const t = node < 0 ? [] : worldOf(d.json, node).slice(12, 15).map((v) => Number(v.toFixed(3)) + 0);
        if (!same(t, REFERENCE.suzanneAt)) failures.push(`Suzanne: its node sits at ${brief(t)}, the reference ${brief(REFERENCE.suzanneAt)}`);
      }
    }
    const mesh = admittedMesh(probeOne(gpu(), dir(), file, 'the exported round-trip case'), 'the exported round-trip case');
    if (mesh['triangles'] !== REFERENCE.triangles) failures.push(`the re-import draws ${brief(mesh['triangles'])} triangles, the reference's meshes ${REFERENCE.triangles}`);
    none(failures, `${AC[1]}: the upstream round-trip case through our export`);
  }, TIMEOUT);

  it(`${AC[1]} the validator's own valid.gltf exports with the errors its stored report gives, and each round-trip row's hash is the source primitive's geometry hash`, async () => {
    const upstream = await upstreamJson(VALID.gltf);
    const report = await upstreamJson(VALID.report);
    const source = glb({ ...upstream, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'valid', mesh: 0 }] });
    const evidence = folder();
    const e = exportOnce(show(), evidence, assetsDoc('valid-434', [{ item: 'valid', bytes: source }], {}, evidence), {});
    const file = exportedFile(e, 'valid.gltf');
    const failures: string[] = [];
    const stored = (report['issues'] as JsonObject)['numErrors'];
    const own = await pinnedValidator(file, 'valid.glb');
    if (own.errors !== stored) failures.push(`the pinned validator reads ${own.errors} errors in our file, upstream's report ${brief(stored)}: ${brief(errorsOf(own))}`);
    const v = receiptOf(e)['validator'];
    if (!isObject(v) || v['tool'] !== VALIDATOR_TOOL || v['errors'] !== stored) failures.push(`receipt.validator is ${brief(v)}, not ${VALIDATOR_TOOL} with ${brief(stored)} errors`);
    const sourceHashes = hashesOverCarriedAttributes(readGlb(source, 'valid.gltf as a .glb'), 0, 0);
    const g = readGlb(file, 'the exported valid.gltf');
    const rows = roundtripRows(receiptOf(e)).filter((r) => r.item === 'valid');
    if (rows.length !== 1) failures.push(`the round trip lists ${rows.length} rows for valid, where its mesh has one primitive`);
    for (const r of rows) {
      if (!sourceHashes.has(r.hash)) failures.push(`valid's round-trip hash ${r.hash} is no geometry hash of the source primitive`);
      if (!g.json.meshes?.[r.mesh]?.primitives[r.primitive] || !hashesOverCarriedAttributes(g, r.mesh, r.primitive).has(r.hash)) failures.push(`valid's round-trip hash ${r.hash} is no geometry hash of the exported mesh ${r.mesh} primitive ${r.primitive}`);
    }
    none(failures, `${AC[1]}: valid.gltf through our export`);
  }, TIMEOUT);
});
