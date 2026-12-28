import { describe, it } from 'vitest';
import { none, useBuild, useFolders } from '../1938/helpers.ts';
import { blocked, useDir, useGpu } from '../423/helpers.ts';
import { probeHolds } from '../434/export/helpers.ts';
import { GlbWriter } from '../435/import/fixtures.ts';
import { admittedMesh, probeOne } from '../435/import/helpers.ts';
import { AC, TIMEOUT, assetsDoc, brief, exportOnce, exportedFile, isObject, readDecoded, type JsonObject } from './helpers.ts';

const show = useBuild();
const gpu = useGpu();
const folder = useFolders();
const dir = useDir();

const repeat = (v: number[], n: number): number[] => Array.from({ length: n }, () => v).flat();
function extrasSceneGlb(): Buffer {
  const w = new GlbWriter({
    scenes: [{ nodes: [0] }],
    materials: [{ name: 'material', pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] }, extras: { node_type: 'material' } }],
  });
  const attributes = {
    POSITION: w.positions([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]),
    NORMAL: w.floats(repeat([0, 1, 0], 4), 'VEC3'),
    TEXCOORD_0: w.floats([0, 0, 1, 0, 1, 1, 0, 1], 'VEC2'),
    TEXCOORD_1: w.floats([0, 0, 0.5, 0, 0.5, 0.5, 0, 0.5], 'VEC2'),
    COLOR_0: w.floats(repeat([1, 1, 1, 1], 4), 'VEC4'),
    JOINTS_0: w.accessor({ bufferView: w.view(Buffer.from(repeat([0, 1, 0, 0], 4))), componentType: 5121, count: 4, type: 'VEC4' }),
    WEIGHTS_0: w.floats(repeat([0.5, 0.5, 0, 0], 4), 'VEC4'),
  };
  w.json['meshes'] = [{ name: 'planemesh', primitives: [{ attributes, indices: w.indices([0, 2, 1, 0, 3, 2]), material: 0 }], extras: { node_type: 'planemesh' } }];
  w.json['nodes'] = [
    { name: 'node3d', children: [1, 2], extras: { node_type: 'node3d' } },
    { name: 'mesh_instance_3d', mesh: 0, skin: 0, extras: { node_type: 'mesh_instance_3d' } },
    { name: 'parent', children: [3], extras: { bone: 'i_am_parent_bone' } },
    { name: 'child', extras: { bone: 'i_am_child_bone' } },
  ];
  const ibm = Buffer.from(new Float32Array([...[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], ...[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]]).buffer);
  w.json['skins'] = [{ name: 'skeleton', joints: [2, 3], inverseBindMatrices: w.accessor({ bufferView: w.view(ibm), componentType: 5126, count: 2, type: 'MAT4' }) }];
  return w.build();
}

type Json = { [key: string]: any };
const named = (list: Json[], name: string): Json[] => list.filter((n) => typeof n['name'] === 'string' && (n['name'] === name || n['name'].endsWith(`#${name}`) || n['name'].endsWith(`/${name}`)));
const holds = (n: Json | undefined, key: string, value: string): boolean => isObject(n?.['extras']) && n['extras'][key] === value;

describe(`${AC[5]} upstream extras export-and-import checks and import-check counts, on our export`, () => {
  it(`${AC[5]} test_gltf_extras.h's node, mesh, material and bone extras survive our export and re-import, and the import check's UV set and vertex colour counts hold on the exported file`, () => {
    const evidence = folder();
    const e = exportOnce(show(), evidence, assetsDoc('extras-434', [{ item: 'scene', bytes: extrasSceneGlb() }], {}, evidence), {});
    const file = exportedFile(e, 'the extras scene');
    const d = readDecoded(file, 'the exported extras scene');
    const nodes = (d.json['nodes'] ?? []) as Json[];
    const failures: string[] = [];
    for (const [name, key, value] of [['node3d', 'node_type', 'node3d'], ['mesh_instance_3d', 'node_type', 'mesh_instance_3d']] as const) {
      if (!named(nodes, name).some((n) => holds(n, key, value))) failures.push(`no node named ${name} carries extras.${key} ${value}: ${brief(named(nodes, name).map((n) => n['extras'] ?? null))}`);
    }
    const instance = named(nodes, 'mesh_instance_3d').find((n) => typeof n['mesh'] === 'number');
    const mesh = instance ? d.json['meshes'][instance['mesh']] : undefined;
    if (!holds(mesh, 'node_type', 'planemesh')) failures.push(`mesh_instance_3d's mesh carries extras ${brief(mesh?.['extras'] ?? null)}, not node_type planemesh`);
    const material = mesh ? d.json['materials']?.[mesh['primitives'][0]['material']] : undefined;
    if (material?.['name'] !== 'material' || !holds(material, 'node_type', 'material')) failures.push(`the plane's material is ${brief(material ?? null)}, not material with extras.node_type material`);
    const skin = instance && typeof instance['skin'] === 'number' ? d.json['skins'][instance['skin']] : undefined;
    const joints = ((skin?.['joints'] ?? []) as number[]).map((j) => nodes[j]);
    for (const [k, name, value] of [[0, 'parent', 'i_am_parent_bone'], [1, 'child', 'i_am_child_bone']] as const) {
      const j = joints[k];
      if (!j || !named([j], name).length || !holds(j, 'bone', value)) failures.push(`skin joint ${k} is ${brief(j ?? null)}, not ${name} with extras.bone ${value}`);
    }
    const entry = probeOne(gpu(), dir(), file, 'the exported extras scene');
    admittedMesh(entry, 'the exported extras scene');
    failures.push(...probeHolds(file, entry, { uv_sets: 2, vertex_colors: 1 } as JsonObject));
    none(failures, `${AC[5]}: the extras scene through our export`);
  }, TIMEOUT);

  it(`${AC[5]} the upstream 3D suite's extras export cases (00_extras_scene.blend, id_props_export.blend) and its round-trip reference need that suite to run`, () => {
    blocked('the linked export cases are scenes in the upstream 3D suite\'s own file format, exported and dumped only by that suite, which this lane does not run', 'a decision to run the upstream 3D suite headless as a private runner (Check input: asset kinds: a free headless importer), so these cases export through it and our import check reads its files');
  }, TIMEOUT);
});
