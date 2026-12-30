import { createHash } from 'node:crypto';
import type { CheckResult, Failure } from '@deepbuild/conformance';
import { lockRefusal, partyOf, pathOf, rowAt, rowReads, selfRow, type PlayIface } from './iface.ts';
import { firstDiffering, lostSelf, noUnit } from './judge.ts';
import { ended, failure, said } from './run.ts';
import type { Play, PlayAnswer, PlaytestInput, Stick } from './types.ts';

export type Expectation =
  | { speed: number; tol?: number; cone?: number }
  | { rate: number; tol?: number }
  | { height: number; min?: number }
  | { climb: number; tol?: number };
export interface AgreeInput { playtest: string; hold?: number; expect: Record<string, Expectation> }
export interface Measuring { baseline: boolean; frame: 'unit' | 'world'; unexpected: 'blocked' | 'passed' }
export const MEASURING: Measuring = { baseline: true, frame: 'unit', unexpected: 'blocked' };

const HOLD = 60;
const INERT = 0.1;
const TOL = { speed: 0.1, rate: 0.05, climb: 0.1 };
const CONE = 20;
const MIN_HEIGHT = 0.8;
const AT_ONCE = 2;
const FLICKS = 705_600_000;

type Form = 'space' | 'side';
type Vec = [number, number, number];
type Held = string | { stick: Stick['stick']; full: [number, number] };
interface Probe { action: string; direction: string; expectation: Expectation; control: string; value: Held; along: [number, number]; stick?: Stick['stick'] }

const fixed = (v: number, places: number): string => (Math.abs(v) < 0.5 * 10 ** -places ? 0 : v).toFixed(places);
const signed = (v: number): string => `${v >= 0 ? '+' : '−'}${fixed(Math.abs(v), 0)}`;
const kindOf = (e: Expectation): 'speed' | 'rate' | 'height' | 'climb' => ('speed' in e ? 'speed' : 'rate' in e ? 'rate' : 'height' in e ? 'height' : 'climb');
const wrap = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;
const hashOf = (v: unknown): string => createHash('sha256').update(JSON.stringify(v ?? null)).digest('hex');
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const pick = (v: unknown, path: string): unknown => path.split('.').reduce<unknown>((at, k) => (isObj(at) ? at[k] : undefined), v);

function formOf(iface: PlayIface | undefined): string {
  if (iface?.space && iface.side) return 'space and side';
  if (iface?.space) return 'space';
  if (iface?.side) return 'side';
  if (iface?.grid) return 'grid';
  return iface?.['command'] !== undefined ? 'command' : 'none';
}

export function unlike(definition: unknown, brief: unknown, at = ''): string[] {
  if (hashOf(definition) === hashOf(brief)) return [];
  if (!isObj(definition) || !isObj(brief)) return [at || 'controls.agree'];
  const keys = [...new Set([...Object.keys(definition), ...Object.keys(brief)])].sort();
  return keys.flatMap((k) => unlike(definition[k], brief[k], at ? `${at}.${k}` : k));
}

export function unlockedPlay(play: PlaytestInput, brief: PlaytestInput | undefined): string | undefined {
  const { held_out: heldOut = 20 } = play;
  if (!Number.isInteger(heldOut) || heldOut < 0 || heldOut > 65_535) return `INVALID: held_out reads ${JSON.stringify(heldOut)}, which is no count of runs a bot`;
  if (!brief) return heldOut === 0 ? 'INVALID: held_out reads 0, which only the locked brief may set' : undefined;
  const each = unlike(play, brief).map((f) => `${f} reads ${JSON.stringify(pick(play, f))} where the brief says ${JSON.stringify(pick(brief, f))}`);
  return each.length ? `INVALID: the definition's playtest differs from the locked brief's by hash: ${each.join('; ')}` : undefined;
}

function probesOf(iface: PlayIface, form: Form, expect: Record<string, Expectation>): { probes: Probe[]; unexpected: string[] } {
  const probes: Probe[] = [];
  const unexpected: string[] = [];
  for (const [name, action] of Object.entries(iface.actions ?? {})) {
    if (action.args === 'option' || action.args === 'cell' || action.args === 'row' || action.args === 'point') continue;
    const e = expect[name];
    if (!e) { unexpected.push(name); continue; }
    const kind = kindOf(e);
    const stick = (action.action === 'right' ? 'right' : 'left') as Stick['stick'];
    const put = (direction: string, along: [number, number], value: Held): void => {
      probes.push({ action: name, direction, expectation: e, control: action.control, value, along, ...(typeof value === 'string' ? {} : { stick }) });
    };
    const tilt = (x: number, y: number): Held => ({ stick, full: [x, y] });
    if (kind === 'height') put('press', [0, 1], action.action ?? name);
    else if (kind === 'rate') { put('+1', [1, 0], tilt(1, 0)); put('−1', [-1, 0], tilt(-1, 0)); }
    else if (kind === 'climb') put('+y', [0, 1], tilt(0, 1));
    else {
      put('+x', [1, 0], tilt(1, 0));
      put('−x', [-1, 0], tilt(-1, 0));
      if (form === 'space') { put('+y', [0, 1], tilt(0, 1)); put('−y', [0, -1], tilt(0, -1)); }
    }
  }
  return { probes, unexpected };
}

