import { describe, it } from 'vitest';
import { GRID, gridPanels } from './fixtures.ts';
import { AC, TIMEOUT, failsNaming, finalCall, fmt, linearOf, none, realtimeCall, runTraced, useDir, useGpu, type Picture, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function lineWidthPx(picture: Picture, panel: number): number {
  const [across, high] = GRID.size; const pxPerMeter = GRID.focal / GRID.distances[panel]!; const side = high / pxPerMeter;
  const firstMidCell = Math.ceil((panel - 1.5) * side + 0.5) - 0.5; const lastMidCell = Math.floor((panel - 0.5) * side + 0.5) - 0.5;
  const from = firstMidCell * pxPerMeter + across / 2; const to = lastMidCell * pxPerMeter + across / 2;
  const betweenLines = Array.from({ length: high }, (_, row) => row).filter((row) => { const y = (high / 2 - row - 0.5) / pxPerMeter; return Math.abs(y - Math.round(y)) > 0.3; });
  let ink = 0;
  for (const row of betweenLines) for (let x = from; x < to; x++) ink += picture.at(x, row, 0);
  return ink / betweenLines.length / (lastMidCell - firstMidCell);
}
function widthsApart(planted?: Planted): string[] {
  const out = dir(); const panels = gridPanels(out);
  const [realtime, final] = runTraced(gpu(), out, [realtimeCall(panels), finalCall(panels, { samples: 64 })], planted)
    .map((reply, k) => linearOf(out, reply, panels.size, k === 0 ? 'the grid in real time' : 'the grid\'s final'));
  return GRID.distances.flatMap((distance, k) => {
    const [drawn, traced] = [lineWidthPx(realtime!, k), lineWidthPx(final!, k)];
    return Math.abs(traced - drawn) <= 0.5 ? [] : [`the operator grid at ${distance} m: its lines are ${fmt(traced)} px wide in the final and ${fmt(drawn)} px in the real-time frame, more than 0.5 px apart`];
  });
}

describe(`${AC[3]} grid lines an operator antialiases with fwidth, at 12, 24 and 48 m`, () => {
  it(`${AC[3]} the lines are as wide in a final as in the real-time frame within 0.5 px at each distance`, () => {
    none(widthsApart(), 'the grid lines');
  }, TIMEOUT);

  it(`${AC[3]} a planted final that gives the steps a derivative of 0 draws lines under a pixel wide, naming the operator`, () => {
    failsNaming(widthsApart('final_derivatives_zero'), 'operator grid', '--planted final_derivatives_zero');
  }, TIMEOUT);
});
