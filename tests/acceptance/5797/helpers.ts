import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { valueAt } from '../265/helpers.ts';
import { REPO } from '../449/helpers.ts';
import {
  BLENDED_Z, DUST, FLICKS, FPS, HELD_X, WALKER_Y, arr, birthsOf, bucketOf, frameTime, logicWalker, obj, rowsHash, runNoop, show,
  stillWalker, view3d, type Birth, type JsonObject, type V3,
} from '../451-redraft-3010-b/helpers.ts';

export { TIMEOUT, show, useDeepGpu, useTempDir } from '../451-redraft-3010-b/helpers.ts';
export { type Birth, type V3 };

export const CRITERIA = { 1: '#5797.b74844e6', 2: '#5797.e2ccf017' } as const;

export const LAST_FIRST_BUCKET_FRAME = FPS - 1;
export const ANCHOR_AT_ZERO: V3 = [valueAt(HELD_X, 0), WALKER_Y, valueAt(BLENDED_Z, 0)];

export function designSentences(heading: string): string[] {
  const doc = readFileSync(join(REPO, 'docs', 'canvas-primitives.md'), 'utf8');
  const section = doc.split(`\n${heading}\n`)[1]?.split('\n#### ')[0];
  expect(section, `docs/canvas-primitives.md has the section ${heading}`).toBeDefined();
  const semantics = section!.split('\n').find((line) => line.startsWith('**Semantics:**'));
  expect(semantics, `${heading} has a Semantics line`).toBeDefined();
  return semantics!.split(/(?<=\.)\s+(?=[A-Z])/);
}

const playWithEvaluate = (doc: string, assets: Record<string, string>, from: number, frames: number, evaluate: string[]): JsonObject =>
  view3d({ doc, assets, fps: FPS, from, frames, particles: ['dust'], particle_cull: 'none', ...(evaluate.length ? { evaluate } : {}) });

export interface Played { births: Birth[]; drawn: V3[]; hashes: string[] }
export function playFirstSecond(bin: string, dir: string): Played {
  const logic = logicWalker(dir);
  const [still, played] = runNoop(bin, dir, [
    { call: 'particles', doc: stillWalker(dir), t: [0], items: ['dust'] },
    playWithEvaluate(logic.doc, logic.assets, 0, LAST_FIRST_BUCKET_FRAME + 1, ['items/walker/at/pos']),
  ]);
  expect(played!['code'], `the logic walker is drawn from frame 0, not refused: ${show(played)}`).toBeUndefined();
  const frames = arr(played!['frames'], 'the logic walker played: frames').map((f, i) => obj(f, `played frames[${i}]`));
  expect(frames.map((f) => f['frame']), `playing draws frames 0 to ${LAST_FIRST_BUCKET_FRAME}`).toEqual(Array.from({ length: LAST_FIRST_BUCKET_FRAME + 1 }, (_, n) => n));
  return {
    births: birthsOf(still!, 'dust', 'dust on a walker nothing moves'),
    drawn: frames.map((f) => obj(f['values'], `frame ${String(f['frame'])}: values`)['items/walker/at/pos'] as V3),
    hashes: frames.map((f) => String(obj(obj(f['particles'], `frame ${String(f['frame'])}: particles`)['dust'], 'particles.dust')['hash'])),
  };
}

export function seekOneFrame(bin: string, dir: string, n: number): string {
  const logic = logicWalker(dir);
  const [reply] = runNoop(bin, dir, [playWithEvaluate(logic.doc, logic.assets, n, 1, [])]);
  expect(reply!['code'], `the logic walker sought to frame ${n} is drawn, not refused: ${show(reply)}`).toBeUndefined();
  const frame = arr(reply!['frames'], `sought to frame ${n}: frames`).map((f, i) => obj(f, `sought frames[${i}]`)).find((f) => f['frame'] === n);
  expect(frame, `seeking draws frame ${n}`).toBeDefined();
  return String(obj(obj(frame!['particles'], `frame ${n}: particles`)['dust'], 'particles.dust')['hash']);
}

export const firstBucket = (births: readonly Birth[]): Birth[] => births.filter((b) => bucketOf(b.born) === 0);

export function dustHashAt(n: number, births: readonly Birth[], drawn: readonly V3[], firstAt: V3): string {
  const t = frameTime(n) / FLICKS;
  return rowsHash(Array.from({ length: DUST.count }, (_, row) => {
    const p = births.find((b) => b.row === row && b.born <= t && t < b.ends);
    if (!p) return null;
    return bucketOf(p.born) === 0 ? firstAt : drawn[bucketOf(p.born)]!;
  }));
}

export function misplacedAt(n: number, got: string, births: readonly Birth[], drawn: readonly V3[], how: string): string | null {
  const want = dustHashAt(n, births, drawn, ANCHOR_AT_ZERO);
  if (got === want) return null;
  const asDrawnAtZero = dustHashAt(n, births, drawn, drawn[0]!);
  const where = got === asDrawnAtZero ? `where drawing placed walker at frame 0, ${show(drawn[0])}` : 'at neither place';
  return `${how} frame ${n} (${(frameTime(n) / FLICKS).toFixed(4)} s): dust's first-bucket particles stand ${where}, not at ${show(ANCHOR_AT_ZERO)}, step 0's value of stride.z held from t(0) (hash ${got.slice(0, 12)}, want ${want.slice(0, 12)})`;
}
