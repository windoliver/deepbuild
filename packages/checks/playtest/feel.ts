import type { CheckResult, Failure } from '@deepbuild/conformance';
import { lockRefusal, lockedSide, partyOf, pathOf, rowAt, rowReads, selfRow } from './iface.ts';
import { lostSelf, noUnit } from './judge.ts';
import { ended, failure, said } from './run.ts';
import type { Play, PlayAnswer, PlaytestInput, Stick } from './types.ts';

export interface FeelInput { playtest: string }
export interface Measure { steps: number; want: number }
export type MeasureName = 'to_run' | 'to_stop' | 'coyote' | 'buffer';
export interface FeelFound { rate: number; measures: Record<MeasureName, Measure> }
type Put = { step: number; stick?: [number, number]; jump?: true };
interface Probed { track: string; x: number[]; y: number[] }

const FLICKS = 705_600_000;
const FULL_TILT = 64;
const NEAR = 1e-6;
const AT_ONCE = 2;

const rise = (y: number[], k: number): number => y[k]! - y[k - 1]!;
const count = (n: number): string => `${n} step${n === 1 ? '' : 's'}`;
const jumpedAt = (y: number[], k: number): boolean => k > 0 && k < y.length && rise(y, k) > 0;
function secondJump(y: number[], first: number): number | undefined {
  for (let k = first + 1; k < y.length; k++) if (rise(y, k) > 0 && rise(y, k) >= rise(y, k - 1)) return k;
  return undefined;
}

