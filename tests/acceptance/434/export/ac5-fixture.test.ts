import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { none, putEvidence, useBuild, useFolders } from '../../1938/helpers.ts';
import { useDir, useGpu } from '../../423/helpers.ts';
import { admittedMesh, probeOne } from '../../435/import/helpers.ts';
import { ATTRIBUTES, CURVE_KEYS, EXTRAS, UV_SETS, VERTEX_COLORS, lidGlb } from './fixture.ts';
import {
  AC, CAMERA, TIMEOUT, arr, brief, exportReplies, geometryHash, isObject, nodesOfItem, obj, probeHolds, readGlb, receiptOf, roundtripRows, sceneOf,
  validate, validatorFailures, writtenFile, type JsonObject, type JsonValue,
} from './helpers.ts';

const show = useBuild();
const gpu = useGpu();
const folder = useFolders();
const dir = useDir();

function typedMismatches(where: string, got: JsonValue | undefined, want: JsonObject): string[] {
  if (!isObject(got)) return [`${where} carries no extras object, where the asset's are ${brief(want)}`];
  return Object.entries(want).flatMap(([k, v]) => (JSON.stringify(got[k]) === JSON.stringify(v) && typeof got[k] === typeof v ? [] : [`${where}'s extras.${k} is ${brief(got[k])}, the asset's ${brief(v)}`]));
}
const holdsAll = (got: JsonValue | undefined, want: JsonObject): boolean => typedMismatches('', got, want).length === 0;

function namesKeyAndValues(failures: string[], key: string, expected: number, found: number): boolean {
  return failures.some((f) => f.includes(key) && new RegExp(`\\b${expected}\\b`).test(f) && new RegExp(`\\b${found}\\b`).test(f));
}

