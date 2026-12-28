import { describe, it } from 'vitest';
import {
  CHART_ROWS, CRITERIA, MUZZLE, PLANTED, READOUT_TEXT, SPEED, Script, TIMEOUT, bakeOf, chartColumn, columnOf, docId, entryTime, failsNaming, labDoc, landingFailures, landingTimes,
  landingsJudgesFailTheirPlants, none, numberShown, presented, readoutFailures, runShow, sameWhenSought, secs, valuesOf, useBins, useFolders,
  type JsonObject, type Landing, type Planted, type Press, type Shown,
} from './helpers.ts';

const ID = CRITERIA[4];
const bin = useBins(['deep-show']);
const folder = useFolders();
const LAB = docId(1);
const SHOTS = [{ deg: 30, set: 0.5, press: 1.004 }, { deg: 45, set: 3, press: 4.004 }, { deg: 60, set: 6, press: 7.004 }];
const PATHS = [READOUT_TEXT, CHART_ROWS, chartColumn('x'), chartColumn('angle')];
const DUE = SHOTS.map((s) => s.press + (2 * SPEED * Math.sin((s.deg * Math.PI) / 180)) / 9.81);
const TIMES = [secs(0.9), ...DUE.flatMap((t) => [-0.2, -0.05, 0.05, 0.2, 0.9].map((d) => secs(t + d))), secs(15)];
const SOUGHT = [9, 2, 14, 0, 6, 11, 4, 16, 1, 13, 8, 3, 15, 5, 10, 7, 12].map((i) => TIMES[i]!);

interface Read { presses: Press[]; landings: Landing[]; played: Map<number, JsonObject>; sought: Map<number, JsonObject>; edges: Map<number, JsonObject> }
function read(planted?: Planted): Read {
  const s = new Script();
  const shown = s.present(LAB, labDoc({ title: 'Three launches with a readout and a landing chart', from: true, readout: 'computed', chart: true }));
  s.enter('p1', 'speed', SPEED, secs(0.3));
  const presses = SHOTS.map((shot) => { s.enter('p1', 'angle', shot.deg, secs(shot.set)); return s.enter('p1', 'fire', true, secs(shot.press)); });
  const world = s.world(LAB);
  const played = TIMES.map((t) => s.frame(LAB, t, PATHS));
  const sought = SOUGHT.map((t) => s.frame(LAB, t, PATHS));
  const first = runShow(bin('deep-show'), folder(), { docs: [LAB], ...(planted ? { planted } : {}) }, s.calls);
  presented(first[shown]!, 'the launcher lab with its landings readout and point chart');
  const landings = landingTimes(bakeOf(first[world]!, 'the lab after three presses').rows);
  const edge = landings.flatMap((l) => [l.t - 1, l.t]);
  const again = new Script();
  again.present(LAB, labDoc({ title: 'Three launches with a readout and a landing chart', from: true, readout: 'computed', chart: true }));
  again.enter('p1', 'speed', SPEED, secs(0.3));
  SHOTS.forEach((shot) => { again.enter('p1', 'angle', shot.deg, secs(shot.set)); again.enter('p1', 'fire', true, secs(shot.press)); });
  const edges = edge.map((t) => again.frame(LAB, t, PATHS));
  const second = edge.length ? runShow(bin('deep-show'), folder(), { docs: [LAB], ...(planted ? { planted } : {}) }, again.calls) : [];
  const frame = (r: JsonObject[], i: number, t: number): [number, JsonObject] => [t, valuesOf(r[i]!, `the frame at ${t} flicks`)];
  return {
    presses: SHOTS.map((shot, i) => ({ t: entryTime(first[presses[i]!]!, 'fire', `press ${i + 1}`), deg: shot.deg, speed: SPEED })), landings,
    played: new Map(TIMES.map((t, i) => frame(first, played[i]!, t))), sought: new Map(SOUGHT.map((t, i) => frame(first, sought[i]!, t))),
    edges: new Map(edge.map((t, i) => frame(second, edges[i]!, t))),
  };
}
const shownOf = (frames: ReadonlyMap<number, JsonObject>): Shown[] => [...frames].map(([t, v]) => ({ t, readout: numberShown(v[READOUT_TEXT]), rows: columnOf(v[chartColumn('x')]), text: String(v[READOUT_TEXT]) }));
function chartFailures(frames: ReadonlyMap<number, JsonObject>, landings: readonly Landing[]): string[] {
  const failures: string[] = [];
  for (const [t, v] of frames) {
    const past = landings.filter((l) => l.t <= t).length;
    if (v[CHART_ROWS] !== past) failures.push(`at ${t} flicks the chart's row count reads ${JSON.stringify(v[CHART_ROWS] ?? null)}, not ${past}`);
    const angles = columnOf(v[chartColumn('angle')]);
    const want = SHOTS.slice(0, past).map((s) => s.deg);
    if (JSON.stringify(angles) !== JSON.stringify(want)) failures.push(`at ${t} flicks the chart's angle column reads ${JSON.stringify(angles)}, not ${JSON.stringify(want)}, the angle slider at each landing's flick`);
  }
  return failures;
}
const text = (frames: ReadonlyMap<number, JsonObject>): Map<number, string> => new Map([...frames].map(([t, v]) => [t, JSON.stringify(v)]));
let kept: Read | undefined;
const clean = (): Read => (kept ??= read());

describe(`${ID} three launches fill a readout bound to last(landings).point.x and a point chart, the same sought as played`, () => {
  it(`${ID} launches at 30°, 45° and 60° and 10 m/s make the readout show 8.83, 10.19 and 8.83 m within 0.1 m, each from its landing's flick on`, () => {
    landingsJudgesFailTheirPlants();
    const r = clean();
    none(landingFailures(r.landings, r.presses, MUZZLE[0], 'the lab'), 'three presses make three landings, 8.83, 10.19 and 8.83 m from the launcher');
    none(readoutFailures(shownOf(new Map([...r.played, ...r.edges])), r.landings, 0, 'played'), 'the readout shows each landing\'s x from that landing\'s flick, and the one before until then');
  }, TIMEOUT);

  it(`${ID} the point chart fed by the landings list gains exactly one row per landing at its flick, with those values`, () => {
    landingsJudgesFailTheirPlants();
    const r = clean();
    none(landingFailures(r.landings, r.presses, MUZZLE[0], 'the lab'), 'the landings the rows are of');
    none(chartFailures(new Map([...r.played, ...r.edges]), r.landings), 'one row a landing, from the flick before it to the flick of it, with the angle its slider held then');
  }, TIMEOUT);

  it(`${ID} seeking to any time gives the same readout and rows as playing`, () => {
    landingsJudgesFailTheirPlants();
    const r = clean();
    none(readoutFailures(shownOf(r.played), r.landings, 0, 'played'), 'what playing shows');
    none(sameWhenSought(text(r.played), text(r.sought), 'the readout and the chart'), 'seventeen times, sought to in another order after playing');
  }, TIMEOUT);

  it(`${ID} a planted chart that keeps its rows when sought back (${PLANTED.keepsRows}) fails, naming the time`, () => {
    landingsJudgesFailTheirPlants();
    const r = read(PLANTED.keepsRows);
    failsNaming(sameWhenSought(text(r.played), text(r.sought), 'the readout and the chart'), ['sought to', 'played to it'], PLANTED.keepsRows);
  }, TIMEOUT);
});
