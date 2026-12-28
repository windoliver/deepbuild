import { describe, expect, it } from 'vitest';
import {
  ID, LATER_PRESS, ONE_PRESS_TIMES, PLANTED, PRESS, SOUGHT_TIMES, SPAN_SECONDS, STEPS, TIMEOUT, TWO_PRESS_TIMES, bakedOf, docId, flicks, frameCall, inSeconds,
  issueFailures, labDoc, landingFailures, none, panelOf, pressCall, pressFlick, presentedFailures, replayJudgesFailTheirPlants, replaysOf, runShow, sameFramesFailures,
  showCall, shownFailures, shownOf, stepAtOrAfter, stepFailures, stepJudgesFailTheirPlants, useFolders, useShow, worldCall,
  type Baked, type JsonObject, type Shown,
} from './helpers.ts';

const bin = useShow();
const folder = useFolders();
const END = flicks(SPAN_SECONDS);
const PRESSES = [PRESS, LATER_PRESS];

interface Play { shown: JsonObject; presses: number[]; frames: Shown[]; baked: Baked }

function playedWithOnePress(planted?: string): Play & { sought: Shown[] } {
  const what = `the launch lab with a replay, fire pressed at 2.00 s${planted ? ` (planted ${planted})` : ''}`;
  const doc = docId(1);
  const before = ONE_PRESS_TIMES.filter((t) => t < PRESS);
  const after = ONE_PRESS_TIMES.filter((t) => t >= PRESS);
  const r = runShow(bin(), folder(), [doc], [
    showCall(0, doc, labDoc('The launch lab with a replay', true)),
    ...before.map((t) => frameCall(t, doc, t)),
    pressCall(PRESS, panelOf(0)),
    ...after.map((t) => frameCall(t, doc, t)),
    ...SOUGHT_TIMES.map((t) => frameCall(END, doc, t)),
    worldCall(END, doc),
  ], planted);
  const pressAt = 1 + before.length;
  return {
    shown: r[0]!,
    presses: [pressFlick(r[pressAt]!, what)],
    frames: [...before.map((t, i) => shownOf(r[1 + i]!, t, what)), ...after.map((t, i) => shownOf(r[pressAt + 1 + i]!, t, what))],
    sought: SOUGHT_TIMES.map((t, i) => shownOf(r[pressAt + 1 + after.length + i]!, t, `${what}, sought from the end`)),
    baked: bakedOf(r[r.length - 1]!, what),
  };
}

const playedTwice = new Map<string, [Play, Play]>();
function playedWithTwoPresses(planted?: string): [Play, Play] {
  const known = playedTwice.get(planted ?? '');
  if (known) return known;
  const docs = [docId(2), docId(3)];
  const names = ['the launch lab with a replay', 'the same lab without one'].map((n) => `${n}, fire pressed at 2.00 s and at 6.00 s${planted ? ` (planted ${planted})` : ''}`);
  const calls: JsonObject[] = [];
  const ask = (call: JsonObject): number => calls.push(call) - 1;
  const shows = docs.map((d, k) => ask(showCall(0, d, labDoc(k === 0 ? 'The launch lab with a replay' : 'The launch lab without a replay', k === 0))));
  const pressed: number[][] = [[], []];
  const framed: [number, number][][] = [[], []];
  for (const t of [...new Set([...TWO_PRESS_TIMES, ...PRESSES])].sort((a, b) => a - b)) {
    if (PRESSES.includes(t)) docs.forEach((_, k) => pressed[k]!.push(ask(pressCall(t, panelOf(k)))));
    if (TWO_PRESS_TIMES.includes(t)) docs.forEach((d, k) => framed[k]!.push([t, ask(frameCall(t, d, t))]));
  }
  const worlds = docs.map((d) => ask(worldCall(END, d)));
  const r = runShow(bin(), folder(), docs, calls, planted);
  const play = (k: number): Play => ({
    shown: r[shows[k]!]!,
    presses: pressed[k]!.map((i) => pressFlick(r[i]!, names[k]!)),
    frames: framed[k]!.map(([t, i]) => shownOf(r[i]!, t, names[k]!)),
    baked: bakedOf(r[worlds[k]!]!, names[k]!),
  });
  const both: [Play, Play] = [play(0), play(1)];
  playedTwice.set(planted ?? '', both);
  return both;
}

