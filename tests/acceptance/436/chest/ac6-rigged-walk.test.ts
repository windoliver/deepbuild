import { join } from 'node:path';
import { describe, it } from 'vitest';
import { BODY_BONES, walker } from '../../526/gpu/walker.ts';
import { none, putEvidence, useBuild, useFolders } from '../../1938/helpers.ts';
import { accessorValues, arr, brief, isObject, obj, readGlb, type Gltf, type JsonObject } from '../../434/export/helpers.ts';
import {
  AC, CRITERION, FREE_IMPORTS, IMPORTER_PROFILES, TIMEOUT, WALK, exportCall, importFixture, importerReading, laneRow, privateRunnerFor, profileOf, profileOutputs,
  profileRows, receiptOf, runImportLane, showRun, turnDeg, walkerGltf, walkerScene, writtenOutput,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const LOOP_DEG = 0.5;

interface Channel { node: string; path: string; interpolation: string; input: number[]; output: number[] }
function walkChannels(g: Gltf, what: string): Channel[] | string {
  const anim = (g.json.animations ?? []).find((a) => WALK.test(String(a['name'] ?? '')));
  if (!anim) return `${what} has no walk clip; it has ${(g.json.animations ?? []).map((a) => String(a['name'])).join(', ') || 'none'}`;
  const samplers = arr(anim['samplers'], `${what}: walk samplers`).map((s) => obj(s, 'a sampler'));
  return arr(anim['channels'], `${what}: walk channels`).map((c) => {
    const ch = obj(c, 'a channel');
    const target = obj(ch['target'], 'a channel target');
    const s = samplers[Number(ch['sampler'])]!;
    return {
      node: String(g.json.nodes![Number(target['node'])]?.name), path: String(target['path']), interpolation: String(s['interpolation'] ?? 'LINEAR'),
      input: accessorValues(g, Number(s['input'])), output: accessorValues(g, Number(s['output'])),
    };
  });
}
const near = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) <= 1e-6);

