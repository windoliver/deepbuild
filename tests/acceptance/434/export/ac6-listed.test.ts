import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { none, useBuild, useFolders } from '../../1938/helpers.ts';
import {
  AC, CAMERA, TIMEOUT, VALIDATOR_TOOL, brief, exportReplies, issuesOf, markBox, material, obj, receiptOf, sceneOf, warningsOf, writtenFile, type JsonObject,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const UNHELD = ['label', 'line', 'sparks'];

function workProduct(): JsonObject {
  return sceneOf('signpost-434', {
    cam: CAMERA,
    stone: material({ base_color: [0.6, 0.6, 0.58, 1], roughness: 0.9 }),
    plinth: markBox([2, 0.2, 2], [0, 0.1, 0], { material: 'stone' }),
    label: { kind: 'mark.text@1', params: { text: 'North gate', font: 'body', size: 0.3, size_space: 'world', paint: { fill: { role: 'ink' } } }, at: { pos: [0, 1.2, 0] } },
    line: { kind: 'mark.line@1', params: { points: [[-1, 0.3, 0], [1, 0.3, 0]], width: 2, paint: { fill: { role: 'ink' } } } },
    sparks: {
      kind: 'particles@1', at: { pos: [0, 0.3, 0] },
      params: { count: 64, emit: { shape: 'point', bursts: [{ t: '0s', count: 64 }] }, life: [1, 1], motion: { ballistic: { v0: [1, 2], gravity: [0, -9.81, 0], drag: 0 } }, draw: 'spark', size: 4, opacity: 1, color: [{ at: 0, role: 'ink' }, { at: 1, role: 'muted' }] },
    },
  }, { transport: { span: '2s' } });
}

describe(`${AC[6]} a 3D text label, a 3D line mark and a particles item are listed by item in the receipt's warnings`, () => {
  it(`${AC[6]} the work product exports validated, with label, line and sparks each listed by item in the receipt's warnings`, () => {
    const evidence = folder();
    const out = join(evidence, 'signpost.glb');
    const [reply] = exportReplies(show(), evidence, workProduct(), [{ out }]);
    const receipt = receiptOf(reply!, 'the signpost');
    writtenFile(out, receipt, 'signpost.glb');
    const failures: string[] = [];
    const v = obj(receipt['validator'], 'receipt.validator');
    if (v['tool'] !== VALIDATOR_TOOL || v['errors'] !== 0) failures.push(`the export isn't held to the pinned validator with no errors: ${brief(v)}`);
    const warnings = warningsOf(receipt);
    for (const item of UNHELD) if (!warnings.some((w) => w.item === item && w.what.trim() !== '')) failures.push(`${item} is not listed by item, with what the file can't hold, in the receipt's warnings: ${brief(receipt['warnings'])}`);
    none(failures, `${AC[6]}: the signpost's export`);
  }, TIMEOUT);

  it(`${AC[6]} a planted exporter that leaves label out of the warnings fails the round trip as unlisted, naming label, and writes no file`, () => {
    const evidence = folder();
    const out = join(evidence, 'signpost.glb');
    const [reply] = exportReplies(show(), evidence, workProduct(), [{ out }], 'drops_unlisted_item');
    const failures: string[] = [];
    if (reply!['outcome'] !== 'failed' || reply!['code'] !== 'asset.roundtrip') failures.push(`drops_unlisted_item is ${brief(reply!['outcome'])} ${brief(reply!['code'])}, not failed asset.roundtrip: ${brief(reply, 2000)}`);
    if (!issuesOf(reply!).some((i) => i.code === 'roundtrip.unlisted' && i.ids.includes('label'))) failures.push(`drops_unlisted_item raises no roundtrip.unlisted issue naming label: ${brief(reply!['issues'] ?? null)}`);
    if (existsSync(out)) failures.push('drops_unlisted_item failed and still wrote signpost.glb');
    none(failures, `${AC[6]}: the planted drops_unlisted_item`);
  }, TIMEOUT);
});
