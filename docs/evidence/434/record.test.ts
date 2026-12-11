import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { run, useBuild, type JsonObject } from '../../../tests/acceptance/1938/helpers.ts';
import { CAMERA, exportReplies, exportScenario, houseDoc, markBox, receiptOf, sceneOf, storedBytes } from '../../../tests/acceptance/434/export/helpers.ts';

const HERE = new URL('./', import.meta.url);
const show = useBuild();
const MEDIA = process.env['RECORD_MEDIA'] ?? mkdtempSync(join(tmpdir(), 'deep-434-media-'));
const BEFORE = process.env['BEFORE_SHOW'];
const temp = () => mkdtempSync(join(tmpdir(), 'deep-434-record-'));

const leaningScene = (): JsonObject => sceneOf('shear-434', {
  cam: { kind: 'camera@1', params: { projection: 'perspective', position: [1.25, 2, 9], target: [1.25, 1, 0], fov: 40 } },
  upright: markBox([1, 2, 1], [0, 1, 0]),
  leaning: markBox([1, 2, 1], [2.5, 1, 0], { at: { pos: [2.5, 1, 0], shear: 20 } }),
});

function pngsUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? pngsUnder(p) : f.endsWith('.png') ? [p] : [];
  });
}

function stillOf(bin: string, name: string): string {
  const evidence = temp();
  const out = join(evidence, 'still');
  const scenario = exportScenario(evidence, leaningScene(), [{ out }]);
  const calls = scenario['calls'] as JsonObject[];
  calls[1] = { call: 'export', doc: calls[1]!['doc']!, out, video: { codec: 'png_seq' }, range: { still: { t: 0 } } };
  const replies = run(bin, scenario);
  expect(replies[1]!['outcome'], JSON.stringify(replies[1]).slice(0, 2000)).toBe('exported');
  const [png] = pngsUnder(out);
  const kept = join(MEDIA, name);
  copyFileSync(png!, kept);
  return kept;
}

it('records the validated house, its round-trip hashes, and the sheared box before and after', () => {
  const evidence = temp();
  const out = join(evidence, 'house.glb');
  const [reply] = exportReplies(show(), evidence, houseDoc(), [{ out }]);
  const receipt = receiptOf(reply!, 'the house');
  const validator = receipt['validator'] as JsonObject;
  const report = JSON.parse(storedBytes(evidence, validator['report'], 'the validator report').toString('utf8')) as JsonObject;
  report['uri'] = '<tmp>/.house.glb.validate.glb';
  copyFileSync(out, new URL('house.glb', HERE));
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  writeFileSync(new URL('house.json', HERE), `${JSON.stringify({ commit, receipt }, null, 1)}\n`);
  writeFileSync(new URL('validator-report.json', HERE), `${JSON.stringify(report, null, 1)}\n`);
  mkdirSync(MEDIA, { recursive: true });
  const after = stillOf(show(), 'shear-after.png');
  const before = BEFORE ? stillOf(BEFORE, 'shear-before.png') : 'not recorded: BEFORE_SHOW unset';
  writeFileSync(join(MEDIA, 'paths.txt'), `${after}\n${before}\n`);
}, 3_600_000);
