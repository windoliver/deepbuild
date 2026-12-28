import { describe, expect, it } from 'vitest';
import { multiply, translation } from '../../1988/glb.ts';
import { none, readGltf, useDir, useGpu } from '../../423/helpers.ts';
import { runGpu } from '../../435/import/helpers.ts';
import { JOINT_ORDER_BONES, ORDER_ITEM_AT, jointOrderRig } from './fixtures.ts';
import { AC, CC0, TIMEOUT, assetDoc, bonesOf, evaluationCall, matrixOf, probeEach, putFile, rowsOf, skinnedOf, valueOf } from './helpers.ts';
import { largestGap, skinPoint, worldsAt } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const ITEM = 'rig';
const TOLERANCE = 1e-5;

describe(`${AC[4]} joints out of parent order, a non-joint ancestor, a transformed mesh node and repeated or empty names`, () => {
  it(`${AC[4]} the probe's bone table gives each of the six nodes one unique ID by the sanitizing rule: rig_root, bone_1, bone_2, node_3, body_mesh_, node_5`, () => {
    const [entry] = probeEach(gpu(), dir(), [putFile(dir(), jointOrderRig().bytes)]);
    const bones = bonesOf(entry!, 'the joint-order skin');
    expect(bones, `the joint-order skin's bones table, one row per node in node order:\n  ${JSON.stringify(bones)}`).toEqual(JOINT_ORDER_BONES);
  }, TIMEOUT);

  it(`${AC[4]} every node's world and every skinned vertex at the bind pose equal glTF's joint-matrix formula, the mesh node's own transform ignored, within ${TOLERANCE} m`, () => {
    const rig = jointOrderRig();
    const file = putFile(dir(), rig.bytes);
    const doc = assetDoc(dir(), 'joint-order', ITEM, file.sha, CC0, ORDER_ITEM_AT);
    const evaluate = [...JOINT_ORDER_BONES.map((b) => `items/${ITEM}#${b.id}/world`), `items/${ITEM}/skinned`];
    const [reply] = runGpu(gpu(), dir(), [evaluationCall({ doc, fps: 30, from: 0, frames: 1, evaluate, assets: { [file.sha]: file.path } })]).replies;
    const [row] = rowsOf(reply!, 'the joint-order skin at 0 s');
    const worlds = worldsAt(readGltf(rig.bytes), [], 0, translation(ORDER_ITEM_AT));
    const failures: string[] = [];
    for (const b of JOINT_ORDER_BONES) {
      const gap = largestGap(matrixOf(valueOf(row!, `items/${ITEM}#${b.id}/world`, 'the joint-order skin'), `${b.id}'s world`), worlds.get(b.node)!);
      if (!(gap <= TOLERANCE)) failures.push(`${ITEM}#${b.id} (node ${b.node}): its world is ${gap} m from the item's transform × the node's world in the file`);
    }
    const prims = skinnedOf(valueOf(row!, `items/${ITEM}/skinned`, 'the joint-order skin'), `items/${ITEM}/skinned`);
    expect(prims.map((p) => `${p.node}/${p.primitive}`), 'the skinned mesh is node body_mesh_, one primitive').toEqual(['body_mesh_/0']);
    rig.vertices.forEach((v, i) => {
      const want = skinPoint(v.p, v.joints.map((j, k) => ({ matrix: multiply(worlds.get(rig.skinJoints[j]!)!, rig.ibms![j]!), weight: v.weights[k]! })));
      const got = prims[0]!.positions[i];
      const gap = got ? largestGap(got, want) : Infinity;
      if (!(gap <= TOLERANCE)) failures.push(`vertex ${i}: skinned at ${JSON.stringify(got)}, where Σ w × (joint world × inverse bind) × v puts it at ${JSON.stringify(want)} (${gap} m off)`);
    });
    none(failures, 'the joint-order skin against glTF\'s joint-matrix formula');
  }, TIMEOUT);
});
