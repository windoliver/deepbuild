import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  REPO, blocked, finalCall, fmt, leasedBuild, linearOf, realtimeCall, runTraced, type JsonObject, type Picture, type Planted as PlantedOf2773,
} from '../2773/helpers.ts';
import { squareMean, within } from '../6284/helpers.ts';
import type { Scene } from './fixtures.ts';

export const AC = {
  1: 'AC1 #6316.6526cb5f',
  2: 'AC2 #6316.e81e772f',
  3: 'AC3 #6316.8b6b83da',
  4: 'AC4 #6316.9d587f31',
  5: 'AC5 #6316.6bca4472',
  6: 'AC6 #6316.939cf9f9',
} as const;
export type Planted = 'softbox_from_its_nearest_point' | 'softbox_lights_the_base_alone';
export const SAMPLES = 256;

export interface Reading { what: string; realtime: Picture; final: Picture }
export function readBothFrames(bin: string, out: string, scenes: Scene[], planted?: Planted): Reading[] {
  const calls: JsonObject[] = scenes.flatMap(({ drawn }) => [realtimeCall(drawn), finalCall(drawn, { samples: SAMPLES })]);
  const replies = runTraced(bin, out, calls, planted as string | undefined as PlantedOf2773 | undefined);
  return scenes.map(({ what, drawn }, k) => ({
    what,
    realtime: linearOf(out, replies[2 * k]!, drawn.size, `${what} in real time`),
    final: linearOf(out, replies[2 * k + 1]!, drawn.size, `${what} in a final`),
  }));
}

const CHANNELS = ['red', 'green', 'blue'];
const channelMeans = (picture: Picture): number[] => CHANNELS.map((_, c) => squareMean(picture, picture.width, 0, 0, c));
const meanOfAll = (picture: Picture): number => channelMeans(picture).reduce((sum, v) => sum + v, 0) / CHANNELS.length;
const apart = (what: string, read: number, asked: number, share: number): string[] => (within(share, read, asked) ? []
  : [`${what} reads ${fmt(read)} in the real-time frame and ${fmt(asked)} in a final, ${(read / asked).toFixed(2)} of it: more than ${share * 100}% apart`]);
export const meansApart = (share: number, readings: Reading[]): string[] =>
  readings.flatMap(({ what, realtime, final }) => apart(what, meanOfAll(realtime), meanOfAll(final), share));
export function channelsApart(share: number, readings: Reading[]): string[] {
  return readings.flatMap(({ what, realtime, final }) => {
    const [read, asked] = [channelMeans(realtime), channelMeans(final)];
    return CHANNELS.flatMap((channel, c) => apart(`${what}, in ${channel},`, read[c]!, asked[c]!, share));
  });
}

export function mergeBaseGpu(): string {
  const found = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
  const sha = (found.stdout ?? '').trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) blocked(`git merge-base HEAD origin/main found no commit to compare with: ${(found.stderr ?? '').trim()}`);
  const tree = join(REPO, 'target', 'acceptance-6316-base', sha);
  if (!existsSync(tree)) {
    const part = `${tree}.part`;
    rmSync(part, { recursive: true, force: true });
    mkdirSync(part, { recursive: true });
    execFileSync('git', ['archive', '--format=tar', '-o', `${part}.tar`, sha], { cwd: REPO });
    execFileSync('tar', ['-xf', `${part}.tar`, '-C', part]);
    rmSync(`${part}.tar`);
    renameSync(part, tree);
  }
  const error = leasedBuild(tree, join(tree, 'target'), false);
  if (error.startsWith('INCONCLUSIVE:')) expect.fail(error);
  if (error !== '') blocked(`the merge base ${sha.slice(0, 12)} doesn't build: ${error}`);
  return join(tree, 'target', 'debug', 'deep-gpu');
}