describe(AC[6], () => {
  it(`${AC[6]} a rigged generated walker exports for every importer profile with its skin's joints and inverse bind matrices and its walk's keys untouched`, () => {
    const bin = show();
    const evidence = folder();
    const rows = profileRows(bin, evidence);
    for (const name of IMPORTER_PROFILES) profileOf(rows, name);
    const character = walker({ vertices: 2400 });
    const source = readGlb(character.glb, 'the walker');
    const sourceSkin = obj(arr((source.json as unknown as JsonObject)['skins'], 'the walker\'s skins')[0], 'the walker\'s skin');
    const sourceIbm = accessorValues(source, Number(sourceSkin['inverseBindMatrices']));
    const sourceWalk = walkChannels(source, 'the walker') as Channel[];
    const sha = putEvidence(evidence, character.glb);
    const out = folder();
    const { outputs, paths } = profileOutputs(out, 'walker', IMPORTER_PROFILES, rows);
    const [reply] = showRun(bin, evidence, walkerScene(sha), [exportCall(join(out, 'walker.glb'), walkerGltf(outputs))]);
    const receipt = receiptOf(reply, 'the walker for every importer profile');
    const failures: string[] = [];
    for (const name of IMPORTER_PROFILES) {
      const g = readGlb(writtenOutput(receipt, name, paths[name]!), `${name}'s file`);
      const skins = (g.json as unknown as JsonObject)['skins'];
      const skin = Array.isArray(skins) && skins.length === 1 && isObject(skins[0]) ? skins[0] : null;
      if (!skin) { failures.push(`${name}: the file holds ${Array.isArray(skins) ? skins.length : 0} skins, not the walker's one`); continue; }
      const joints = arr(skin['joints'], `${name}: skin joints`).map((j) => String(g.json.nodes![Number(j)]?.name));
      if (joints.join(',') !== BODY_BONES.join(',')) failures.push(`${name}: the skin's joints are ${joints.join(', ')}, not ${BODY_BONES.join(', ')}`);
      if (!near(accessorValues(g, Number(skin['inverseBindMatrices'])), sourceIbm)) failures.push(`${name}: the skin's inverse bind matrices differ from the walker's`);
      const walk = walkChannels(g, `${name}'s file`);
      if (typeof walk === 'string') { failures.push(walk); continue; }
      for (const want of sourceWalk) {
        const got = walk.find((c) => c.node === want.node && c.path === want.path);
        if (!got) failures.push(`${name}: the walk has no ${want.path} channel on ${want.node}`);
        else if (got.interpolation !== want.interpolation || !near(got.input, want.input) || !near(got.output, want.output)) failures.push(`${name}: the walk's ${want.path} keys on ${want.node} differ from the walker's`);
      }
    }
    none(failures, 'the walker\'s skin and clips through every importer profile');
  }, TIMEOUT);

  it(`${AC[6]} each free headless import of the walker makes a skeleton of its ${BODY_BONES.length} bones with a looping walk whose last frame equals its first within ${LOOP_DEG} degrees`, () => {
    const runner = privateRunnerFor(CRITERION[6]);
    const bin = show();
    const evidence = folder();
    const rows = profileRows(bin, evidence);
    for (const name of FREE_IMPORTS) profileOf(rows, name);
    const sha = putEvidence(evidence, walker({ vertices: 2400 }).glb);
    const out = folder();
    const { outputs, paths } = profileOutputs(out, 'walker', FREE_IMPORTS, rows);
    const [reply] = showRun(bin, evidence, walkerScene(sha), [exportCall(join(out, 'walker.glb'), walkerGltf(outputs))]);
    const receipt = receiptOf(reply, 'the walker for the free headless importers\' profiles');
    const fixtures = FREE_IMPORTS.map((name) => {
      writtenOutput(receipt, name, paths[name]!);
      return importFixture(`walker-${name}`, paths[name]!, name, ['counts', 'hierarchy', 'clips', 'loop']);
    });
    const record = runImportLane(folder(), fixtures, runner);
    const failures: string[] = [];
    for (const name of FREE_IMPORTS) {
      const row = laneRow(record, `walker-${name}`);
      if (row['verdict'] !== 'PASS') failures.push(`${name}: the import lane's row is ${brief(row['verdict'])} (${brief(row['reason'])})`);
      const reading = importerReading(row);
      const skins = Array.isArray(reading['skins']) ? reading['skins'].filter(isObject) : [];
      const bones = skins.length ? arr(skins[0]!['joints'], `${name}: the skeleton's joints`).filter((j) => j !== null) : [];
      if (skins.length !== 1 || bones.length !== BODY_BONES.length) failures.push(`${name}: the import makes ${skins.length} skeletons with ${bones.length} mapped bones, not one of ${BODY_BONES.length}`);
      const clip = (Array.isArray(reading['clips']) ? reading['clips'].filter(isObject) : []).find((c) => WALK.test(String(c['name'])));
      if (!clip) { failures.push(`${name}: the import has no walk: ${brief(reading['clips'] ?? null, 400)}`); continue; }
      if (clip['loop'] !== true) failures.push(`${name}: the imported walk doesn't loop (loop is ${brief(clip['loop'])})`);
      const worlds = isObject(clip['worlds']) ? Object.entries(clip['worlds']) : [];
      if (worlds.length !== BODY_BONES.length) failures.push(`${name}: the imported walk poses ${worlds.length} bones, not ${BODY_BONES.length}`);
      for (const [joint, frames] of worlds) {
        const list = Array.isArray(frames) ? frames.map((f) => (Array.isArray(f) ? f.map(Number) : [])) : [];
        if (list.length < 2) { failures.push(`${name}: bone ${joint} has ${list.length} frames`); continue; }
        const turn = turnDeg(list[0]!, list.at(-1)!);
        if (!(turn <= LOOP_DEG)) failures.push(`${name}: bone ${joint}'s last frame is ${turn.toFixed(3)}° from its first, over ${LOOP_DEG}°`);
      }
    }
    none(failures, 'the walker\'s free headless imports');
  }, TIMEOUT);
});
