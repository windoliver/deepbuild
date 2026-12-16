import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AT, CHART_ROWS, CRITERION, SESSION_ITEMS, SIZE, Script, TIMEOUT, Unreached, chartColumn, columnOf, differingEdges, docId, firedLab, inSeconds, labWith, presented, screenOf,
  stillOf, useBins, useFolders, valuesOf, windowPointFailures, type Image,
} from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const LAB = docId(1);

interface Drawn { window: Image; still: Image }
function drawnAfterFire(show: string, chart: boolean, planted?: string): Drawn | string {
  const what = chart ? 'the launch lab after its fire' : 'the same lab without its chart';
  const s = new Script();
  const shown = firedLab(s, LAB, labWith(chart));
  const read = chart ? s.frame(LAB, AT, [CHART_ROWS, chartColumn('x'), chartColumn('angle')]) : -1;
  const back = s.renderBack(LAB, AT, 1, SIZE);
  const evidence = folder();
  const shot = screenOf(show, evidence, join(folder(), 'window.png'), LAB, s.calls, what, planted);
  if (typeof shot === 'string') return shot;
  presented(shot.replies[shown]!, what);
  if (chart) {
    const values = valuesOf(shot.replies[read]!, `eval of ${what} at ${inSeconds(AT)}`);
    const x = columnOf(values[chartColumn('x')]);
    const angle = columnOf(values[chartColumn('angle')]);
    expect(values[CHART_ROWS], `${what}: eval reads one chart row at ${inSeconds(AT)}, from the world's landings list`).toBe(1);
    expect(x?.length === 1 && Math.abs(x[0]! - 10.19) <= 0.05 && angle?.length === 1 && angle[0] === 45, `${what}: the row is x 10.19, y 45: ${JSON.stringify([values[chartColumn('x')], values[chartColumn('angle')]])}`).toBe(true);
  }
  return { window: shot.window, still: stillOf(evidence, shot.replies[back]!, `render_back of ${what} at ${inSeconds(AT)}`) };
}

function chartPointFailures(show: string, planted?: string): string[] {
  const lab = drawnAfterFire(show, true, planted);
  const bare = drawnAfterFire(show, false, planted);
  const refused = [lab, bare].filter((d): d is string => typeof d === 'string');
  if (refused.length) return refused;
  const [withChart, withoutChart] = [lab as Drawn, bare as Drawn];
  const backPoint = differingEdges(withChart.still, withoutChart.still);
  expect(backPoint, `render_back at ${inSeconds(AT)} draws the chart's point: its still of the lab differs from its still of the lab without the chart`).not.toBeNull();
  return windowPointFailures(backPoint!, { lab: withChart.window, bare: withoutChart.window }, 'the launch lab in deep-show screen');
}

function failuresCountingStops(show: string, planted: string): string[] {
  try {
    return chartPointFailures(show, planted);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (e instanceof Unreached || message.startsWith('BLOCKED:')) throw e;
    return [`the check stops: ${message}`];
  }
}

describe(`${CRITERION} deep-show screen draws the launch lab's chart point where render_back draws it`, () => {
  it(`${CRITERION} deep-show screen of the launch lab at 7.45 s, after the 45°, 10 m/s fire at 2 s and inside its replay, draws the chart's marks@1 point at the panel position render_back draws it for the same revision and time, within 1 px`, () => {
    const failures = chartPointFailures(bin('deep-show'));
    expect(failures, `the window draws the chart's point where render_back does:\n  ${failures.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${CRITERION} a planted window that draws a 3D panel's 2D items from the session's own drawing (${SESSION_ITEMS}) fails the chart point's check`, () => {
    const failures = failuresCountingStops(bin('deep-show'), SESSION_ITEMS);
    expect(failures.length, `the planted ${SESSION_ITEMS} fails the check the work passes`).toBeGreaterThan(0);
  }, TIMEOUT);
});
