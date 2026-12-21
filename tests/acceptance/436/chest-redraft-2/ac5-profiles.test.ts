import { describe, expect, it } from 'vitest';
import { none, useBuild } from '../../1938/helpers.ts';
import { accessorValues, transformPoint, worldMatrix } from '../../434/export/helpers.ts';
import { CHEST_EXPORT, CHEST_METALLIC, CRATES, SHEET_SIZE, chestDoc, chestRoughness, cratesDoc, sheetDoc } from './documents.ts';
import {
  AC, INSTANCING, TIMEOUT, at, brief, exportFor, extensionsOf, firstChannel, gltfOf, importerProfiles, mapBytes, meshNodes, meshTriangles, obj, offBy, refusesOf, shippedProfiles,
  trianglesOf, useKeptFolder, worldBox, type Gltf, type JsonObject, type Written,
} from './helpers.ts';

const show = useBuild();
const folder = useKeptFolder();
const KEEP: JsonObject = { keep: { ids: 'extras' } };

const spread = (points: number[][]): number[] => {
  const distances = points.flatMap((a, i) => points.slice(i + 1).map((b) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)));
  const most = Math.max(...distances);
  return distances.map((d) => d / most).sort((a, b) => a - b);
};
const instancedNodes = (g: Gltf) => meshNodes(g).filter(({ node }) => (node as { extensions?: JsonObject }).extensions?.[INSTANCING] !== undefined);

function crateFailures(w: Written): string[] {
  const refused = refusesOf(w.profile);
  const g = gltfOf(w);
  const failures = extensionsOf(g).filter((e) => refused.includes(e)).map((e) => `${w.profile.name}'s file uses ${e}, which its importer refuses`);
  const instanced = instancedNodes(g);
  if (!refused.includes(INSTANCING)) return instanced.length === 1 ? failures : [...failures, `${w.profile.name} reads instances, and its file has ${instanced.length} instanced nodes, not the instancer's one`];
  const places = new Map<number, Map<string, number[]>>();
  for (const { node, index } of meshNodes(g)) {
    const place = transformPoint(worldMatrix(g, index), [0, 0, 0]);
    places.set(node.mesh!, (places.get(node.mesh!) ?? new Map<string, number[]>()).set(place.map((v) => Math.round(v * 1e4)).join(), place));
  }
  const shared = [...places.values()].filter((points) => points.size === CRATES.length).map((points) => [...points.values()]);
  if (shared.length !== 1) return [...failures, `${w.profile.name} can't read instances, and its ${CRATES.length} crates aren't nodes sharing one mesh: places for each mesh ${brief([...places.values()].map((p) => p.size))}`];
  const off = offBy(spread(shared[0]!), spread(CRATES));
  return off <= 1e-5 ? failures : [...failures, `${w.profile.name}'s crates stand ${off} of the layout's width from the instancer's places`];
}

function capFailures(w: Written, cap: number): string[] {
  const name = w.profile.name;
  const counts = meshTriangles(w);
  if (!counts.length) return [`${name}'s file has no mesh`];
  const failures = counts.flatMap((n, k) => (n > cap ? [`${name}'s mesh ${k} has ${n} triangles, over its cap of ${cap}`] : []));
  if (!w.path.endsWith('.glb')) return failures;
  const box = worldBox(gltfOf(w));
  const sides = box.max.map((v, k) => v - box.min[k]!).sort((a, b) => b - a);
  const want = [...SHEET_SIZE].sort((a, b) => b - a).map((s) => s / Math.max(...SHEET_SIZE));
  return offBy(sides.map((s) => s / sides[0]!), want) <= 0.01 ? failures : [...failures, `${name}'s sheet measures ${brief(sides)}, not in the source's proportions ${brief(SHEET_SIZE)}`];
}

