import { describe, expect, it } from 'vitest';
import { TIMEOUT, checkCall, logicBin, none, onHost, prebuild } from '../190/helpers.ts';
import { AC, COUNTS, DWELLING, STEP_RULES, alive, between, framesOf, geh, judgeCall, passes, piece, playbackCall, roadsOf, ruleOf, uncounted, type Frame } from './helpers.ts';
import { HOUR, LENGTH, STREETCAR, grid, onPlane } from './scenes.ts';

prebuild(() => { logicBin(); });

const SCENE = grid();
const EVERY = 100;
let ran: ReturnType<typeof run> | undefined;
function run() {
  const p = piece(SCENE);
  const at = [...Array.from({ length: HOUR / EVERY }, (_, i) => EVERY * i), HOUR - 1];
  const [check, judged, played] = onHost([checkCall(p), judgeCall(p, HOUR), playbackCall(p, HOUR, at)]);
  return { roads: roadsOf(check!), judged: judged!, frames: framesOf(played!) };
}
const theHour = (): ReturnType<typeof run> => (ran ??= run());

function overlaps(f: Frame, lanes: number, step: number): string[] {
  const vehicles = alive(f).filter((v) => f.lane[v]! < lanes);
  return vehicles.flatMap((a) => vehicles.filter((b) => b > a && f.lane[b] === f.lane[a] && between(f.pos[a]!, f.pos[b]!) < (LENGTH[f.class[a]!]! + LENGTH[f.class[b]!]!) / 2).map((b) => `step ${step}: ${a} and ${b} on lane ${f.lane[a]}`));
}

describe(`${AC[1]} an hour of the 6 × 4 grid`, () => {
  it(`${AC[1]} red, clear, lanes, conserve, stuck and dwell pass at every step of 60 simulated minutes`, () => {
    const { roads, judged, frames } = theHour();
    expect(roads.signals.map((s) => s.junction).sort(), 'the 12 signalled junctions').toEqual(SCENE.junctions.filter((j) => j.signals).map((j) => j.id).sort());
    passes(judged, STEP_RULES, HOUR);
    none([...frames].flatMap(([k, f]) => overlaps(f, roads.lanes.length, k)), 'bodies that overlap on one lane');
    none([...frames].filter(([, f]) => uncounted(f) !== 0).map(([k, f]) => `step ${k}: ${f.entered} entered, ${f.left} left, ${alive(f).length} present`), 'steps whose arrays lose or gain a vehicle');
    const dwelling = [...frames.values()].flatMap((f) => alive(f).filter((v) => f.class[v] === STREETCAR && f.state[v] === DWELLING).map((v) => f.pos[v]!));
    const served = SCENE.tram!.stops.filter((s) => dwelling.some((at) => between(at, onPlane(s.at)) <= LENGTH[STREETCAR]! / 2 + 3.5));
    expect(served.map((s) => s.id), 'the stops where a streetcar dwelt').toEqual(SCENE.tram!.stops.map((s) => s.id));
  }, TIMEOUT);

  it(`${AC[1]} roads.counts passes at all 16 counted edges`, () => {
    const { judged, frames } = theHour();
    const counts = ruleOf(judged, COUNTS);
    expect([counts.verdict, counts.fails], `${COUNTS} passes`).toEqual(['PASS', []]);
    const given = Object.entries(SCENE.counts).map(([edge, quarters]) => [edge, quarters.reduce((a, b) => a + b, 0)]);
    expect(given.length, 'counted edges').toBe(16);
    expect(counts.edges.map((e) => [e.edge, e.given]).sort(), 'every counted edge with its hour\'s given count').toEqual(given.sort());
    none(counts.edges.filter((e) => !(geh(e.counted, e.given) < 5)).map((e) => `${e.edge}: ${e.counted} against ${e.given}`), 'edges at GEH 5 or more');
    const last = frames.get(HOUR - 1)!;
    const streetcars = last.entered - counts.edges.reduce((n, e) => n + e.counted, 0);
    expect(streetcars, 'the edges count every vehicle that entered but the hour\'s streetcars, one every ten minutes').toBeGreaterThanOrEqual(5);
    expect(streetcars, 'the edges count every vehicle that entered but the hour\'s streetcars, one every ten minutes').toBeLessThanOrEqual(7);
    expect(last.left, 'vehicles that crossed the map and left').toBeGreaterThan(0);
  }, TIMEOUT);
});
