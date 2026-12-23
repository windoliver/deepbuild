import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gridPanels, mappedFloorAndGloss } from '../2773/fixtures.ts';
import { REPO, TIMEOUT, blocked, failsNaming, finalCall, frameHashes, leasedBuild, none, useDir, useGpu } from '../2773/helpers.ts';
import { stageWithNoneOfTheThree } from './fixtures.ts';
import { AC, runPlanted, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const MERGE_BASE = '3b750c9abcaadba7951513a2b706ae70a7e88b14';
const SCENES = { plain_stage: stageWithNoneOfTheThree, mapped_floor_and_gloss: mappedFloorAndGloss, operator_grid: gridPanels };

function mergeBaseGpu(): string {
  const tree = join(REPO, 'target', 'acceptance-6284-base', MERGE_BASE);
  if (!existsSync(tree)) {
    const part = `${tree}.part`;
    rmSync(part, { recursive: true, force: true });
    mkdirSync(part, { recursive: true });
    execFileSync('git', ['archive', '--format=tar', '-o', `${part}.tar`, MERGE_BASE], { cwd: REPO });
    execFileSync('tar', ['-xf', `${part}.tar`, '-C', part]);
    rmSync(`${part}.tar`);
    renameSync(part, tree);
  }
  const error = leasedBuild(tree, join(tree, 'target'), false);
  if (error.startsWith('INCONCLUSIVE:')) expect.fail(error);
  if (error !== '') blocked(`the merge base ${MERGE_BASE.slice(0, 12)} doesn't build: ${error}`);
  return join(tree, 'target', 'debug', 'deep-gpu');
}
function hashesOf(bin: string, planted?: Planted): string[][] {
  const out = dir(); const scenes = Object.entries(SCENES);
  return runPlanted(bin, out, scenes.map(([, draw]) => finalCall(draw(out), { samples: 64 })), planted).map((reply, k) => frameHashes(reply, `${scenes[k]![0]} in a final`));
}
function scenesChanged(planted?: Planted): string[] {
  const [mine, base] = [hashesOf(gpu(), planted), hashesOf(mergeBaseGpu())];
  return Object.keys(SCENES).flatMap((scene, k) => (mine[k]!.join() === base[k]!.join() ? [] : [`${scene}'s final hashes to ${mine[k]!.join()}, and to ${base[k]!.join()} on the merge base`]));
}

describe(`${AC[5]} finals of scenes with no colored glass, no pattern and no anisotropy`, () => {
  it(`${AC[5]} a stage of plain lobes, a mapped floor before rough metal and an operator's grid each hash as on the merge base`, () => {
    none(scenesChanged(), 'the finals beside the merge base\'s');
  }, 4 * TIMEOUT);

  it(`${AC[5]} a planted final whose metal loses its multiple scattering fails, naming the scene`, () => {
    failsNaming(scenesChanged('specular_without_ms_compensation'), 'plain_stage', '--planted specular_without_ms_compensation');
  }, 4 * TIMEOUT);
});
