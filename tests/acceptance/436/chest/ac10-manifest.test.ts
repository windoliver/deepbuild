import { join } from 'node:path';
import { describe, it } from 'vitest';
import { chestGlb } from '../../1914/fixtures.ts';
import { walker } from '../../526/gpu/walker.ts';
import { none, putEvidence, useBuild, useFolders } from '../../1938/helpers.ts';
import { brief, obj, type JsonObject } from '../../434/export/helpers.ts';
import {
  AC, CRITERION, FREE_IMPORTS, TIMEOUT, asksOf, chestScene, exportCall, importFixture, laneRow, outputRow, profileOf, profileOutputs, profileRows, readManifest,
  receiptOf, runImportLane, showRun, walkerGltf, walkerScene, writtenOutput,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const PRIVATE = 'blender';
const FREE = 'godot';

describe(AC[10], () => {
  it(`${AC[10]} the acceptance manifest names the private runner for AC4 and AC6, and without it the chest's and walker's ${PRIVATE} imports are BLOCKED with one unblock ask while their ${FREE} imports and the validator still decide`, () => {
    const failures: string[] = [];
    const named = Object.entries(readManifest().criteria).filter(([, c]) => c.runners.includes('private-runner')).map(([id]) => id).sort();
    if (named.join(',') !== [CRITERION[4], CRITERION[6]].sort().join(',')) failures.push(`the manifest names the private runner for ${named.join(', ') || 'nothing'}, not ${CRITERION[4]} and ${CRITERION[6]}`);
    const bin = show();
    const evidence = folder();
    const rows = profileRows(bin, evidence);
    for (const name of FREE_IMPORTS) profileOf(rows, name);
    const out = folder();
    const chest = profileOutputs(out, 'chest', FREE_IMPORTS, rows);
    const rig = profileOutputs(out, 'walker', FREE_IMPORTS, rows);
    const chestSha = putEvidence(evidence, chestGlb());
    const [chestReply] = showRun(bin, evidence, chestScene(chestSha), [exportCall(join(out, 'chest.glb'), { keep: { ids: 'extras' }, outputs: chest.outputs })]);
    const chestReceipt = receiptOf(chestReply, 'the chest');
    const walkerSha = putEvidence(evidence, walker({ vertices: 2400 }).glb);
    const [walkerReply] = showRun(bin, evidence, walkerScene(walkerSha), [exportCall(join(out, 'walker.glb'), walkerGltf(rig.outputs))]);
    const walkerReceipt = receiptOf(walkerReply, 'the walker');
    const fixtures: JsonObject[] = [];
    for (const name of FREE_IMPORTS) {
      for (const [stem, receipt, paths] of [['chest', chestReceipt, chest.paths], ['walker', walkerReceipt, rig.paths]] as const) {
        writtenOutput(receipt, name, paths[name]!);
        const v = obj(outputRow(receipt, name)['validator'], `receipt.outputs.${name}.validator of the ${stem}`);
        if (v['errors'] !== 0) failures.push(`with no private runner the validator of the ${stem}'s ${name} file reads ${brief(v['errors'])} errors, not a decided 0`);
        fixtures.push(importFixture(`${stem}-${name}`, paths[name]!, name, stem === 'chest' ? ['lods', 'materials', 'physics', 'log'] : ['counts', 'hierarchy', 'clips', 'loop']));
      }
    }
    const record = runImportLane(folder(), fixtures, folder());
    for (const stem of ['chest', 'walker']) {
      const held = laneRow(record, `${stem}-${PRIVATE}`);
      if (held['verdict'] !== 'BLOCKED') failures.push(`with no private runner the ${stem}'s ${PRIVATE} import is ${brief(held['verdict'])} (${brief(held['reason'])}), not BLOCKED`);
      const decided = laneRow(record, `${stem}-${FREE}`);
      if (decided['verdict'] !== 'PASS') failures.push(`with no private runner the ${stem}'s ${FREE} import is ${brief(decided['verdict'])} (${brief(decided['reason'])}), not decided PASS`);
    }
    const asks = asksOf(record);
    if (asks.length !== 1) failures.push(`the lane raises ${asks.length} asks, not one unblock ask for the missing private runner: ${brief(asks as unknown as JsonObject[])}`);
    none(failures, 'criteria BLOCKED on the private runner while the rest decide');
  }, TIMEOUT);
});
