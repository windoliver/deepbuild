import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { brief, run, type JsonObject } from '../../1938/helpers.ts';
import {
  AC7, TIMEOUT, builtDeepShow, exportThenVerdict, importInLane, noRunner, requirementRow, rowsIn, runnerHolding, tempWorld,
} from './helpers.ts';

const FREE = ['godot', 'blender'];
const WAITING: { output: string; asks: JsonObject; names: RegExp }[] = [
  { output: 'handoff', asks: { profile: 'blender', format: 'fbx' }, names: /fbx/i },
  { output: 'unity', asks: { profile: 'unity' }, names: /unity/i },
  { output: 'unreal', asks: { profile: 'unreal' }, names: /unreal/i },
];

it(`${AC7} an export for every importer writes no FBX, asks one definition question each for the FBX and the two signed-in imports and none for the free ones, and the claim's checks wait BLOCKED on those questions with nothing sent to a runner that holds both signed-in importers`, () => {
  const deepShow = builtDeepShow();
  const world = tempWorld();
  const [evidence, files] = [join(world, 'evidence'), join(world, 'files')];
  mkdirSync(evidence);
  mkdirSync(files);
  const runner = runnerHolding(world, ['unity-editor-import', 'unreal-interchange-import']);
  vi.stubEnv('DEEP_PRIVATE_RUNNER', runner.folder);
  onTestFinished(() => { vi.unstubAllEnvs(); });
  const outputs = Object.fromEntries([
    ...FREE.map((profile) => [profile, { profile, file: join(files, `${profile}.glb`) }]),
    ...WAITING.map(({ output, asks }) => [output, { ...asks, file: join(files, `${output}.${asks['format'] ?? 'glb'}`) }]),
  ]) as JsonObject;
  const checks = WAITING.map(({ asks }): JsonObject => ({ kind: 'asset.import', ...asks }));

  const [shown, exported, verdict] = run(deepShow, exportThenVerdict(evidence, files, outputs, checks));

  expect(shown!['outcome'], `the crate is presented for its export: ${brief(shown)}`).toBe('presented');
  const questions = rowsIn(exported!['asks']).filter((ask) => ask['kind'] === 'definition');
  expect(questions.map((ask) => ask['output']).sort(), `the outputs the export asks about: ${brief(exported, 3000)}`).toEqual(WAITING.map(({ output }) => output));
  for (const { output, names } of WAITING) expect(questions.find((ask) => ask['output'] === output)!['question'], `${output}'s question`).toMatch(names);
  expect(existsSync(join(files, 'handoff.fbx')), 'the FBX is written before you decide it').toBe(false);
  expect(readdirSync(files), 'every .glb is written').toEqual(expect.arrayContaining(['godot.glb', 'blender.glb', 'unity.glb', 'unreal.glb']));

  WAITING.forEach(({ output, names }, i) => {
    const row = requirementRow(verdict!, i + 1);
    expect(row['result'], `${output}'s check: ${brief(row)}`).toBe('BLOCKED');
    expect(rowsIn(row['blocked']).flatMap((b) => (typeof b['question'] === 'string' ? [b['question']] : [])), `the question ${output}'s check waits on: ${brief(row)}`).toEqual([expect.stringMatching(names)]);
  });
  expect(runner.posts(), 'what the private runner was asked to import').toEqual([]);
}, TIMEOUT);

it(`${AC7} an import check in the lane reaches its tool only through the private runner, and with the runner or the tool missing is BLOCKED with one unblock ask naming what is missing`, () => {
  builtDeepShow();

  const alone = tempWorld();
  const unserved = importInLane(alone, 'blender', noRunner(alone));
  expect(unserved.verdict, `with no private runner: ${unserved.whole}`).toBe('BLOCKED');
  expect(unserved.asks, `with no private runner: ${unserved.whole}`).toEqual([expect.stringMatching(/private.?runner/i)]);

  for (const [profile, tool] of [['blender', 'blender-import'], ['unity', 'unity-editor-import']] as const) {
    const world = tempWorld();
    const empty = runnerHolding(world, []);
    const unheld = importInLane(world, profile, empty);
    expect(unheld.verdict, `${profile} on a runner without ${tool}: ${unheld.whole}`).toBe('BLOCKED');
    expect(unheld.asks, `${profile} on a runner without ${tool}: ${unheld.whole}`).toEqual([expect.stringContaining(tool)]);
    expect(empty.posts(), `what a runner without ${tool} was asked to import`).toEqual([]);
  }

  const world = tempWorld();
  const holding = runnerHolding(world, ['blender-import@5.3.0']);
  const served = importInLane(world, 'blender', holding);
  expect(holding.posts(), `the import the runner was asked for: ${served.whole}`).toEqual(['/blender-import']);
}, TIMEOUT);
