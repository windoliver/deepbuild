import { describe, expect, it } from 'vitest';
import { TIMEOUT, framesOf, none, useDir, useGpu } from '../1634/helpers.ts';
import { fence } from '../3257/chains.ts';
import { onReferenceMac, writeMap, type Asset } from '../3257/helpers.ts';
import { AC, FRAME, MOVE, countOf, draw, everyFrame, metresAt, moveDoc, points, useBase, viewCall } from './helpers.ts';

const bin = useGpu();
const base = useBase();
const dir = useDir();
const pxAt = (n: number): number => 512 / (metresAt(MOVE.far) + ((metresAt(MOVE.near) - metresAt(MOVE.far)) * n) / (MOVE.frames - 1));

function counts(b: string, sha: Asset | null, what: string): number[] {
  const out = dir();
  const call = viewCall(out, what, moveDoc(what, sha?.sha ?? null), sha ? [sha] : [], ['ids'], { fps: MOVE.fps, frames: MOVE.frames, capture: everyFrame() });
  const frames = framesOf(out, draw(b, out, [call])[0]!, FRAME, what);
  expect(frames.map((f) => f.frame), `${what}: every frame of the move captured`).toEqual(everyFrame());
  return frames.map((f) => countOf(f, 'fence', `${what}: frame ${f.frame}`));
}
const stepsOf = (shares: readonly number[]): { n: number; step: number }[] => shares.slice(1).map((s, i) => ({ n: i, step: s - shares[i]! }));
const worst = (shares: readonly number[]): { n: number; step: number } => stepsOf(shares).reduce((a, b) => (Math.abs(b.step) > Math.abs(a.step) ? b : a));
const said = (w: { n: number; step: number }): string => `${(100 * w.step).toFixed(2)} points from frame ${w.n} to ${w.n + 1} (${pxAt(w.n).toFixed(1)} to ${pxAt(w.n + 1).toFixed(1)} px)`;

describe(`${AC[3]} the share holds steady as the camera moves in`, () => {
  it(`${AC[3]} moving in from 64 to 128 px over 60 frames the share never moves by more than 3 points from one frame to the next, the merge base's worst step shown`, () => {
    onReferenceMac();
    const map = writeMap(dir(), 'fence', fence());
    const opaque = counts(bin(), null, 'opaque-move');
    const share = (c: number[]): number[] => c.map((n, i) => n / opaque[i]!);
    const before = share(counts(base(), map, 'fence-move-base'));
    console.log(`${AC[3]}: the merge base's shares ${before.map(points).join(', ')}; its worst step ${said(worst(before))}`);
    const after = share(counts(bin(), map, 'fence-move'));
    console.log(`${AC[3]}: this checkout's shares ${after.map(points).join(', ')}; its worst step ${said(worst(after))}`);
    expect(after, 'the move this checkout draws differs from the merge base\'s, so its steps are the change\'s').not.toEqual(before);
    none(stepsOf(after).flatMap((w) => (Math.abs(w.step) > 0.03 + 1e-9 ? [`the share moves ${said(w)}, more than 3`] : [])), 'the move in');
  }, TIMEOUT);
});
