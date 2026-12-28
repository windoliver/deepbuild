import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { chestGlb } from '../../1914/fixtures.ts';
import { none, putEvidence, rowOf, sha256, useBuild, useFolders } from '../../1938/helpers.ts';
import { brief, isObject, type JsonObject } from '../../434/export/helpers.ts';
import {
  AC, DOC, SIGNED_IN, TIMEOUT, asksOf, chestScene, exportCall, fieldOf, importFixture, laneRow, outputRow, profileOf, profileOutputs, profileRows, receiptOf,
  runImportLane, showRun, str, stubRunner, writtenOutput,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const CLAIM = 'claim:01JB0436K00000000000000001';
const reqId = (n: number): string => `req:01JB0436Q${String(n).padStart(17, '0')}`;
const WAITING = [
  { id: reqId(1), check: { kind: 'asset.import', profile: 'unity' } },
  { id: reqId(2), check: { kind: 'asset.import', profile: 'unreal' } },
  { id: reqId(3), check: { kind: 'asset.import', profile: 'unity', format: 'fbx' } },
];
const RUNNER_NAMED = /private[ -]runner|DEEP_PRIVATE_RUNNER/i;

describe(AC[7], () => {
  it(`${AC[7]} the signed-in importers' profiles hold their import checks for a decision, an FBX output writes no file until one, and each check waits as its own question in the chest's definition of done`, () => {
    const bin = show();
    const evidence = folder();
    const rows = profileRows(bin, evidence);
    const failures: string[] = [];
    for (const name of SIGNED_IN) {
      const check = fieldOf(profileOf(rows, name), 'check');
      if (check['free'] !== false || check['decision'] !== true) failures.push(`${name}'s check is ${brief(check)}, not {free: false, decision: true}`);
    }
    for (const [name, row] of rows) if (fieldOf(row, 'check')['free'] === false && fieldOf(row, 'check')['decision'] !== true) failures.push(`${name} makes a paid or signed-in check a default: ${brief(row['check'])}`);
    const out = folder();
    const { outputs, paths } = profileOutputs(out, 'chest', ['unity'], rows);
    const fbx = join(out, 'chest-unity.fbx');
    const sha = putEvidence(evidence, chestGlb());
    const doc = chestScene(sha);
    const [reply] = showRun(bin, evidence, doc, [exportCall(join(out, 'chest.glb'), { keep: { ids: 'extras' }, outputs: { ...outputs, 'unity-fbx': { profile: 'unity', file: fbx, format: 'fbx' } } })]);
    const receipt = receiptOf(reply, 'the chest for unity with an FBX output');
    writtenOutput(receipt, 'unity', paths['unity']!);
    if (existsSync(fbx)) failures.push('the export wrote chest-unity.fbx with no decision');
    const waiting = outputRow(receipt, 'unity-fbx');
    if (waiting['written'] !== false || str(waiting['question']).trim() === '') failures.push(`receipt.outputs.unity-fbx doesn't wait with a question: ${brief(waiting)}`);
    const claims: JsonObject = { [CLAIM]: { session: 'sess-alpha', deliverables: [DOC], requirements: WAITING } };
    const [v] = showRun(bin, evidence, null, [{ call: 'verdict', claim: CLAIM }], { docs: { [DOC]: { panel: 'main', document: doc } }, claims });
    const questions = new Set<string>();
    for (const r of WAITING) {
      const row = rowOf(v!, r.id, `${r.check.profile}${r.check.format ? ` ${r.check.format}` : ''}`);
      const asked = row.blocked.filter((b) => b['code'] === 'decision_needed');
      const question = str(asked[0]?.['question']);
      if (row.result !== 'BLOCKED' || asked.length !== 1 || !question.includes(r.check.profile)) failures.push(`${brief(r.check)} is ${row.result} with ${brief(row.blocked as unknown as JsonObject[])}, not BLOCKED on one decision_needed question naming ${r.check.profile}`);
      questions.add(question);
    }
    if (questions.size !== WAITING.length) failures.push(`the ${WAITING.length} waiting checks ask ${questions.size} distinct questions`);
    none(failures, 'checks and FBX that wait for your decision');
  }, TIMEOUT);

  it(`${AC[7]} the blender profile's import check runs only through a private runner outside the public repo, and is BLOCKED with one unblock ask when the runner or its tool is missing`, () => {
    const bin = show();
    const evidence = folder();
    const rows = profileRows(bin, evidence);
    const tool = str(fieldOf(profileOf(rows, 'blender'), 'check')['tool']);
    const route = `/${tool.split('@')[0]}`;
    const out = folder();
    const { outputs, paths } = profileOutputs(out, 'chest', ['blender'], rows);
    const sha = putEvidence(evidence, chestGlb());
    const [reply] = showRun(bin, evidence, chestScene(sha), [exportCall(join(out, 'chest.glb'), { keep: { ids: 'extras' }, outputs })]);
    const file = writtenOutput(receiptOf(reply, 'the chest for blender'), 'blender', paths['blender']!);
    const fixture = importFixture('chest-blender', paths['blender']!, 'blender', ['lods', 'materials', 'physics', 'log']);
    const failures: string[] = [];
    if (tool === '') failures.push(`blender's check names no tool: ${brief(profileOf(rows, 'blender')['check'])}`);

    const absent = runImportLane(folder(), [fixture], folder());
    const absentRow = laneRow(absent, 'chest-blender');
    const absentAsks = asksOf(absent);
    if (absentRow['verdict'] !== 'BLOCKED') failures.push(`with no private runner the import is ${brief(absentRow['verdict'])} (${brief(absentRow['reason'])}), not BLOCKED`);
    if (absentAsks.length !== 1 || !RUNNER_NAMED.test(JSON.stringify(absentAsks[0]))) failures.push(`with no private runner the lane asks ${brief(absentAsks as unknown as JsonObject[])}, not one unblock ask naming the private runner`);

    const bare = stubRunner(join(folder(), 'runner'), []);
    let toolless: JsonObject;
    try { toolless = runImportLane(folder(), [fixture], bare.folder); } finally { bare.stop(); }
    const toollessRow = laneRow(toolless, 'chest-blender');
    const toollessAsks = asksOf(toolless);
    if (toollessRow['verdict'] !== 'BLOCKED') failures.push(`with a private runner that holds no ${tool} the import is ${brief(toollessRow['verdict'])}, not BLOCKED`);
    if (toollessAsks.length !== 1 || !tool || !JSON.stringify(toollessAsks[0]).includes(tool)) failures.push(`with ${tool} missing the lane asks ${brief(toollessAsks as unknown as JsonObject[])}, not one unblock ask naming ${tool}`);

    const holding = stubRunner(join(folder(), 'runner'), [tool]);
    try { runImportLane(folder(), [fixture], holding.folder); } finally { holding.stop(); }
    const sent = holding.requests().filter((r) => r['op'] === 'request' && r['method'] === 'POST' && r['url'] === route).map((r) => {
      const body = JSON.parse(str(r['body']) || '{}') as JsonObject;
      const given = isObject(body['inputs']) ? [body['inputs']['file']].flat()[0] : undefined;
      return typeof given === 'string' ? sha256(Buffer.from(given, 'base64')) : '';
    });
    if (!sent.includes(sha256(file))) failures.push(`the private runner holding ${tool} was never sent blender's file at ${route}: it saw ${brief(holding.requests().map((r) => `${String(r['method'] ?? r['op'])} ${String(r['url'] ?? '')}`))}`);
    none(failures, 'the local oracle lane\'s import check and its private runner');
  }, TIMEOUT);
});
