import { describe, expect, it } from 'vitest';
import { translation } from '../../1988/glb.ts';
import { none, readGltf, useDir, useGpu } from '../../423/helpers.ts';
import { probeCall, probedOf, runGpu } from '../../435/import/helpers.ts';
import { CONFORMANCE, conformanceScene } from './fixtures.ts';
import {
  AC, CC0, TIMEOUT, admitted, assetDoc, evaluationCall, probeEach, putFile, refusedByFormat, refusedByLimit, rowsOf, sameIssueSet, skinnedOf, validatorErrors, valueOf, type Issue,
} from './helpers.ts';
import { largestGap, skinPoint, worldsAt } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const ITEM = 'leg';
const AT: [number, number, number] = [1, 0, 0];
const TOLERANCE = 1e-5;

describe(`${AC[8]} format conformance and our limits as separate fixtures (parity/io/gltf-conformance.scene)`, () => {
  it(`${AC[8]} negative and duplicate input times, a non-unit rotation key and a one-key CUBICSPLINE sampler are refused with the Khronos glTF Validator's codes, and a fifth influence, which the validator passes, is refused skin_influences`, async () => {
    const scene = conformanceScene();
    const names = [...Object.keys(scene.format_rules), ...Object.keys(scene.our_limits)];
    const rigs = names.map((name) => CONFORMANCE[name]!());
    const entries = probeEach(gpu(), dir(), rigs.map((r) => putFile(dir(), r.bytes)));
    const failures: string[] = [];
    for (const [k, name] of names.entries()) {
      const rule = scene.format_rules[name];
      const limit = scene.our_limits[name];
      const validator = await validatorErrors(rigs[k]!.bytes);
      if (rule && 'code' in rule) {
        const want: Issue[] = [{ code: rule.code, path: rule.path }];
        failures.push(...sameIssueSet(validator, want, `the Khronos glTF Validator's errors on ${name}`));
        failures.push(...refusedByFormat(entries[k]!, want, name));
      } else if (rule) {
        failures.push(...sameIssueSet(validator, [], `the Khronos glTF Validator's errors on ${name}`));
        failures.push(...admitted(entries[k]!, name));
      } else if (limit) {
        failures.push(...sameIssueSet(validator, [], `the Khronos glTF Validator's errors on ${name}`));
        failures.push(...refusedByLimit(entries[k]!, limit.code, limit.count, name));
      }
    }
    none(failures, 'the conformance fixtures against their codes and the Khronos glTF Validator');
  }, TIMEOUT);

  it(`${AC[8]} the skin with no inverseBindMatrices imports and poses with identity inverse binds: each vertex at Σ w × joint world × v, within ${TOLERANCE} m`, () => {
    const scene = conformanceScene();
    const name = Object.keys(scene.format_rules).find((n) => !('code' in scene.format_rules[n]!))!;
    const rig = CONFORMANCE[name]!();
    expect(rig.ibms, `${name} has no inverseBindMatrices`).toBeNull();
    const file = putFile(dir(), rig.bytes);
    const doc = assetDoc(dir(), 'no-ibm', ITEM, file.sha, CC0, AT);
    const { replies } = runGpu(gpu(), dir(), [
      probeCall({ [file.sha]: file.path }),
      evaluationCall({ doc, fps: 30, from: 0, frames: 1, evaluate: [`items/${ITEM}/skinned`], assets: { [file.sha]: file.path } }),
    ]);
    const failures = admitted(probedOf(replies[0]!, [file.sha], name).entries[0]!, name);
    const [row] = rowsOf(replies[1]!, `${name} at 0 s`);
    const worlds = worldsAt(readGltf(rig.bytes), [], 0, translation(AT));
    const prims = skinnedOf(valueOf(row!, `items/${ITEM}/skinned`, name), `items/${ITEM}/skinned`);
    expect(prims.length, `${name} skins one primitive`).toBe(1);
    rig.vertices.forEach((v, i) => {
      const want = skinPoint(v.p, v.joints.map((j, k) => ({ matrix: worlds.get(rig.skinJoints[j]!)!, weight: v.weights[k]! })));
      const got = prims[0]!.positions[i];
      const gap = got ? largestGap(got, want) : Infinity;
      if (!(gap <= TOLERANCE)) failures.push(`vertex ${i}: skinned at ${JSON.stringify(got)}, where identity inverse binds put it at ${JSON.stringify(want)} (${gap} m off)`);
    });
    none(failures, `${name} against glTF's joint-matrix formula with identity inverse binds`);
  }, TIMEOUT);
});