describe(`${ID[7]} the replay preset beside a world that takes inputs`, () => {
  it(`${ID[7]} with replay {on: the ball's hits on the floor} and its defaults, a 45° launch at 10 m/s pressed at 2.00 s lands at 3.44 s; the lab shows child time 1.44 s + (t − 3.44 s) ÷ 4 from 3.44 s until 13.44 s and parent time after; the ball's evaluated pose at 7.44 s equals its pose at 2.44 s; and the check accepts the preset beside a world that takes inputs`, () => {
    replayJudgesFailTheirPlants();
    const p = playedWithOnePress();
    none(presentedFailures(p.shown), 'the check accepts the replay preset beside a world that takes inputs');
    expect(p.presses, 'the press is one entry of fire on the session\'s input track, at 2.00 s').toEqual([PRESS]);
    none(landingFailures(p.baked, [PRESS]), 'a 45° launch at 10 m/s pressed at 2.00 s lands at 3.44 s');
    none(issueFailures(p.frames), 'the lab shows child time 1.44 s + (t − 3.44 s) ÷ 4 from 3.44 s until 13.44 s and parent time after, and the ball\'s evaluated pose at 7.44 s is its pose at 2.44 s');
    none(shownFailures(p.frames, p.baked, replaysOf(p.baked.hits, [PRESS])), `from the landing's own flick, ${inSeconds(p.baked.hits[0]!)}, each frame shows the time the replay's rule gives and the world's ball at that time`);
    expect(p.sought, 'seeking back to 7.44 s and to 2.44 s gives the frames playing gave').toEqual(SOUGHT_TIMES.map((t) => p.frames.find((f) => f.t === t)));
  }, TIMEOUT);

  it(`${ID[7]} a press during the replay ends it at that press's flick`, () => {
    replayJudgesFailTheirPlants();
    const [lab] = playedWithTwoPresses();
    none(presentedFailures(lab.shown), 'the check accepts the replay preset beside a world that takes inputs');
    expect(lab.presses, 'each press is one entry of fire on the session\'s input track, at 2.00 s and at 6.00 s').toEqual(PRESSES);
    none(landingFailures(lab.baked, PRESSES), 'each press launches the ball, and each launch lands 1.44 s later');
    const replays = replaysOf(lab.baked.hits, PRESSES);
    expect(replays[0]?.to, `the press at 6.00 s comes while the replay of the first landing runs (from ${inSeconds(replays[0]?.from ?? 0)})`).toBe(LATER_PRESS);
    none(shownFailures(lab.frames, lab.baked, replays), 'the lab shows child time until the press at 6.00 s and parent time from that flick on');
  }, TIMEOUT);

  it(`${ID[7]} a planted lab that reads its world at parent time while a replay runs (${PLANTED[7]}) fails, naming 7.44 s`, () => {
    replayJudgesFailTheirPlants();
    const p = playedWithOnePress(PLANTED[7]);
    none(presentedFailures(p.shown), `under ${PLANTED[7]} the check still accepts the lab`);
    none(landingFailures(p.baked, [PRESS]), `under ${PLANTED[7]} the world itself launches and lands as it should`);
    const failures = issueFailures(p.frames);
    expect(failures.filter((f) => f.includes('the lab shows')), `under ${PLANTED[7]} every other child still reads child time`).toEqual([]);
    expect(failures.some((f) => f.startsWith('7.44 s: the ball\'s evaluated pose')), `under ${PLANTED[7]} the ball's evaluated pose at 7.44 s isn't its pose at 2.44 s, and the failure names 7.44 s: ${failures.join(' | ')}`).toBe(true);
    expect(shownFailures(p.frames, p.baked, replaysOf(p.baked.hits, [PRESS])).length, `under ${PLANTED[7]} the frames inside the replay don't show the world's ball at child time`).toBeGreaterThan(0);
  }, TIMEOUT);
});

describe(`${ID[8]} a replay changes no world step`, () => {
  it(`${ID[8]} a run with replays and the same run without them give the same step count and step hashes`, () => {
    stepJudgesFailTheirPlants();
    const [replayed, plain] = playedWithTwoPresses();
    for (const [play, name] of [[replayed, 'the lab with a replay'], [plain, 'the same lab without one']] as const) {
      none(presentedFailures(play.shown), `${name} is presented`);
      expect(play.presses, `${name}: each press is one entry of fire on the session's input track`).toEqual(PRESSES);
      none(landingFailures(play.baked, PRESSES), `${name}: each press launches the ball, and each launch lands 1.44 s later`);
    }
    const replays = replaysOf(replayed.baked.hits, PRESSES);
    expect(replays.length, 'the play with replays holds two: the first landing\'s, which the press at 6.00 s ends, and the second landing\'s').toBe(2);
    none(shownFailures(replayed.frames, replayed.baked, replays), 'the play with replays shows its replay');
    none(shownFailures(plain.frames, plain.baked, []), 'the same play without them shows parent time throughout');
    expect(replayed.baked.hashes.length - 1, `the world steps to parent time through the lab's ${SPAN_SECONDS} s`).toBe(STEPS);
    expect(new Set(replayed.baked.hashes).size, 'the step hashes change from step to step once the ball is launched').toBeGreaterThan(STEPS / 2);
    none(stepFailures(replayed.baked, plain.baked), 'a play with replays and the same play without them give the same step count and step hashes');
    none(sameFramesFailures(replayed.frames, plain.frames, replays), 'outside a replay both plays show the same world');
  }, TIMEOUT);

  it(`${ID[8]} a planted lab whose press ends a replay and never reaches the world (${PLANTED[8]}) fails, naming the step`, () => {
    stepJudgesFailTheirPlants();
    const [replayed, plain] = playedWithTwoPresses(PLANTED[8]);
    none(presentedFailures(replayed.shown), `under ${PLANTED[8]} the lab with a replay is presented`);
    none(presentedFailures(plain.shown), `under ${PLANTED[8]} the same lab without one is presented`);
    none(landingFailures(plain.baked, PRESSES), `under ${PLANTED[8]} both presses reach the world of the lab that has no replay`);
    const failures = stepFailures(replayed.baked, plain.baked);
    expect(failures.length, `under ${PLANTED[8]} the play with replays doesn't give the step hashes of the same play without them`).toBe(1);
    expect(failures[0], 'the failure names the step the press at 6.00 s first shows in').toMatch(new RegExp(`^step ${stepAtOrAfter(LATER_PRESS) + 1}: `));
  }, TIMEOUT);
});
