import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, blocked, cleanEnv, failsNaming, leasedBuild, none, onlyFrame, str, useDir, useGpu } from '../2773/helpers.ts';
import { corpusFrames, glowsUnderACoat, type CorpusFrame } from './corpus.ts';
import { AC, runWithRays, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const CHANGED_LIST = join(REPO, 'target', 'acceptance-1934', 'changed-documents.json');
const git = (...args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', env: cleanEnv() }).trim();

function mergeBaseGpu(commit: string): string {
  const tree = join(REPO, 'target', 'acceptance-1934-base', commit);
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
type Hashes = Record<'linear' | 'final', string>;
type Hashed = Pick<CorpusFrame, 'document' | 'path'> & { hashes: Hashes };
function hashesOf(bin: string, planted?: Planted): Hashed[] {
  const out = dir(); const frames = corpusFrames(out);
  return runWithRays(bin, out, frames.map(({ call }) => call), planted).map((reply, k) => {
    const { document, path } = frames[k]!; const what = `${document} (${path})`; const frame = onlyFrame(reply, what);
    return { document, path, hashes: { linear: str(frame['linear'], `${what}: the linear target's hash`), final: str(frame['final'], `${what}: the final target's hash`) } };
  });
}
let drawnByTheMergeBase: { commit: string; frames: Hashed[] } | undefined;
interface Changed { document: string; path: 'raster' | 'final'; merge_base: Hashes; now: Hashes }
function changedSinceTheMergeBase(planted?: Planted): { commit: string; changed: Changed[] } {
  const commit = git('merge-base', 'HEAD', 'origin/main');
  const now = hashesOf(gpu(), planted);
  if (drawnByTheMergeBase?.commit !== commit) drawnByTheMergeBase = { commit, frames: hashesOf(mergeBaseGpu(commit)) };
  const base = drawnByTheMergeBase.frames;
  return { commit, changed: now.flatMap(({ document, path, hashes }, k) => {
    const before = base[k]!.hashes;
    return before.linear === hashes.linear && before.final === hashes.final ? [] : [{ document, path, merge_base: before, now: hashes }];
  }) };
}
const keptButMoved = (changed: Changed[]): string[] => changed.filter(({ document }) => !glowsUnderACoat(document)).map(({ document, path, merge_base, now }) =>
  `${document} (${path}) has no material that glows under a coat, and its linear target hashes to ${now.linear}, not the merge base's ${merge_base.linear}; its final target to ${now.final}, not ${merge_base.final}`);

describe(`${AC[5]} the corpus drawn by this build and by the merge base's own`, () => {
  it(`${AC[5]} every document without a material that glows under a coat keeps its bytes, and the ones that change are listed by ID with both hashes`, () => {
    const { commit, changed } = changedSinceTheMergeBase();
    mkdirSync(join(CHANGED_LIST, '..'), { recursive: true });
    writeFileSync(CHANGED_LIST, `${JSON.stringify({ issue: 1934, criterion: '#1934.68cd7479', merge_base: commit, changed }, null, 2)}\n`);
    console.log(`${AC[5]}: the documents that change since ${commit}:\n${JSON.stringify(changed, null, 2)}`);
    none(keptButMoved(changed), 'documents that should have kept their bytes');
  }, 4 * TIMEOUT);

  it(`${AC[5]} a planted change that dims emission on an uncoated material changes a frame that should be kept and fails, naming the document`, () => {
    failsNaming(keptButMoved(changedSinceTheMergeBase('emission_dimmed_without_coat').changed), 'bare_glow_gallery (raster)', '--planted emission_dimmed_without_coat');
  }, 4 * TIMEOUT);
});
