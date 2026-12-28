import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, KEY, failsNaming, floorDoc, floorStamps, framesNumbered, layerOf, paintOn, requireGpu, requireReferenceMac, run, useBin, useOut, view3dCall, view3dFrames, writeJson,
  type Planted, type V3Frame,
} from './helpers.ts';

const bin = useBin();
const out = useOut();
const SECONDS = 180;
const END = SECONDS * 60;
const SEATS = 8;

interface Refold { problems: string[]; settleMs: number | null; stamps: number }

function refold(planted?: Planted): Refold {
  const dir = out();
  const stamps = floorStamps(100_000, END, SEATS, 8);
  const doc = writeJson(dir, 'eight-seats.json', floorDoc('eight-seats-263', stamps, SECONDS + 1, 4096));
  const [played, sought] = run(bin(), dir, [
    view3dCall({ doc, fps: 60, frames: END + 1, capture: [END], read: [KEY] }),
    view3dCall({ doc, fps: 60, frames: 3, seeks: [{ after: 1, to: END }], capture: [END], read: [KEY] }),
  ], planted).map((r, i) => view3dFrames(r, ['the straight play to the end', 'the seek to the end'][i]!));
  const end = framesNumbered(played!, END)[0];
  expect(end, `the straight play drew frame ${END}`).toBeDefined();
  const want = layerOf(dir, end!, 'the straight play');
  const after: V3Frame[] = framesNumbered(sought!, END);
  const problems: string[] = [];
  const shown = after.filter((f) => paintOn(f, 'the seek').canonical);
  if (shown.length === 0) problems.push(`the seek to frame ${END} never drew a canonical frame`);
  for (const f of after) {
    const p = paintOn(f, 'the seek');
    if (p.canonical && p.settling) problems.push(`frame ${f.frame} (reply entry ${f.index}) is canonical while it reports settling`);
    if (!p.canonical) continue;
    const got = layerOf(dir, f, `the seek's frame ${f.frame} (reply entry ${f.index})`);
    if (got.hash !== want.hash) problems.push(`frame ${f.frame} (reply entry ${f.index}) is shown as canonical before the refold ends: its layer hashes ${got.hash}, the full fold ${want.hash}`);
  }
  const settleMs = shown[0] ? paintOn(shown[0], 'the seek').settleMs : null;
  return { problems, settleMs, stamps: stamps.length };
}

describe(`${AC[4]} a seek refolds the layer and shows nothing canonical before it ends`, () => {
  it(`${AC[4]} after a seek to the end of the 3-minute, 8-seat fixture no frame before the refold ends is shown as canonical`, () => {
    requireGpu();
    expect(refold().problems).toEqual([]);
  }, 3_600_000);

  it(`${AC[4]} a planted refold that marks a partial layer final (--planted paint_refold_marks_partial_final) fails, naming the frame`, () => {
    requireGpu();
    failsNaming(refold('paint_refold_marks_partial_final').problems, [/frame \d+ \(reply entry \d+\) is shown as canonical before the refold ends/], 'the planted paint_refold_marks_partial_final');
  }, 3_600_000);

  it(`${AC[4]} the refold time after the seek is measured on the reference Mac and recorded as the seek's settle reading`, () => {
    const model = requireReferenceMac();
    const r = refold();
    expect(r.problems).toEqual([]);
    expect(r.settleMs, 'the first canonical frame after the seek reports settle_ms').not.toBeNull();
    const keep = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-263-evidence');
    mkdirSync(keep, { recursive: true });
    const file = join(keep, 'refold-settle.json');
    writeFileSync(file, `${JSON.stringify({ criterion: AC[4], machine: model, stamps: r.stamps, seats: SEATS, settle_ms: r.settleMs })}\n`);
    console.log(`the seek's settle reading: ${r.settleMs} ms over ${r.stamps} stamps on ${model}, recorded in ${file}`);
  }, 3_600_000);
});
