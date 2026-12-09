import { describe, expect, it } from 'vitest';
import {
  AC, floorDoc, floorStamps, judge, num, paintOn, requireReferenceMac, run, useBin, useOut, view3dCall, view3dFrames, writeJson,
} from './helpers.ts';

const bin = useBin();
const out = useOut();
const SECONDS = 180;
const END = SECONDS * 60;
const FOLD_MS = 4;
const STORAGE_MB = 128;

const p95 = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.ceil(0.95 * xs.length) - 1]!;

describe(`${AC[8]} the 8-seat fixture's fold stays within the showpiece's operator time and storage`, () => {
  it(`${AC[8]} on the reference Mac, folding each frame's new stamps and the unconfirmed tiles stays within 4 ms at p95, and the key, the resolve, the stamp list and the tiles within 128 MB`, () => {
    requireReferenceMac();
    const dir = out();
    const doc = writeJson(dir, 'eight-seats.json', floorDoc('eight-seats-263', floorStamps(100_000, END, 8, 8), SECONDS + 1, 4096));
    const call = view3dCall({ doc, fps: 60, frames: END + 1, match: { seats: 8, behind: 8 }, timings: true });
    run(bin(), dir, [call]);
    const folds: number[] = [];
    const storage: number[] = [];
    for (let i = 0; i < 5; i++) {
      const frames = view3dFrames(run(bin(), dir, [call])[0]!, `run ${i + 1}`);
      const rows = frames.map((f) => paintOn(f, `run ${i + 1}`));
      folds.push(p95(rows.map((p, k) => num(p.foldMs, `run ${i + 1}: frame ${frames[k]!.frame}'s fold_ms`))));
      storage.push(Math.max(...rows.map((p, k) => {
        expect(p.bytes, `run ${i + 1}: frame ${frames[k]!.frame} reports the layer's bytes`).not.toBeNull();
        return ['key', 'resolve', 'stamps', 'tiles'].reduce((s, part) => s + num(p.bytes![part], `run ${i + 1}: bytes.${part}`), 0) / 1e6;
      })));
    }
    judge('the paint fold p95, ms a frame', folds, FOLD_MS);
    judge('the paint layer\'s storage, MB', storage, STORAGE_MB);
  }, 3_600_000);
});
