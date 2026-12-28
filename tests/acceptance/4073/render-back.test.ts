import { describe, expect, it } from 'vitest';
import {
  BALL_AT, CHART, CHART_ROWS, CRITERION, READOUT_TEXT, SPEED, Script, TIMEOUT, UNPLAYED, afterLandingFailures, bakeOf, chartColumn, chartHolding, columnOf, docId,
  evalPictureOf, failsNaming, inSeconds, labDoc, landingTimes, none, numberShown, presented, rangeOf, replayStillFailures, runLab, secs, stillOf, str, useBins, useFolders,
  valuesOf, type JsonObject, type ReplayTimes, type Still,
} from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const LAB = docId(1);
const HOLDING = docId(2);
const SIZE: [number, number] = [960, 540];
const AFTER_LANDING = secs(5);

function pressed(s: Script, document: JsonObject): number {
  const shown = s.present(LAB, document);
  s.enter('p1', 'speed', SPEED, secs(0.3));
  s.enter('p1', 'angle', 45, secs(0.5));
  s.enter('p1', 'fire', true, secs(2));
  return shown;
}

function stillAfterLanding(planted?: string): string[] {
  const lab = labDoc({ title: 'The launch lab', from: true, readout: 'computed', chart: true });
  const first = new Script();
  pressed(first, lab);
  const read = first.frame(LAB, AFTER_LANDING, [READOUT_TEXT, CHART_ROWS, chartColumn('x'), chartColumn('angle')]);
  const values = valuesOf(runLab(bin('deep-show'), folder(), [LAB], first.calls, planted)[read]!, `eval at ${inSeconds(AFTER_LANDING)}`);
  const text = str(values[READOUT_TEXT], 'the readout eval reads');
  const shownX = numberShown(text);
  expect(shownX !== null && Math.abs(shownX - rangeOf(45)) <= 0.1, `eval reads the readout ${JSON.stringify(text)} after the landing: 10.19 m within 0.1 m`).toBe(true);
  expect(values[CHART_ROWS], 'eval reads one chart row after the landing').toBe(1);
  const x = columnOf(values[chartColumn('x')]);
  const angle = columnOf(values[chartColumn('angle')]);
  expect(x?.length === 1 && angle?.length === 1, `eval reads the row's x and angle: ${JSON.stringify([values[chartColumn('x')], values[chartColumn('angle')]])}`).toBe(true);

  const s = new Script();
  const shown = pressed(s, lab);
  const holding = s.present(HOLDING, labDoc({ title: 'The launch lab', from: true, items: { [CHART]: chartHolding({ x: values[chartColumn('x')]!, angle: values[chartColumn('angle')]! }, 1) } }));
  const picture = s.call({ call: 'eval', doc: LAB, t: AFTER_LANDING, pixels: true, size: [...SIZE] });
  const back = s.renderBack(LAB, AFTER_LANDING, 1, SIZE);
  const backHolding = s.renderBack(HOLDING, AFTER_LANDING, 1, SIZE);
  const evidence = folder();
  const r = runLab(bin('deep-show'), evidence, [LAB, HOLDING], s.calls, planted);
  presented(r[shown]!, 'the launch lab with its landings readout and point chart');
  presented(r[holding]!, 'the same lab whose chart holds eval\'s row as fixed columns');
  return afterLandingFailures(
    AFTER_LANDING,
    stillOf(evidence, r[back]!, `the lab's render_back still at ${inSeconds(AFTER_LANDING)}`),
    evalPictureOf(evidence, r[picture]!, `eval's picture at ${inSeconds(AFTER_LANDING)}`),
    stillOf(evidence, r[backHolding]!, `the holding lab's render_back still at ${inSeconds(AFTER_LANDING)}`),
    { text, x: x![0]!, angle: angle![0]! },
    'the launch lab after its landing',
  );
}

function stillsAboutReplay(planted?: string): string[] {
  const lab = labDoc({ title: 'The launch lab with its replay', from: true, replay: true });
  const first = new Script();
  pressed(first, lab);
  const world = first.world(LAB);
  const landing = landingTimes(bakeOf(runLab(bin('deep-show'), folder(), [LAB], first.calls, planted)[world]!, 'the lab after the press').rows)[0];
  expect(landing, 'the press launches the ball and it lands, so a replay starts at the landing').toBeDefined();
  const tc = landing!.t;
  const times: ReplayTimes = { inside: tc + secs(4), child: tc - secs(1), after: tc + secs(10.5) };

  const s = new Script();
  const shown = pressed(s, lab);
  const ballInside = s.frame(LAB, times.inside, [BALL_AT]);
  const ballChild = s.frame(LAB, times.child, [BALL_AT]);
  const asked = { inside: s.renderBack(LAB, times.inside, 1, SIZE), child: s.renderBack(LAB, times.child, 1, SIZE), after: s.renderBack(LAB, times.after, 1, SIZE) };
  const evidence = folder();
  const r = runLab(bin('deep-show'), evidence, [LAB], s.calls, planted);
  presented(r[shown]!, 'the launch lab with its replay');
  expect(valuesOf(r[ballInside]!, `eval at ${inSeconds(times.inside)}`)[BALL_AT], `eval shows the ball 4 s into the replay where it shows it at the child time ${inSeconds(times.child)}`)
    .toEqual(valuesOf(r[ballChild]!, `eval at ${inSeconds(times.child)}`)[BALL_AT]);
  const still = (k: keyof ReplayTimes): Still => stillOf(evidence, r[asked[k]]!, `the render_back still at ${inSeconds(times[k])}`);
  return replayStillFailures(tc, times, { inside: still('inside'), child: still('child'), after: still('after') }, 'the launch lab with its replay');
}

describe(`${CRITERION} render_back stills after a landing and inside a replay`, () => {
  it(`${CRITERION} a render_back still after the 45°, 10 m/s landing draws the readout's 10.19 m as eval's picture of that time draws it, and the chart's one point eval reads`, () => {
    none(stillAfterLanding(), 'the still after the landing shows what eval reads');
  }, TIMEOUT);

  it(`${CRITERION} a render_back still 4 s into the landing's replay is the frame at its child time, 1 s before the landing, and differs from the still after the replay`, () => {
    none(stillsAboutReplay(), 'the still inside the replay shows the replay');
  }, TIMEOUT);

  it(`${CRITERION} a planted render_back that draws the revision unplayed (${UNPLAYED}) fails both, naming the readout, the chart's point and the time inside the replay`, () => {
    failsNaming(stillAfterLanding(UNPLAYED), [inSeconds(AFTER_LANDING), 'the readout', 'the chart\'s point'], 'the still after the landing under the plant');
    failsNaming(stillsAboutReplay(UNPLAYED), ['4 s into the replay'], 'the stills about the replay under the plant');
  }, TIMEOUT);
});