describe(`${AC[5]} an exported fixture validates, keeps its geometry hashes and typed extras, and the import check reads UV sets, vertex colours and curve tangents`, () => {
  it(`${AC[5]} the lid asset exports with no validator errors, its primitive's geometry hash equal before and after, its extras kept with their JSON types, and the import check's uv_sets and vertex_colors holding on the exported file`, async () => {
    const evidence = folder();
    const source = lidGlb();
    const sha = putEvidence(evidence, source);
    const sourceHash = geometryHash(readGlb(source, 'the lid asset'), 0, 0, ATTRIBUTES);
    const document = sceneOf('lid-434', {
      cam: CAMERA,
      chest: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    }, { assets: { lid: { sha256: sha, kind: 'mesh', license: { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' } } } });
    const out = join(evidence, 'lid.glb');
    const [reply] = exportReplies(show(), evidence, document, [{ out }]);
    const receipt = receiptOf(reply!, 'the lid');
    const file = writtenFile(out, receipt, 'lid.glb');
    const failures = validatorFailures(receipt, file, evidence, await validate(file, 'lid.glb'));
    const g = readGlb(file, 'lid.glb');
    const rows = roundtripRows(receipt).filter((r) => r.item === 'chest');
    if (rows.length !== 1) failures.push(`the round trip lists ${rows.length} primitives of chest, where the asset has one: ${brief(receipt['roundtrip'])}`);
    for (const r of rows) {
      if (r.hash !== sourceHash) failures.push(`chest's round-trip hash is ${r.hash}, not the asset primitive's geometry hash ${sourceHash}`);
      const p = g.json.meshes?.[r.mesh]?.primitives[r.primitive];
      if (!p) { failures.push(`chest's row names mesh ${r.mesh} primitive ${r.primitive}, which the file lacks`); continue; }
      const missing = ATTRIBUTES.filter((a) => p.attributes[a] === undefined);
      if (missing.length) failures.push(`the exported primitive lacks ${missing.join(', ')}`);
      else if (geometryHash(g, r.mesh, r.primitive, ATTRIBUTES) !== sourceHash) failures.push(`the exported primitive re-imports to geometry hash ${geometryHash(g, r.mesh, r.primitive, ATTRIBUTES)}, not the asset's ${sourceHash}`);
    }
    const named = nodesOfItem(g, 'chest').map((n) => g.json.nodes![n]!);
    if (!named.some((n) => isObject(n.extras) && String(n.extras['id']).split('#')[0] === 'chest' && n.extras['kind'] === 'mesh.asset@1')) failures.push(`no node named by chest carries extras {id: chest, kind: mesh.asset@1}: ${brief(named as unknown as JsonValue)}`);
    const lidNode = named.find((n) => holdsAll(n.extras, EXTRAS.node));
    if (!lidNode) failures.push(...typedMismatches('the node of the asset\'s lid', named.find((n) => n.mesh !== undefined)?.extras, EXTRAS.node));
    if (!(g.json.meshes ?? []).some((m) => holdsAll(m.extras, EXTRAS.mesh))) failures.push(...typedMismatches('the lid mesh', g.json.meshes?.[rows[0]?.mesh ?? 0]?.extras, EXTRAS.mesh));
    if (!(g.json.materials ?? []).some((m) => holdsAll(m.extras, EXTRAS.material))) failures.push(...typedMismatches('the lacquer material', g.json.materials?.[0]?.extras, EXTRAS.material));
    const entry = probeOne(gpu(), dir(), file, 'the exported lid');
    admittedMesh(entry, 'the exported lid');
    failures.push(...probeHolds(file, entry, { uv_sets: UV_SETS, vertex_colors: VERTEX_COLORS }));
    none(failures, `${AC[5]}: the exported lid`);
  }, TIMEOUT);

  it(`${AC[5]} the import check takes uv_sets, vertex_colors and curve_tangents from the file and the probe's report, passing the lid's and failing each mismatch naming the key, the expected and the found value`, () => {
    const source = lidGlb();
    const entry = probeOne(gpu(), dir(), source, 'the lid asset');
    admittedMesh(entry, 'the lid asset');
    const meshes = arr(entry['meshes'], 'the probe entry\'s meshes').map((m, i) => obj(m, `meshes[${i}]`));
    expect(meshes.map((m) => [m['uv_sets'], m['vertex_colors']]), 'the probe reports each mesh\'s UV and colour sets').toEqual([[UV_SETS, VERTEX_COLORS]]);
    expect(entry['curve_tangents'], 'the probe reports the CUBICSPLINE keys').toBe(CURVE_KEYS);
    none(probeHolds(source, entry, { uv_sets: UV_SETS, vertex_colors: VERTEX_COLORS, curve_tangents: CURVE_KEYS }), 'the lid\'s own counts');
    const fails: string[] = [];
    const cases: [string, JsonObject, number, number][] = [
      ['uv_sets', { uv_sets: 3 }, 3, UV_SETS],
      ['vertex_colors', { vertex_colors: 2 }, 2, VERTEX_COLORS],
      ['curve_tangents', { curve_tangents: 5 }, 5, CURVE_KEYS],
    ];
    for (const [key, expectKeys, expected, found] of cases) {
      const failures = probeHolds(source, entry, expectKeys);
      if (!namesKeyAndValues(failures, key, expected, found)) fails.push(`expect ${key}: ${expected} on the lid (${found}) gives ${brief(failures)}, naming none of ${key}, ${expected} and ${found}`);
    }
    const doctored: JsonObject = { ...entry, meshes: meshes.map((m) => ({ ...m, uv_sets: 1 })) };
    const lied = probeHolds(source, doctored, { uv_sets: UV_SETS });
    if (!namesKeyAndValues(lied, 'uv_sets', UV_SETS, 1)) fails.push(`a report of 1 UV set for the lid's 2 gives ${brief(lied)}, naming none of uv_sets, 2 and 1`);
    none(fails, `${AC[5]}: the import check's new expect keys`);
  }, TIMEOUT);
});
