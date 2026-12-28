import { describe, expect, it } from 'vitest';
import {
  AT, CHART_POINT, SESSION_ITEMS, TIMEOUT, boxText, differingBox, edgesApart, failsNaming, firedAndAskedBack, inSeconds, launchLab, none, presented, screenAt, stillOf, useBins,
  useFolders, type Box,
} from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();

function chartPointFailures(planted?: string): string[] {
  const drawn = (chart: boolean) => {
    const fired = firedAndAskedBack(launchLab({ chart, readout: true }));
    const evidence = folder();
    const window = screenAt(bin('deep-show'), evidence, folder(), fired.calls, 1, planted);
    presented(window.replies[fired.shown]!, `the launch lab ${chart ? 'with' : 'without'} its chart`);
    return { window, still: stillOf(evidence, window.replies[fired.back]!, `render_back at ${inSeconds(AT)} of the lab ${chart ? 'with' : 'without'} its chart`) };
  };
  const withChart = drawn(true);
  const withoutChart = drawn(false);
  const back = differingBox(withChart.still, withoutChart.still, 1);
  expect(back, `render_back at ${inSeconds(AT)} draws the chart's point: its stills of the lab with and without the chart differ`).not.toBeNull();
  const shown: Box | null = differingBox(withChart.window.image, withoutChart.window.image, 1);
  if (!shown) return [`the window at ${inSeconds(AT)} draws no chart's point: it is the same with and without the chart, where render_back draws the point in ${boxText(back!)}`];
  const off = edgesApart(shown, back!);
  return off > 1 ? [`the window at ${inSeconds(AT)} draws the chart's point in ${boxText(shown)}, ${off.toFixed(2)} px from ${boxText(back!)}, where render_back draws it`] : [];
}

describe(`${CHART_POINT} the window draws the launch lab's chart point where render_back draws it`, () => {
  it(`${CHART_POINT} deep-show screen of the launch lab 7.45 s after a 45°, 10 m/s fire draws the chart's point from the landings list within 1 px of where render_back draws it for revision 1 at 7.45 s`, () => {
    none(chartPointFailures(), 'the window draws the chart\'s point where render_back does');
  }, TIMEOUT);

  it(`${CHART_POINT} a planted window that draws a 3D panel's 2D items from the session's own drawing (${SESSION_ITEMS}) fails, naming the chart's point at 7.45 s`, () => {
    failsNaming(chartPointFailures(SESSION_ITEMS), ['the chart\'s point', inSeconds(AT)], 'the window under the plant');
  }, TIMEOUT);
});
