import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, useBuild, useFolders } from '../../1938/helpers.ts';
import { CAMERA, accessorValues, readGlb, receiptOf, sceneOf, transformPoint, worldMatrix, type Gltf } from '../../434/export/helpers.ts';
import { box, glb } from '../../444/fixtures/planted/mesh.mjs';
import {
  AC, TIMEOUT, exportCall, exportedReplies, importedSamples, nearestErrors, profileOutput, putInStore,
  type ImportedSample, type JsonObject, type V3,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const STEP_RATE = 120;
const SPAN_STEPS = 60;
const SAMPLED_STEPS = Array.from({ length: 20 }, (_, k) => 20 + 2 * k);
const TOLERANCE = 1e-4;
const WALL = 'lab.wall';

function fractureIntoStore(store: string): string {
  const mesh = glb([box('wall', [-1, 0, -0.1], [1, 1, 0.1])]);
  const r = spawnSync(process.execPath, [join(REPO, 'packages/jobs/asset-tools/mesh/run-fracture.mjs')], {
    input: JSON.stringify({ params: { method: 'voronoi', sites: 12, seed: 436, hulls: { max_points: 16 } }, inputs: { mesh: mesh.toString('base64') } }),
    encoding: 'utf8', maxBuffer: 1 << 30,
  });
  expect(r.status, `the fracture job exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const outputs = (JSON.parse(r.stdout) as { outputs: Record<string, string> }).outputs;
  putInStore(store, Buffer.from(outputs['pieces']!, 'base64'));
  putInStore(store, Buffer.from(outputs['source']!, 'base64'));
  return putInStore(store, Buffer.from(outputs['fracture']!, 'base64'));
}

function struckWall(asset: string): JsonObject {
  const lab: JsonObject = {
    kind: 'physics.world@1', dimensions: 3, step_rate: STEP_RATE, substeps: 4, gravity: [0, 0, 0], seed: 436, mode: 'dynamic',
    capacity: { bodies: 64, shapes: 64, joints: 16, contacts: 4096, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { stone: { friction: 0.6, restitution: 0, density: 2400 }, iron: { friction: 0.5, restitution: 0, density: 7800 } },
    shapes: { ball: { kind: 'sphere', radius: 0.3 } },
    bodies: { ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'iron' }], pose: { pos: [0, 0.5, -0.45] }, velocity: { linear: [0, 0, 10] }, sleep: false } },
    breakables: { wall: { pieces: asset, load: 'contact', at: { pos: [0, 0, 0] }, contact_material: 'stone', strength: { per_level: [1000] }, max_active: 64 } },
  };
  return sceneOf('debris-436', { cam: CAMERA }, { transport: { span: `${SPAN_STEPS / STEP_RATE}s`, frame_rate: [STEP_RATE, 1] }, worlds: { lab } });
}

const pieceOf = (name: string): string | undefined => (name.startsWith(`${WALL}.`) ? name.split('#')[0] : undefined);

function piecesInFile(g: Gltf): Map<string, V3[]> {
  const pieces = new Map<string, V3[]>();
  (g.json.nodes ?? []).forEach((n, i) => {
    const piece = pieceOf(n.name ?? '');
    if (!piece || n.mesh === undefined) return;
    const m = worldMatrix(g, i);
    const points = pieces.get(piece) ?? [];
    for (const p of g.json.meshes![n.mesh]!.primitives) {
      const pos = accessorValues(g, p.attributes['POSITION']!);
      for (let k = 0; k < pos.length; k += 3) points.push(transformPoint(m, pos.slice(k, k + 3)) as V3);
    }
    pieces.set(piece, points);
  });
  return pieces;
}

function piecesImported(s: ImportedSample): Map<string, V3[]> {
  const pieces = new Map<string, V3[]>();
  for (const o of s.objects) {
    const piece = pieceOf(o.name);
    if (piece) pieces.set(piece, [...(pieces.get(piece) ?? []), ...o.points]);
  }
  return pieces;
}

describe(`${AC[14]} fracture debris exports as one node per piece with keyed transforms that match the physics bake`, () => {
  it(`${AC[14]} a struck wall's debris, exported through the blender profile and imported headless by Blender through the private runner, puts every piece within 1e-4 m of the physics bake at 20 sampled times`, async () => {
    const evidence = folder();
    const scratch = folder();
    const document = struckWall(fractureIntoStore(evidence));
    const file = join(scratch, 'debris-blender.glb');
    const stills = SAMPLED_STEPS.map((s) => join(scratch, `still-${s}.glb`));
    const [clip, ...baked] = exportedReplies(show(), evidence, document, [
      exportCall(join(scratch, 'debris.glb'), { clips: { debris: { span: [0, SPAN_STEPS / STEP_RATE], sample: [STEP_RATE, 1], loop: false } }, outputs: { debris: { profile: 'blender', file } } }),
      ...SAMPLED_STEPS.map((s, k) => exportCall(stills[k]!, {}, s / STEP_RATE)),
    ]);
    profileOutput(clip!, 'debris', 'blender', file);
    const samples = await importedSamples(file, SAMPLED_STEPS.map((s) => s / STEP_RATE), STEP_RATE);
    const failures: string[] = [];
    SAMPLED_STEPS.forEach((step, k) => {
      receiptOf(baked[k]!, `the still export at step ${step}`);
      expect(existsSync(stills[k]!), `the still export at step ${step} wrote its file`).toBe(true);
      const bake = piecesInFile(readGlb(readFileSync(stills[k]!), `the still at step ${step}`));
      const imported = piecesImported(samples[k]!);
      if (bake.size < 2) failures.push(`step ${step}: the physics bake shows ${bake.size} debris pieces of ${WALL}, not the struck wall's debris`);
      for (const [piece, want] of bake) {
        const got = imported.get(piece);
        if (!got?.length) { failures.push(`step ${step}: ${piece} is in the physics bake but not in the import`); continue; }
        const off = Math.max(nearestErrors(got, want).worst, nearestErrors(want, got).worst);
        if (!(off <= TOLERANCE)) failures.push(`step ${step} (t = ${(step / STEP_RATE).toFixed(6)} s): ${piece} is ${off.toExponential(3)} m from the physics bake`);
      }
    });
    expect(failures, `every debris piece matches the physics bake within 1e-4 m at the 20 sampled times:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
  }, TIMEOUT);
});
