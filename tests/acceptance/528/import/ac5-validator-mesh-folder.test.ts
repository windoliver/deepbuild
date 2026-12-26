import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { failsNaming, none, sha256, useDir, type JsonObject } from '../../423/helpers.ts';
import { useBin } from '../../526/gpu/helpers.ts';
import { admitted, refusedByFormat, sameIssueSet } from '../../526/import/helpers.ts';
import { AC, TIMEOUT, VALIDATOR_FILES, judgedByGltfText, morphFiles, probeEach, warningsOf, type MorphFile, type Planted } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const UNEQUAL = 'morph_unequal_targets_count.gltf';

function folderFailures(files: MorphFile[], planted?: Planted): string[] {
  const entries = probeEach(gpu(), dir(), files.map((f) => ({ sha: f.sha, path: f.path })), planted);
  return files.flatMap((f, i) => {
    const { errors } = judgedByGltfText(f.gltf, f.report);
    return errors.length === 0 ? admitted(entries[i]!, f.name) : refusedByFormat(entries[i]!, errors, f.name);
  });
}

describe(`${AC[5]} the morph files of the Khronos glTF Validator's test/base/data/mesh folder at ${VALIDATOR_FILES.commit.slice(0, 10)}`, () => {
  it(`${AC[5]} each morph file imports or is refused with exactly its report's errors, except the MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT messages that count a primitive with no targets against the others, so ${UNEQUAL} is refused only at /meshes/0/primitives/1/targets; a planted import that keeps the validator's old count fails, naming ${UNEQUAL}`, async () => {
    const files = await morphFiles(join(dir(), 'mesh'));
    expect(files.map((f) => f.name).sort(), 'the folder\'s morph files').toEqual([
      'morph_attribute_invalid_count.gltf', 'morph_attribute_no_base.gltf', 'morph_bufferview_target_override.gltf', 'morph_position_accessor_no_bounds.gltf',
      UNEQUAL, 'morph_weights_wrong_count.gltf', 'unresolved_morph_positions.gltf',
    ]);
    const unequal = files.find((f) => f.name === UNEQUAL)!;
    expect(judgedByGltfText(unequal.gltf, unequal.report).errors, `${UNEQUAL}: the errors glTF's text still makes`).toEqual([{ code: 'MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT', path: '/meshes/0/primitives/1/targets' }]);
    none(folderFailures(files), 'the morph files against their reports, as glTF\'s text now reads');
    failsNaming(folderFailures(files, 'targets_count_strict'), [UNEQUAL], 'targets_count_strict');
  }, TIMEOUT);

  it(`${AC[5]} ${UNEQUAL}'s second mesh, whose primitives with targets agree on two, imports on its own, and the validator's messages that count its primitive with no targets become the entry's warnings`, async () => {
    const unequal = (await morphFiles(join(dir(), 'mesh'))).find((f) => f.name === UNEQUAL)!;
    const meshes = unequal.gltf['meshes'] as JsonObject[];
    const alone = Buffer.from(JSON.stringify({ ...unequal.gltf, meshes: [meshes[1]!] }));
    const path = join(dir(), 'second-mesh-alone.gltf');
    writeFileSync(path, alone);
    const want = judgedByGltfText(unequal.gltf, unequal.report).warnings
      .filter((w) => w.path.startsWith('/meshes/1/'))
      .map((w) => ({ code: w.code, path: w.path.replace('/meshes/1/', '/meshes/0/') }));
    expect(want, 'the report counts the second mesh\'s targetless primitive against both its others').toHaveLength(2);
    const [entry] = probeEach(gpu(), dir(), [{ sha: sha256(alone), path }]);
    const failures = admitted(entry!, 'the second mesh alone');
    if (failures.length === 0) failures.push(...sameIssueSet(warningsOf(entry!, 'the second mesh alone'), want, 'the second mesh alone: its warnings'));
    none(failures, 'the second mesh of the validator\'s unequal-count file on its own');
  }, TIMEOUT);
});
