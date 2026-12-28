import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, blocked, failsNaming, finalCall, frameHashes, leasedBuild, none, useDir, useGpu } from '../2773/helpers.ts';
import { closedPane, glassBall } from './fixtures.ts';
import { AC, runPlanted, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const MERGE_BASE = '2681fe4ec49b38c7787a8cff2b40b38deab227c8';
const SCENES = { closed_pane: closedPane, glass_ball: glassBall };

function mergeBaseGpu(): string {
  const tree = join(REPO, 'target', 'acceptance-6304-base', MERGE_BASE);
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

describe(`${AC[2]} finals of closed parts of colored glass before a glowing wall`, () => {
  it(`${AC[2]} a closed pane and a glass ball each hash as on the merge base`, () => {
    none(scenesChanged(), 'the finals beside the merge base\'s');
  }, 4 * TIMEOUT);

  it(`${AC[2]} a planted final whose glass ignores base color fails, naming the pane and the ball`, () => {
    const failures = scenesChanged('final_glass_ignores_base_color');
    for (const scene of Object.keys(SCENES)) failsNaming(failures, scene, '--planted final_glass_ignores_base_color');
  }, 4 * TIMEOUT);
});