function facesOfLod0(g: Gltf): { centre: number[]; uv: number[] }[] {
  const lod0 = (g.json.meshes ?? []).map((m, k) => ({ m, n: trianglesOf(g, k) })).sort((a, b) => b.n - a.n)[0]!.m.primitives[0]!;
  const material = g.json.materials![lod0.material!] as unknown as JsonObject;
  const set = Number(at(material, 'pbrMetallicRoughness', 'baseColorTexture', 'texCoord') ?? 0);
  const [positions, uvs, order] = [lod0.attributes['POSITION']!, lod0.attributes[`TEXCOORD_${set}`]!, lod0.indices!].map((a) => accessorValues(g, a));
  const mean = (values: number[], width: number, corner: number[]): number[] => Array.from({ length: width }, (_, k) => corner.reduce((s, v) => s + values[width * v + k]!, 0) / 3);
  return Array.from({ length: order!.length / 3 }, (_, f) => order!.slice(3 * f, 3 * f + 3)).map((corner) => ({ centre: mean(positions!, 3, corner), uv: mean(uvs!, 2, corner) }));
}

async function separateMapFailures(w: Written, laidOut: Gltf): Promise<string[]> {
  const name = w.profile.name;
  const maps = obj(w.row['maps'], `receipt.outputs.${name}.maps`);
  const files = ['roughness', 'metallic'].map((m) => String(maps[m]));
  if (new Set(files).size !== 2) return [`${name} needs separate roughness and metalness maps, and both are ${files[0]}`];
  const [roughness, metallic] = await Promise.all(files.map((f) => firstChannel(mapBytes(w, f), `${name}'s ${f}`)));
  let [rough, metal] = [0, 0];
  for (const { centre, uv } of facesOfLod0(laidOut)) {
    rough = Math.max(rough, Math.abs(roughness!.at(uv) - chestRoughness(centre)));
    metal = Math.max(metal, Math.abs(metallic!.at(uv) - CHEST_METALLIC));
  }
  return [
    ...(rough <= 0.03 ? [] : [`${name}'s roughness map is up to ${rough} from the chest's roughness`]),
    ...(metal <= 0.03 ? [] : [`${name}'s metalness map is up to ${metal} from the chest's metalness ${CHEST_METALLIC}`]),
  ];
}

describe(`AC5 ${AC[5]} each profile's file keeps to what its importer reads`, () => {
  it(`AC5 ${AC[5]} no profile's file uses an extension its row refuses, and where that is instancing the 24 crates are 24 nodes sharing one mesh at the instancer's places`, () => {
    const evidence = folder();
    const profiles = importerProfiles(show(), evidence);
    expect(profiles.filter((p) => refusesOf(p).includes(INSTANCING)).length, `shipped profiles whose importer can't read instances (geometry.refuses names ${INSTANCING})`).toBeGreaterThan(0);
    const { outputs } = exportFor(show(), evidence, cratesDoc(), profiles, KEEP);
    none([...outputs.values()].flatMap(crateFailures), `AC5 ${AC[5]}: the crates' files`);
  }, TIMEOUT);

  it(`AC5 ${AC[5]} a profile with a triangle cap keeps every mesh of a sheet over it at or under the cap, and one that needs separate roughness and metalness maps gets the chest's two maps`, async () => {
    const evidence = folder();
    const profiles = shippedProfiles(show(), evidence);
    const capped = profiles.filter((p) => typeof at(p.row, 'geometry', 'max_triangles') === 'number');
    const separate = profiles.filter((p) => at(p.row, 'textures', 'orm') === 'separate');
    expect([capped.length > 0, separate.length > 0], 'the shipped profiles include one with a triangle cap (geometry.max_triangles) and one with textures.orm separate').toEqual([true, true]);
    const failures: string[] = [];
    for (const p of capped) {
      const cap = Number(at(p.row, 'geometry', 'max_triangles'));
      const own = folder();
      failures.push(...capFailures(exportFor(show(), own, sheetDoc(own, cap), [p], KEEP).outputs.get(p.name)!, cap));
    }
    const plain = profiles.filter((p) => p.name === 'gltf');
    const { outputs } = exportFor(show(), evidence, chestDoc(evidence), [...new Set([...plain, ...separate])], CHEST_EXPORT);
    for (const p of separate) failures.push(...await separateMapFailures(outputs.get(p.name)!, gltfOf(outputs.get('gltf')!)));
    none(failures, `AC5 ${AC[5]}: the capped and separate-map profiles`);
  }, TIMEOUT);
});
