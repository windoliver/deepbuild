import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CAMERA, exportReplies, markBox, receiptOf, sceneOf } from '../../434/export/helpers.ts';
import {
  AC, TIMEOUT, askLane, asksOf, brief, checkOf, deepShow, fileFor, freeImport, importFixture, isObject, laneOf, outputReceipt, outputsFor, readManifest,
  removeTemps, runnerFolder, runnerTools, said, shippedProfiles, tempDir, writesGltf, type JsonValue,
} from './helpers.ts';

afterAll(removeTemps);

describe(`${AC[10]} the acceptance manifest names the private runner for AC4 and AC6`, () => {
  it(`${AC[10]} manifest.json requires the private runner for exactly #436.304bfece and #436.83ac3ec4, and without it every profile import check routed through it is BLOCKED with one unblock ask, while the free headless importer's imports and the glTF validator still decide`, async () => {
    const m = readManifest();
    const needing = Object.entries(m.criteria).filter(([, c]) => c.runner).map(([id, c]) => [id, c.runner]);
    expect(needing.sort(), 'the manifest requires a runner for AC4 and AC6 only, the same one').toEqual([['#436.304bfece', 'private'], ['#436.83ac3ec4', 'private']]);
    expect(m.runners['private'], 'the manifest names where the private runner lives and the variable that moves it').toEqual({ path: '~/.deepbuild/private-runner', env: 'DEEP_PRIVATE_RUNNER' });
    const bin = deepShow();
    const profiles = shippedProfiles(bin).filter(writesGltf);
    const tools = await runnerTools(runnerFolder());
    const throughRunner = profiles.filter((p) => tools.includes(checkOf(p).tool));
    const lanes = profiles.filter((p) => freeImport(p) && !throughRunner.includes(p));
    expect(throughRunner.map((p) => p.name), `some shipped profile's import check runs through the private runner (it holds ${tools.join(', ')})`).not.toEqual([]);
    expect(lanes.map((p) => p.name), 'some shipped profile is checked by the free headless importer the lane holds').not.toEqual([]);
    const dir = tempDir();
    const doc = sceneOf('box-436-manifest', { cam: CAMERA, box: markBox([1, 1, 1], [0, 0.5, 0]) });
    const [reply] = exportReplies(bin, tempDir(), doc, [{ out: join(dir, 'box.glb'), gltf: { keep: { ids: 'extras' }, outputs: outputsFor(dir, profiles) } }]);
    const receipt = receiptOf(reply!, 'the box exported for every shipped profile');
    for (const p of profiles) {
      const v = outputReceipt(receipt, p.name)['validator'];
      expect(isObject(v) ? v['errors'] : v, `the validator still decides ${p.name}'s file: ${brief(v as JsonValue)}`).toBe(0);
    }
    const fixtures = [...throughRunner, ...lanes].map((p) => importFixture(`436/manifest/${p.name}`, fileFor(dir, p), p.name));
    const replies = askLane(laneOf(fixtures), fixtures.map((f) => String(f['name'])), { DEEP_PRIVATE_RUNNER: join(dir, 'no-private-runner') });
    throughRunner.forEach((p, i) => expect(replies[i]!['verdict'], `${p.name} without the private runner: ${said(replies[i]!)}`).toBe('BLOCKED'));
    lanes.forEach((p, k) => {
      const r = replies[throughRunner.length + k]!;
      expect(['PASS', 'FAIL'], `${p.name}'s free headless import still decides: ${said(r)}`).toContain(r['verdict']);
    });
    const asks = asksOf(replies);
    expect(asks.length, `one unblock ask for the missing runner: ${brief(asks as JsonValue, 1500)}`).toBe(1);
    expect(JSON.stringify(asks[0]), 'the ask names the private runner').toMatch(/no-private-runner|DEEP_PRIVATE_RUNNER|private runner/);
  }, TIMEOUT);
});
