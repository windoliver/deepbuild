import { describe, it } from 'vitest';
import { AC, FLOOR, failsNaming, finalCodes, floorDoc, floorRows, none, only, requireMetal, runGpu, useDir, useGpu, view3dCall, writeJson, type GpuPlanted } from './helpers.ts';

const ID = AC[8];
const bin = useGpu();
const dir = useDir();

function columnFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'floor', floorDoc()), size: FLOOR.size, targets: ['final'] })], planted);
  const at = finalCodes(out, only(reply!, 'the receding floor'), FLOOR.size, 'the receding floor');
  const rows = floorRows().sort((a, b) => a.distance - b.distance);
  const x = FLOOR.column;
  const v = (y: number): number => Math.max(at(x, y, 0), at(x, y, 1), at(x, y, 2));
  const span = v(rows[rows.length - 1]!.y) - v(rows[0]!.y);
  if (span < 32) return [`the fixture's column rises ${span} code values from ${FLOOR.near} m to ${FLOOR.far} m, under 32`];
  const steps: { distance: number; text: string }[] = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1]!; const b = rows[i]!;
    for (let c = 0; c < 3; c++) {
      if (at(x, b.y, c) < at(x, a.y, c)) steps.push({ distance: b.distance, text: `row ${b.y} (${b.distance.toFixed(2)} m) is darker than row ${a.y} (${a.distance.toFixed(2)} m) in channel ${c}: ${at(x, b.y, c)} < ${at(x, a.y, c)}` });
      if (i < rows.length - 1) {
        const off = Math.abs(at(x, b.y, c) - (at(x, a.y, c) + at(x, rows[i + 1]!.y, c)) / 2);
        if (off > 1) steps.push({ distance: b.distance, text: `row ${b.y} (${b.distance.toFixed(2)} m) differs from the mean of its two neighbours in the column by ${off} code values in channel ${c}` });
      }
    }
  }
  steps.sort((p, q) => p.distance - q.distance);
  return steps.slice(0, 20).map((s, i) => (i === 0 ? `the first step: ${s.text}` : s.text));
}

describe(`${ID} uniform fog over a receding black floor`, () => {
  it(`${ID} one screen column never darkens as the floor recedes from 2 m to 50 m and no pixel differs from the mean of its two neighbours by more than 1 code value, and a planted lookup of the nearest slice fails naming the first step`, () => {
    requireMetal();
    none(columnFailures(), 'the receding floor');
    failsNaming(columnFailures('froxel_nearest_slice'), [/^the first step: row \d+ \(\d+\.\d+ m\)/], '--planted froxel_nearest_slice');
  }, 1_800_000);
});
