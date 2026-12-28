import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, blocked, cleanEnv, failsNaming, finalCall, frameHashes, leasedBuild, none, useDir, useGpu, writeJson, type Drawn, type JsonObject, type Size } from '../2773/helpers.ts';
import { CORPUS } from '../1934/corpus.ts';
import { brushedBall } from '../6284/fixtures.ts';
import { frostedPaneBeforeBrushedMetal, paneAndGlowingDisk } from './fixtures.ts';
import { AC, runPlanted, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const git = (...args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', env: cleanEnv() }).trim();

function mergeBaseGpu(commit: string): string {
  const tree = join(REPO, 'target', 'acceptance-3143-base', commit);
  if (!existsSync(tree)) {
    const part = `${tree}.part`;
    rmSync(part, { recursive: true, force: true });
    mkdirSync(part, { recursive: true });
    git('archive', '--format=tar', '-o', `${part}.tar`, commit);
    execFileSync('tar', ['-xf', `${part}.tar`, '-C', part]);
    rmSync(`${part}.tar`);
    renameSync(part, tree);
  }
  const error = leasedBuild(tree, join(tree, 'target'), false);
  if (error.startsWith('INCONCLUSIVE:')) expect.fail(error);
  if (error !== '') blocked(`the merge base ${commit.slice(0, 12)} doesn't build: ${error}`);
  return join(tree, 'target', 'debug', 'deep-gpu');
}

const DRAWN_HERE: Record<string, (out: string) => Drawn> = {
  frosted_slab: (out) => paneAndGlowingDisk(out, 'slab', { strength: 0 }),
  frosted_thin_wall: (out) => paneAndGlowingDisk(out, 'thin_wall', { strength: 0 }),
  brushed_ball: brushedBall,
  frosted_pane_before_brushed_metal: frostedPaneBeforeBrushedMetal,
};
function finalsOfTheCorpus(out: string): Record<string, JsonObject> {
  const inTheRepository = Object.entries(CORPUS).map(([document, { doc, look, packs }]) => {
    const call = finalCall({ doc: writeJson(out, document, doc), size: doc['size'] as Size, assets: {} }, { samples: 16 });
    return [document, { ...call, ...(look ? { look } : {}), ...(packs ? { packs } : {}) }] as const;
  });
  return Object.fromEntries([...inTheRepository, ...Object.entries(DRAWN_HERE).map(([document, draw]) => [document, finalCall(draw(out), { samples: 16 })] as const)]);
}
type Hashes = Record<string, string>;
function hashesOf(bin: string, planted?: Planted): Hashes {
  const out = dir(); const finals = finalsOfTheCorpus(out); const documents = Object.keys(finals);
  return Object.fromEntries(runPlanted(bin, out, Object.values(finals), planted).map((reply, k) => [documents[k]!, frameHashes(reply, `${documents[k]!} in a final`).join()]));
}
let drawnByTheMergeBase: Hashes | undefined;
function documentsMoved(planted?: Planted): string[] {
  const now = hashesOf(gpu(), planted);
  drawnByTheMergeBase ??= hashesOf(mergeBaseGpu(git('merge-base', 'HEAD', 'origin/main')));
  return Object.entries(drawnByTheMergeBase).flatMap(([document, before]) => (now[document] === before ? [] : [`${document}'s final hashes to ${now[document]}, and to ${before} on the merge base`]));
}

describe(`${AC[4]} the finals of a corpus that never has both features on one material`, () => {
  it(`${AC[4]} every document keeps the merge base's frame hashes, frosted glass and brushed metal among them`, () => {
    none(documentsMoved(), 'the finals beside the merge base\'s');
  }, 4 * TIMEOUT);

  it(`${AC[4]} a planted final that draws brushed metal round moves a document and fails, naming it`, () => {
    failsNaming(documentsMoved('final_round_highlight'), 'brushed_ball', '--planted final_round_highlight');
  }, 4 * TIMEOUT);
});