export async function runFeel(input: PlaytestInput, play: Play): Promise<CheckResult & { feel?: FeelFound }> {
  const stop = (test: string, why: string): CheckResult => ended([failure(test, why, false)]);
  const iface = input.play;
  if (!iface?.side) return stop('side.feel', 'refused before any run: side.feel reads the side form of the playtest it names, and its input declares none');
  const locked = lockRefusal(iface);
  if (locked) return stop('play', `refused before any run: ${locked}`);
  const { move, jump } = iface.actions ?? {};
  if (!move || !jump) return stop('play', `refused before any run: the side form finds its move and jump actions in the interface's actions, and it declares no ${move ? 'jump' : 'move'}`);
  try {
    await play(input.piece, { seed: input.seed, span: { steps: 0 }, play: iface, values: [], frames: [] });
  } catch (e) {
    const why = said(e);
    return stop('play', why.startsWith('play.missing') ? why : `refused before any run: ${why}`);
  }
  const side = lockedSide(iface.side);
  const pos = pathOf(side.units.pos);
  const self = selfRow(side.units);
  const party = partyOf(iface);
  const common = { seed: input.seed, span: input.span ?? 120, play: iface, values: [pos, ...rowReads(self), ...(party?.alive ? [party.alive] : [])], frames: [], ...(input.piece_seed ? { piece_seed: input.piece_seed } : {}), ...(input.clock ? { clock: input.clock } : {}) };
  const stick = (move.action === 'right' ? 'right' : 'left') as Stick['stick'];
  let rate = 0;
  const tracks: string[] = [];
  const probe = async (puts: Put[]): Promise<Probed> => {
    const keys: Record<string, [number, string | Stick][]> = {};
    const key = (control: string, step: number, value: string | Stick): void => { (keys[control] ??= []).push([rate ? step / rate : 0, value]); };
    for (const p of puts) {
      if (p.stick) key(move.control, p.step, { stick, x: p.stick[0], y: p.stick[1] });
      if (p.jump) key(jump.control, p.step, 'jump');
    }
    const answer: PlayAnswer = await play(input.piece, { ...common, bot: { policy: { keys } } });
    tracks.push(answer.track);
    const lost = lostSelf(answer, party);
    if (lost) throw Error(noUnit('its play', party!, lost));
    const rows = (answer.values[pos] ?? []).map((v, k) => ((v as unknown[])[rowAt(self, answer.values, k)] ?? [NaN, NaN]) as [number, number]);
    return { track: answer.track, x: rows.map((r) => Number(r[0])), y: rows.map((r) => Number(r[1])) };
  };
  const RUN: Put = { step: 1, stick: [FULL_TILT, 0] };
  let run: Probed;
  try {
    rate = FLICKS / (await play(input.piece, { ...common, values: [], span: { steps: 1 } })).step;
    run = await probe([RUN]);
  } catch (e) {
    return stop('side.feel', `refused: ${said(e)}`);
  }
  const feel = side.feel;
  const want = (seconds: number): number => Math.round(seconds * rate);
  const speed = (p: Probed, k: number): number => (k > 0 ? (p.x[k]! - p.x[k - 1]!) * rate : 0);
  const n = run.x.length;
  const firstStep = (from: number, test: (k: number) => boolean): number => { for (let k = Math.max(from, 1); k < n; k++) if (test(k)) return k; return -1; };
  const at = `at ${rate} Hz`;
  const failures: Failure[] = [];
  const fail = (measure: MeasureName, what: string): void => { failures.push(failure(measure, `side.feel: ${measure}: ${at} ${what}`)); };
  const measures: Record<MeasureName, Measure> = {
    to_run: { steps: 0, want: feel.to_run * rate }, to_stop: { steps: 0, want: feel.to_stop * rate },
    coyote: { steps: 0, want: want(feel.coyote) }, buffer: { steps: 0, want: want(feel.buffer) },
  };
  const within = (m: Measure): boolean => Math.abs(m.steps - m.want) <= 1;
  const reached = firstStep(1, (k) => speed(run, k) >= side.run - NEAR);
  const fell = firstStep(1, (k) => rise(run.y, k) < 0);
  const grounded = fell - 1;
  const landing = fell < 0 ? -1 : firstStep(fell + 1, (k) => rise(run.y, k) >= 0);
  try {
    if (reached < 0) fail('to_run', `the unit never reaches its run speed of ${side.run} m/s with the stick held from step 1 through step ${n - 1}, where the locked feel's ${feel.to_run} s is ${count(measures.to_run.want)}`);
    else {
      measures.to_run.steps = reached;
      if (!within(measures.to_run)) fail('to_run', `the unit reads its run speed of ${side.run} m/s at step ${reached}, after ${count(reached)} with the stick held, where the locked feel's ${feel.to_run} s is ${count(measures.to_run.want)}`);
      const stop_ = await probe([RUN, { step: reached + 1, stick: [0, 0] }]);
      const rested = firstStep(reached + 1, (k) => Math.abs(speed(stop_, k)) <= NEAR);
      if (rested < 0) fail('to_stop', `the unit, let go at step ${reached + 1}, never reads 0 m/s through step ${n - 1}, where the locked feel's ${feel.to_stop} s is ${count(measures.to_stop.want)}`);
      else {
        measures.to_stop.steps = rested - reached;
        if (!within(measures.to_stop)) fail('to_stop', `the unit, let go at step ${reached + 1}, first reads 0 m/s at step ${rested}, after ${count(rested - reached)}, where the locked feel's ${feel.to_stop} s is ${count(measures.to_stop.want)}`);
      }
    }
    if (fell < 0 || landing < 0) {
      const why = `the unit ${fell < 0 ? 'never walks off what it stands on' : `walks off at step ${fell} and never lands`} through step ${n - 1} with the stick held, so no jump press can be timed against`;
      fail('coyote', `${why} its last grounded step`);
      fail('buffer', `${why} its landing step`);
    } else {
      const windows = [
        { name: 'coyote' as const, count: measures.coyote.want + 2, press: (c: number) => grounded + c, jumps: (c: number) => grounded + c },
        { name: 'buffer' as const, count: measures.buffer.want + 2, press: (b: number) => landing - b, jumps: () => landing },
      ];
      const jobs = windows.flatMap((w) => Array.from({ length: w.count }, (_, i) => ({ w, i: i + 1 }))).filter((j) => j.w.press(j.i) >= 2);
      const took = new Map<string, { i: number; press: number; second: number | undefined }[]>();
      const next = async (): Promise<void> => {
        for (let job = jobs.shift(); job; job = jobs.shift()) {
          const { w, i } = job;
          const p = await probe([RUN, { step: w.press(i), jump: true }]);
          if (jumpedAt(p.y, w.jumps(i))) took.set(w.name, [...(took.get(w.name) ?? []), { i, press: w.press(i), second: secondJump(p.y, w.jumps(i)) }]);
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE }, next));
      for (const w of windows) {
        const jumped = (took.get(w.name) ?? []).sort((a, b) => a.i - b.i);
        const last = jumped.at(-1);
        const m = measures[w.name];
        m.steps = last?.i ?? 0;
        const seconds = w.name === 'coyote' ? feel.coyote : feel.buffer;
        const twice = jumped.find((j) => j.second !== undefined);
        if (!within(m) && w.name === 'coyote') fail('coyote', `the latest jump press the coyote window takes is the one stamped at step ${last?.press ?? grounded + 1}, ${count(m.steps)} after the last grounded step ${grounded}, where the locked feel's ${seconds} s is ${count(m.want)}`);
        else if (!within(m)) fail('buffer', `the earliest jump press the buffer keeps is the one stamped at step ${last?.press ?? landing - 1}, ${count(m.steps)} before the landing step ${landing}, where the locked feel's ${seconds} s is ${count(m.want)}`);
        else if (twice) fail(w.name, `one press gives two jumps: the press stamped at step ${twice.press} jumps at step ${w.jumps(twice.i)} and again at step ${twice.second}`);
      }
    }
  } catch (e) {
    return { ...ended([failure('side.feel', `refused: ${said(e)}`, false), ...failures], tracks, tracks.length), feel: { rate, measures } };
  }
  return { outcome: failures.length ? 'failed' : 'passed', testsRun: tracks.length, failures, evidence: tracks, read: [], mask: null, feel: { rate, measures } };
}
