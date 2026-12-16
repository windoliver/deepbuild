import { describe, expect, it } from 'vitest';
import {
  CHOICE, DOC, FLICKS, POINT, Script, TIMEOUT, bearingAt, installed, isObject, none, packOnDisk, panelOf, phasesOf, playedOf, prebuild,
  presented, runShow, scenario, seconds, show, showBin, str, useTemp, wheelDoc, type JsonObject, type JsonValue,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const RATES = [30, 60, 120] as const;
const STEPS = 150;
const D = DOC(50);
const FLICK_FROM = 0.5;
const FLICK_FOR = 0.4;
const SWEEP = 510;
const START = 250;

const along = (u: number): [number, number] => bearingAt(START + SWEEP * u, 40 + 40 * u);

interface Session { fps: number; hash: string; track: JsonObject[]; picked: JsonValue }
function session(fps: number): Session {
  const s = new Script();
  const packs = s.packs();
  const shown = s.present(D, wheelDoc(50, 8));
  const p = panelOf(0);
  const t0 = seconds(FLICK_FROM);
  const frames = Math.round(FLICK_FOR * fps);
  s.pointer(p, 'down', along(0), t0);
  for (let j = 1; j < frames; j++) s.pointer(p, 'move', along(j / frames), t0 + (j * FLICKS) / fps);
  s.pointer(p, 'up', along(1), seconds(FLICK_FROM + FLICK_FOR));
  s.digit(p, 3, seconds(1.2));
  s.click(p, bearingAt(180, 80), seconds(1.5));
  const tracked = s.track(D);
  const ran = s.logic(D, STEPS);
  const what = `the session at ${fps} frames a second`;
  const r = runShow(showBin(), scenario(temp(), [D], s.calls, { fps }), what);
  installed(r[packs]!, what);
  presented(r[shown]!, `${what}: the 8-option wheel`);
  const t = r[tracked]!;
  expect(t['code'], `${what}: the track call answers: ${show(t, 800)}`).toBeUndefined();
  const track = Array.isArray(t['track']) ? t['track'].filter(isObject) : [];
  return { fps, hash: str(t['hash'], `${what}: the track's hash`), track, picked: playedOf(r[ran]!, what).picked };
}

describe('#1471.69c289bd the input track at 30, 60 and 120 frames a second', () => {
  it('#1471.69c289bd one session on an 8-option wheel, a flick along a curve sampled at each display\'s frames, a digit key and a click, recorded at 30, 60 and 120 fps gives one input-track hash', () => {
    packOnDisk();
    const runs = RATES.map((fps) => session(fps));
    const failures: string[] = [];
    for (const run of runs) {
      const what = `at ${run.fps} fps`;
      const phases = phasesOf(run.track, POINT);
      if (phases.filter((x) => x === 'press').length !== 2 || phases.filter((x) => x === 'release').length !== 2) failures.push(`${what}: the track holds ${show(phases)} of ${POINT}, not the flick's and the click's press and release`);
      if (!run.track.some((e) => e['control'] === CHOICE)) failures.push(`${what}: the track holds no entry of ${CHOICE} for the key 3`);
      if (typeof run.picked !== 'number' || run.picked < 0) failures.push(`${what}: the session picked nothing: wheel.brain.picked reads ${show(run.picked)}`);
    }
    const picks = runs.map((r) => `${r.fps} fps: ${show(r.picked)}`);
    if (new Set(runs.map((r) => show(r.picked))).size !== 1) failures.push(`the picks differ across the rates: ${picks.join('; ')}`);
    const hashes = runs.map((r) => `${r.fps} fps: ${r.hash}`);
    if (new Set(runs.map((r) => r.hash)).size !== 1) failures.push(`the input-track hashes differ: ${hashes.join('; ')}; tracks ${runs.map((r) => `${r.fps} fps ${r.track.length} entries ${show(r.track, 1200)}`).join(' | ')}`);
    none(failures, 'one session replayed at 30, 60 and 120 fps gives one input-track hash');
  }, TIMEOUT);
});
