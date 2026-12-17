import { describe, expect, it } from 'vitest';
import {
  CRITERION, SESSION_ITEMS, SPEED, Script, TIMEOUT, WINDOW, docId, failsNaming, failuresOrThrown, inSeconds, labDoc, none, num, pointPlacementFailures, presented, screenOf,
  secs, stillOf, useBins, useFolders, type Image,
} from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const LAB = docId(1);
const REV = 1;
const AT = secs(7.45);
const PANEL_ORIGIN: [number, number] = [0, 0];

function windowAndStillOfLab(chart: boolean, planted?: string): { window: Image; still: Image } {
  const what = `the launch lab ${chart ? 'with' : 'without'} its chart`;
  const s = new Script();
  const shown = s.present(LAB, labDoc({ title: 'The launch lab', from: true, readout: 'computed', chart, replay: true, panel: true }));
  s.enter('p1', 'speed', SPEED, secs(0.3));
  s.enter('p1', 'angle', 45, secs(0.5));
  s.enter('p1', 'fire', true, secs(2));
  const back = s.renderBack(LAB, AT, REV, WINDOW);
  const evidence = folder();
  const r = screenOf(bin('deep-show'), evidence, [LAB], s.calls, AT, planted);
  presented(r.replies[shown]!, what);
  expect(num(r.replies[shown]!['rev'], `${what}: the show's revision`), `${what} is shown as revision ${REV}, the one render_back draws`).toBe(REV);
  return { window: r.window, still: stillOf(evidence, r.replies[back]!, `${what}: render_back at ${inSeconds(AT)}, revision ${REV}`) };
}

function chartPointFailures(planted?: string): string[] {
  const withChart = windowAndStillOfLab(true, planted);
  const withoutChart = windowAndStillOfLab(false, planted);
  return pointPlacementFailures(
    inSeconds(AT),
    { withChart: withChart.window, withoutChart: withoutChart.window },
    { withChart: withChart.still, withoutChart: withoutChart.still },
    PANEL_ORIGIN,
  );
}

describe(`${CRITERION} the window draws the launch lab's chart point where render_back draws it`, () => {
  it(`${CRITERION} deep-show screen of the launch lab 7.45 s after a 45°, 10 m/s fire at 2 s draws the chart's marks@1 point from the landings list within 1 px of where render_back draws it for the same revision and time`, () => {
    none(chartPointFailures(), 'the window\'s chart point');
  }, TIMEOUT);

  it(`${CRITERION} a planted window that draws a 3D panel's 2D items from the session's own drawing (${SESSION_ITEMS}) fails the chart-point test`, () => {
    failsNaming(failuresOrThrown(() => chartPointFailures(SESSION_ITEMS)), [], `the window under ${SESSION_ITEMS}`);
  }, TIMEOUT);
});
