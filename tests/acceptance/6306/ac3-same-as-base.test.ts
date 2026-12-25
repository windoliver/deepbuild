import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, blocked, failsNaming, leasedBuild, none, onlyFrame, realtimeCall, str, useDir, useGpu, type Drawn } from '../2773/helpers.ts';
import { stageWithNoneOfTheThree } from '../6284/fixtures.ts';
import { SUNS_ALL_ROUND, whiteMetalBall } from './fixtures.ts';
import { AC, runPlanted, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const MERGE_BASE = '3abe466beddfcec3663c224990a2174d3b050e81';
const SCENES: Record<string, (dir: string) => Drawn> = { round_ball_under_24_suns: (at) => whiteMetalBall(at, 'round_ball', SUNS_ALL_ROUND), stage_of_plain_lobes: stageWithNoneOfTheThree };

function mergeBaseGpu(): string {
  const tree = join(REPO, 'target', 'acceptance-6306-base', MERGE_BASE);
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
function hashesOf(bin: string, planted?: Planted): string[] {
  const out = dir(); const scenes = Object.entries(SCENES);
  return runPlanted(bin, out, scenes.map(([, draw]) => realtimeCall(draw(out))), planted).map((reply, k) => {
    const what = `${scenes[k]![0]} in real time`; const frame = onlyFrame(reply, what);
    return ['linear', 'final'].map((target) => str(frame[target], `${what}: the hash of its ${target} target`)).join(' and ');
  });
}
function scenesChanged(planted?: Planted): string[] {
  const [mine, base] = [hashesOf(gpu(), planted), hashesOf(mergeBaseGpu())];
  return Object.keys(SCENES).flatMap((scene, k) => (mine[k] === base[k] ? [] : [`${scene} hashes to ${mine[k]}, and to ${base[k]} on the merge base`]));
}

describe(`${AC[3]} real-time frames of scenes without anisotropy`, () => {
  it(`${AC[3]} a round metal ball under 24 suns and a stage of plain lobes under a sun and a sky hash as on the merge base`, () => {
    none(scenesChanged(), 'the real-time frames beside the merge base\'s');
  }, 4 * TIMEOUT);

  it(`${AC[3]} a planted frame whose highlights get nothing back on direct light fails, naming each scene`, () => {
    const failures = scenesChanged('compensates_environment_only');
    for (const scene of Object.keys(SCENES)) failsNaming(failures, scene, '--planted compensates_environment_only');
  }, 4 * TIMEOUT);
});
