import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { none, run, sha256, useBuild, useFolders, type JsonObject } from '../../1938/helpers.ts';
import { CAMERA, markBox, material, sceneOf, warningsOf } from '../../434/export/helpers.ts';
import { AC, ALPHA, DOC, TIMEOUT, exportReply, listOf, objOf, profileNamed, receiptOf, scenario, shippedProfiles } from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const PROFILE = 'godot';
const UNCARRIED = ['label', 'sparks'];
const CLAIM = 'claim:01JB0436C00000000000000001';
const REQ = 'req:01JB0436Q00000000000000001';

function signpost(): JsonObject {
  return sceneOf('signpost-436', {
    cam: CAMERA,
    stone: material({ base_color: [0.6, 0.6, 0.58, 1], roughness: 0.9 }),
    plinth: markBox([2, 0.2, 2], [0, 0.1, 0], { material: 'stone' }),
    label: { kind: 'mark.text@1', params: { text: 'North gate', font: 'body', size: 0.3, size_space: 'world', paint: { fill: { role: 'ink' } } }, at: { pos: [0, 1.2, 0] } },
    sparks: {
      kind: 'particles@1', at: { pos: [0, 0.3, 0] },
      params: { count: 64, emit: { shape: 'point', bursts: [{ t: '0s', count: 64 }] }, life: [1, 1], motion: { ballistic: { v0: [1, 2], gravity: [0, -9.81, 0], drag: 0 } }, draw: 'spark', size: 4, opacity: 1, color: [{ at: 0, role: 'ink' }, { at: 1, role: 'muted' }] },
    },
  }, { transport: { span: '2s' } });
}
const engineOutput = (file: string): JsonObject => ({ outputs: { engine: { profile: PROFILE, file } } });

describe(`${AC[8]} a profile's output named as a deliverable is held to what the profile carries; outside a claim it's a warning`, () => {
  it(`${AC[8]} with a definition naming the ${PROFILE} profile's output as a deliverable, the signpost's text label and particle emitter fail the export check, each named`, () => {
    profileNamed(shippedProfiles(show(), folder()), PROFILE);
    const evidence = folder();
    const check: JsonObject = { kind: 'export', target: 'gltf', gltf: engineOutput('signpost-engine.glb') };
    const [verdict] = run(show(), scenario(evidence, [{ call: 'verdict', claim: CLAIM }], {
      docs: { [DOC]: { panel: 'main', document: signpost() } },
      claims: { [CLAIM]: { session: ALPHA.id, deliverables: [DOC], requirements: [{ id: REQ, check }] } },
    }));
    const row = listOf(verdict!['requirements']).find((r) => r['id'] === REQ);
    expect(row, `the verdict has a row for the export requirement: ${JSON.stringify(verdict).slice(0, 1500)}`).toBeDefined();
    const issues = listOf(row!['issues']).map((i) => JSON.stringify(i));
    const failures: string[] = [];
    if (row!['result'] !== 'FAIL') failures.push(`the export check is ${String(row!['result'])}, not FAIL: ${JSON.stringify(row).slice(0, 1500)}`);
    for (const item of UNCARRIED) if (!issues.some((i) => i.includes(`"${item}"`))) failures.push(`no issue of the export check names ${item}: ${issues.join(' ').slice(0, 1500)}`);
    none(failures, `${AC[8]}: the claim on the signpost`);
  }, TIMEOUT);

  it(`${AC[8]} outside a claim the ${PROFILE} output of the signpost is written, with the text label and the particle emitter in the receipt's warnings`, () => {
    profileNamed(shippedProfiles(show(), folder()), PROFILE);
    const evidence = folder();
    const dir = folder();
    const file = join(dir, 'signpost-engine.glb');
    const receipt = receiptOf(exportReply(show(), evidence, signpost(), join(dir, 'signpost.glb'), { keep: { ids: 'extras' }, ...engineOutput(file) }), 'the signpost');
    const row = objOf(objOf(receipt['outputs'])['engine']);
    const warnings = warningsOf(receipt);
    const failures: string[] = [];
    if (row['profile'] !== PROFILE) failures.push(`receipt.outputs.engine names the profile ${String(row['profile'])}, not ${PROFILE}: ${JSON.stringify(row)}`);
    if (!existsSync(file)) failures.push('the export wrote no signpost-engine.glb');
    else if (row['file'] !== sha256(readFileSync(file))) failures.push(`receipt.outputs.engine.file is ${String(row['file'])}, not the written file's SHA-256`);
    for (const item of UNCARRIED) if (!warnings.some((w) => w.item === item && w.what.trim() !== '')) failures.push(`${item} is not in the receipt's warnings with what the file can't hold: ${JSON.stringify(receipt['warnings'])}`);
    none(failures, `${AC[8]}: the signpost outside a claim`);
  }, TIMEOUT);
});