export async function runAgree(agree: AgreeInput, brief: AgreeInput | undefined, input: PlaytestInput, play: Play, measuring: Measuring = MEASURING): Promise<CheckResult> {
  const stop = (test: string, why: string): CheckResult => ended([failure(test, why, false)]);
  const differ = unlike(agree, brief);
  if (differ.length) {
    const each = differ.map((f) => `${f} reads ${JSON.stringify(pick(agree, f))} where the brief says ${JSON.stringify(pick(brief, f))}`);
    return stop('controls.agree', `INVALID: the definition's controls.agree differs from the locked brief's by hash: ${each.join('; ')}`);
  }
  const iface = input.play;
  const form = formOf(iface);
  if (form !== 'space' && form !== 'side') return stop('controls.agree', `refused at check: controls.agree reads the space or side form of the play interface, and this one declares the ${form} form`);
  const locked = lockRefusal(iface!);
  if (locked) return stop('play', `refused before any run: ${locked}`);
  const hold = agree.hold ?? HOLD;
  const { probes, unexpected } = probesOf(iface!, form, agree.expect);
  if (unexpected.length && measuring.unexpected === 'blocked') {
    return { outcome: 'missing', testsRun: 0, failures: unexpected.map((a) => failure(a, `BLOCKED: the action ${a} is declared, and the locked brief gives it no expectation`, false)), evidence: [], read: [], mask: null };
  }
  const units = form === 'space' ? iface!.space!.units : iface!.side!.units;
  const pos = pathOf(units.pos);
  const yaw = form === 'space' && iface!.space!.units.yaw !== undefined ? pathOf(iface!.space!.units.yaw) : undefined;
  const self = selfRow(units);
  const party = partyOf(iface);
  const common = { seed: input.seed, play: iface!, frames: [], span: { steps: hold }, values: [pos, ...(yaw ? [yaw] : []), ...rowReads(self), ...(party?.alive ? [party.alive] : [])], ...(input.piece_seed ? { piece_seed: input.piece_seed } : {}), ...(input.clock ? { clock: input.clock } : {}), ...(input.from ? { from: input.from } : {}) };
  const rowOf = (v: unknown, answer: PlayAnswer, k: number): unknown => (Array.isArray(v) && (Array.isArray(v[0]) || (v.length > 0 && typeof v[0] !== 'number')) ? v[rowAt(self, answer.values, k)] : v);
  const vec = (answer: PlayAnswer): Vec[] => (answer.values[pos] ?? []).map((v, k) => { const p = rowOf(v, answer, k) as number[]; return [Number(p[0]), Number(p[1]), Number(p[2] ?? 0)]; });
  const heading = (answer: PlayAnswer): number[] => (yaw ? (answer.values[yaw] ?? []).map((v, k) => Number(rowOf(v, answer, k))) : []);
  const failures: Failure[] = [];
  const tracks: string[] = [];
  const ran = async (test: string, keys: Record<string, [number, Held][]>): Promise<PlayAnswer> => {
    const answer = await play(input.piece, { ...common, bot: { policy: { keys } } as never });
    const replay = await play(input.piece, { ...common, values: [], track: answer.entries });
    tracks.push(answer.track);
    const lost = lostSelf(answer, party);
    if (lost) throw Error(noUnit(test, party!, lost));
    const differs = firstDiffering(answer, replay);
    if (differs !== undefined) failures.push(failure(test, `playtest.replay: ${test}: its track played again without its bot first differs in the full-state hash at step ${differs}`));
    return answer;
  };
  let base: PlayAnswer;
  try {
    base = await ran('baseline', {});
  } catch (e) {
    const why = said(e);
    return stop('play', /^play\.(missing|self)/.test(why) ? why : `refused before any run: ${why}`);
  }
  const seconds = hold / (FLICKS / base.step);
  const bp = vec(base);
  const bh = heading(base);
  const start = bh[0] ?? 0;
  const last = <T>(xs: T[]): T => xs[xs.length - 1]!;
  const net = (on: number): number => (measuring.baseline ? on : 0);
  const framed = (d: Vec): [number, number] => {
    if (form === 'side') return [d[0], d[1]];
    if (measuring.frame === 'world') return [d[0], d[2]];
    const r = (start * Math.PI) / 180;
    return [-d[0] * Math.cos(r) + d[2] * Math.sin(r), d[0] * Math.sin(r) + d[2] * Math.cos(r)];
  };
  const judge = async (probe: Probe): Promise<void> => {
    const named = `${probe.action} ${probe.direction}`;
    const answer = await ran(named, { [probe.control]: [[0, probe.value]] });
    const p = vec(answer);
    const e = probe.expectation;
    const kind = kindOf(e);
    const by = probe.stick ? ` (the ${probe.stick} stick held at full tilt)` : '';
    const fail = (code: string, what: string): void => { failures.push(failure(named, `controls.${code}: ${named}${by}: ${what}`)); };
    if (kind === 'height') {
      const want = (e as { height: number }).height;
      const min = (e as { min?: number }).min ?? MIN_HEIGHT;
      const value = Math.max(...p.map((q, k) => q[1] - (measuring.baseline ? (bp[k] ?? last(bp))[1] : bp[0]![1])));
      if (value < INERT * want) fail('inert', `its lowest point rises ${fixed(value, 3)} m, where the brief says ${fixed(want, 1)} m`);
      else if (value < min) fail('rate', `its lowest point rises ${fixed(value, 3)} m, under the brief's least ${fixed(min, 1)} m of its ${fixed(want, 1)} m`);
      return;
    }
    if (kind === 'rate') {
      const want = probe.along[0] * (e as { rate: number }).rate * seconds;
      const h = heading(answer);
      const turned = (xs: number[]): number => xs.slice(1).reduce((sum, v, k) => sum + wrap(v - xs[k]!), 0);
      const value = wrap((h[0] ?? start) - start) + turned(h) - net(turned(bh));
      const tol = (e as { tol?: number }).tol ?? TOL.rate;
      if (Math.abs(value) < INERT * Math.abs(want)) fail('inert', `it turns ${signed(value)}° in ${fixed(seconds, 2)} s, where the brief says ${signed(want)}°`);
      else if (Math.sign(value) !== Math.sign(want)) fail('sign', `it turns ${signed(value)}° in ${fixed(seconds, 2)} s, where the brief says ${signed(want)}°`);
      else if (Math.abs(value - want) > tol * Math.abs(want)) fail('rate', `it turns ${signed(value)}° in ${fixed(seconds, 2)} s, outside ${fixed(tol * 100, 0)}% of the brief's ${signed(want)}°`);
      return;
    }
    const d = last(p);
    const b: Vec = measuring.baseline ? last(bp) : [0, 1, 2].map((k) => 2 * p[0]![k]! - (p[1] ?? p[0]!)[k]!) as Vec;
    const [x, y] = framed([d[0] - b[0], d[1] - b[1], d[2] - b[2]]);
    if (kind === 'climb') {
      const want = (e as { climb: number }).climb;
      const value = y / seconds;
      const tol = (e as { tol?: number }).tol ?? TOL.climb;
      if (Math.abs(value) < INERT * want) fail('inert', `it climbs at ${fixed(value, 2)} m/s, where the brief says ${fixed(want, 2)} m/s`);
      else if (value < 0) fail('sign', `it climbs at ${fixed(value, 2)} m/s, where the brief says +${fixed(want, 2)} m/s`);
      else if (Math.abs(value - want) > tol * want) fail('rate', `it climbs at ${fixed(value, 2)} m/s, outside ${fixed(tol * 100, 0)}% of the brief's ${fixed(want, 2)} m/s`);
      return;
    }
    const speed = (e as { speed: number }).speed;
    const want = speed * seconds;
    const [ax, ay] = probe.along;
    const size = form === 'side' ? Math.abs(x) : Math.hypot(x, y);
    const along = form === 'side' ? x * ax : x * ax + y * ay;
    const angle = size > 0 ? (Math.acos(Math.max(-1, Math.min(1, along / size))) * 180) / Math.PI : 0;
    const cone = (e as { cone?: number }).cone ?? CONE;
    const tol = (e as { tol?: number }).tol ?? TOL.speed;
    const frame = form === 'space' ? `, in the unit's frame at its heading of ${fixed(start, 0)}° at the run's start` : '';
    if (size < INERT * want) fail('inert', `it moves ${fixed(size, 3)} m in ${fixed(seconds, 2)} s, where the brief's ${fixed(speed, 2)} m/s says ${fixed(want, 2)} m`);
    else if (angle > 180 - cone) fail('sign', `it moves ${fixed(size, 2)} m against ${probe.direction}${frame}, where the brief says ${fixed(want, 2)} m along it`);
    else if (angle > cone) fail('axis', `it moves ${fixed(size, 2)} m at ${fixed(angle, 0)}° off ${probe.direction}${frame}, outside the brief's ${fixed(cone, 0)}° cone, where the brief says ${fixed(want, 2)} m along it`);
    else if (Math.abs(along - want) > tol * want) fail('rate', `it moves ${fixed(along, 2)} m in ${fixed(seconds, 2)} s, outside ${fixed(tol * 100, 0)}% of the brief's ${fixed(speed, 2)} m/s × ${fixed(seconds, 2)} s = ${fixed(want, 2)} m`);
  };
  const queue = [...probes];
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let p = queue.shift(); p; p = queue.shift()) await judge(p); }));
  } catch (e) {
    return ended([failure('controls.agree', `refused: ${said(e)}`, false), ...failures], tracks, tracks.length);
  }
  return { outcome: failures.length ? 'failed' : 'passed', testsRun: tracks.length, failures, evidence: tracks, read: [], mask: null };
}
