import { join } from 'node:path';
import { describe, it } from 'vitest';
import { none, useDir, useGpu } from '../../423/helpers.ts';
import { AC, TIMEOUT, VALIDATOR_FILES, admitted, probeEach, refusedByFormat, sha256, validatorTestFolders, type Issue } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

interface Report { issues: { messages: { code: string; severity: number; pointer: string }[] } }

describe(`${AC[9]} the Khronos glTF Validator's animation, animation_data and skin test folders at ${VALIDATOR_FILES.commit.slice(0, 10)}`, () => {
  it(`${AC[9]} every .gltf there imports when its .report.json lists no error, and otherwise is refused with exactly the report's error codes at its pointers`, async () => {
    const files = await validatorTestFolders(join(dir(), 'data'));
    const reports = new Map(files.filter((f) => f.name.endsWith('.report.json')).map((f) => [f.path.replace(/\.report\.json$/, ''), JSON.parse(f.bytes.toString('utf8')) as Report]));
    const gltfs = files.filter((f) => f.name.endsWith('.gltf'));
    const entries = probeEach(gpu(), dir(), gltfs.map((f) => ({ sha: sha256(f.bytes), path: f.path })));
    const failures = gltfs.flatMap((f, i) => {
      const label = `${f.folder}/${f.name}`;
      const errors: Issue[] = reports.get(f.path)!.issues.messages.filter((m) => m.severity === 0).map((m) => ({ code: m.code, path: m.pointer }));
      return errors.length === 0 ? admitted(entries[i]!, label) : refusedByFormat(entries[i]!, errors, label);
    });
    none(failures, `the ${gltfs.length} validator test files against their expected reports`);
  }, TIMEOUT);
});
