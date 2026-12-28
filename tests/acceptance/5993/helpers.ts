import { expect } from 'vitest';
import {
  TIMEOUT, arr, caught, hashesOf, inconclusive, isObject, none, num, obj, physics, prebuild, rotate, show, statesOf, useTemp, vec, type JsonObject, type JsonValue,
  type State, type V3,
} from '../251/helpers.ts';
import { rowsOf, type Row } from '../523/helpers.ts';
import {
  BONNET, CAR, HINGE, LAB, RATE, RULE, WALL, carToPanel, crashScene, crashWorld, inCar, verticesInCar, type CarRun, type Plant, type Seat, seatedOn,
} from './fixtures.ts';

export { TIMEOUT, arr, caught, hashesOf, inconclusive, isObject, none, num, obj, prebuild, rotate, rowsOf, show, statesOf, useTemp, type JsonObject, type JsonValue, type Row, type State, type V3 };

export const ask = (calls: JsonObject[], plant?: Plant): JsonObject[] => physics(calls, plant ? { planted: plant as never, where: plant } : {});

export interface Run { scene: JsonObject; steps: number; track: JsonObject[] }
const common = (r: Run): JsonObject => ({ scene: r.scene, world: LAB, steps: r.steps, track: r.track, frame_rate: `${RATE}/1` });
export const bakeCall = (r: Run, dents: number[], extra: JsonObject = {}): JsonObject => ({ call: 'bake', ...common(r), read: [CAR], dents, ...extra });
export const seekCall = (r: Run, store: string, to: number): JsonObject => ({ call: 'seek', ...common(r), store, to, play: 0, dents: [to] });
export const goldenCall = (r: Run, store: string, verifyOn: string): JsonObject => ({ call: 'golden', ...common(r), store, verify_on: [verifyOn] });
export const verifyCall = (r: Run, golden: JsonObject): JsonObject => ({ call: 'golden_verify', golden, ...common(r) });

export const every = (from: number, to: number, by = 1): number[] => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, k) => from + k * by);
export const seconds = (step: number): string => `${(step / RATE).toFixed(3)} s (step ${step})`;
const metres = (x: number): string => `${x.toFixed(4)} m`;
const place = (v: readonly number[]): string => `[${v.map((x) => x.toFixed(4)).join(', ')}]`;
const lengthOf = (v: readonly number[]): number => Math.hypot(v[0]!, v[1]!, v[2]!);

export type Offsets = Map<number, V3[]>;
export function offsetsOf(reply: JsonObject | undefined, steps: readonly number[], count: number, what: string): Offsets {
  expect(reply?.['ok'], `${what} answers: ${show(reply)}`).toBe(true);
  const at = `${what}: dents.${CAR}.${BONNET}`;
  const entries = arr(obj(obj(reply!['dents'], `${what}: dents`)[CAR], `${what}: dents.${CAR}`)[BONNET], at).map((e, k) => obj(e, `${at}[${k}]`));
  expect(entries.map((e) => e['step']), `${at} holds the steps asked for, in the call's order`).toEqual([...steps]);
  return new Map(entries.map((e, k) => {
    const offsets = arr(e['offsets'], `${at}[${k}].offsets`);
    expect(offsets.length, `${at}[${k}].offsets holds one offset a vertex`).toBe(count);
    return [steps[k]!, offsets.map((o, v) => vec(o, 3, `${at}[${k}].offsets[${v}]`) as V3)];
  }));
}

export interface Blow { step: number; speed: number; point: V3; inward: V3 }
export function blowsOf(reply: JsonObject, states: readonly State[], what: string): Blow[] {
  return rowsOf(reply, what).filter((r) => r.kind === 'hit' && [r.a, r.raw['b']].includes(CAR) && [r.a, r.raw['b']].includes(WALL)).map((r) => {
    const pose = states[r.step]!;
    const point = vec(r.raw['point'], 3, `${what}: the hit's point`);
    const away = inCar(pose, vec(r.raw['normal'], 3, `${what}: the hit's normal`));
    const into = r.a === CAR ? -1 : 1;
    return {
      step: r.step, speed: num(r.raw['speed'], `${what}: the hit's speed`), point: inCar(pose, point.map((x, k) => x - pose.pos[k]!)),
      inward: [into * away[0], into * away[1], into * away[2]],
    };
  });
}

const capped = (v: V3): V3 => {
  const deep = lengthOf(v);
  return deep <= RULE.cap ? v : [(v[0] * RULE.cap) / deep, (v[1] * RULE.cap) / deep, (v[2] * RULE.cap) / deep];
};
export function dentsByTheRule(seat: Seat, blows: readonly Blow[], step: number, repairs: readonly number[] = []): V3[] {
  const repaired = Math.max(-1, ...repairs.filter((r) => r <= step));
  const read = blows.filter((b) => b.step > repaired && b.step <= step);
  return verticesInCar(seat).map((v) => {
    const sum: V3 = [0, 0, 0];
    for (const b of read) {
      const d = lengthOf([v[0] - b.point[0], v[1] - b.point[1], v[2] - b.point[2]]);
      const depth = d < RULE.radius ? RULE.per * Math.max(0, b.speed - RULE.from) * (1 - d / RULE.radius) ** 2 : 0;
      for (const k of [0, 1, 2] as const) sum[k] += depth * b.inward[k];
    }
    return carToPanel(capped(sum));
  });
}

export const TOLERANCE = 0.001;
export const vertexName = (vertex: number): string => `vertex ${vertex} of ${BONNET}`;
export const inwardDepth = (offset: V3): number => -offset[1];
export const deepest = (offsets: readonly V3[]): number => Math.max(...offsets.map(lengthOf));
export function moved(offsets: readonly V3[], vertex: number, want: number, step: number, tolerance = TOLERANCE): string[] {
  const got = offsets[vertex]!;
  const aside = Math.hypot(got[0], got[2]);
  return Math.abs(inwardDepth(got) - want) <= tolerance && aside <= tolerance ? []
    : [`${vertexName(vertex)} moves ${metres(inwardDepth(got))} inward and ${metres(aside)} aside at step ${step}, not ${metres(want)} inward: its offset is ${place(got)}`];
}
export const offTheRule = (offsets: readonly V3[], want: readonly V3[], step: number): string[] => offsets.flatMap((got, v) => {
  const w = want[v]!;
  return lengthOf([got[0] - w[0], got[1] - w[1], got[2] - w[2]]) <= TOLERANCE ? []
    : [`${vertexName(v)} is offset by ${place(got)} at step ${step}, where the rule gives ${place(w)}`];
});
export const pastTheCap = (offsets: readonly V3[], step: number): string[] => offsets.flatMap((o, v) =>
  (lengthOf(o) <= RULE.cap + 1e-6 ? [] : [`${vertexName(v)} is ${metres(lengthOf(o))} deep at step ${step}, past the ${metres(RULE.cap)} cap`]));

export function numbersOf(reply: JsonObject, output: string, count: number, what: string): number[] {
  const series = arr(obj(obj(reply['outputs'], `${what}: outputs`)['series'], `${what}: outputs.series`)[output], `${what}: outputs.series.${output}`);
  expect(series.length, `${what}: outputs.series.${output} holds one sample a state`).toBe(count);
  return series.map((v, k) => num(Array.isArray(v) ? v[0] : v, `${what}: outputs.series.${output}[${k}]`));
}
export function givenOf(reply: JsonObject | undefined, count: number, what: string): boolean[] {
  const series = arr(obj(reply?.['latches'], `${what}: latches`)[HINGE], `${what}: latches.${HINGE}`);
  expect(series.length, `${what}: latches.${HINGE} holds one entry a state`).toBe(count);
  return series.map((v, k) => {
    expect(typeof v, `${what}: latches.${HINGE}[${k}] says whether the latch has given`).toBe('boolean');
    return v as boolean;
  });
}
export const givesOf = (reply: JsonObject, what: string): Row[] => rowsOf(reply, what).filter((r) => r.kind === 'give');

const measured = new Map<string, { seat: Seat; reply: JsonObject }>();
export function undented(o: Omit<CarRun, 'dents'>, steps: number, track: JsonObject[]): { seat: Seat; reply: JsonObject } {
  const key = JSON.stringify([o, steps, track]);
  const known = measured.get(key);
  if (known) return known;
  const what = `the car at ${o.speed} m/s with no dents field`;
  const [reply] = ask([{ call: 'bake', world: crashWorld({ ...o, dents: false }), steps, track, frame_rate: `${RATE}/1`, read: [CAR] }]);
  const [first] = blowsOf(reply!, statesOf(reply!, CAR, steps + 1, what), what);
  expect(first, `${what} hits the wall`).toBeDefined();
  const out = { seat: seatedOn(first!.point), reply: reply! };
  measured.set(key, out);
  return out;
}
export const dentedRun = (o: Omit<CarRun, 'dents'>, seat: Seat, steps: number, track: JsonObject[]): Run => ({ scene: crashScene({ ...o, dents: true, seat }), steps, track });

export interface Played { hashes: string[]; offsets: Offsets; given: boolean[] | null }
export function seekDiffers(played: Played, reply: JsonObject | undefined, to: number, count: number): string[] {
  const what = `the seek to ${seconds(to)}`;
  const offsets = offsetsOf(reply, [to], count, what).get(to)!;
  const want = played.offsets.get(to)!;
  const wrong = offsets.findIndex((o, v) => o.some((x, k) => x !== want[v]![k]));
  const hashes = hashesOf(reply, what);
  return [
    ...(wrong < 0 ? [] : [`at ${seconds(to)} a seek offsets ${vertexName(wrong)} by ${place(offsets[wrong]!)} where playing offsets it by ${place(want[wrong]!)}`]),
    ...(hashes.at(-1) === played.hashes[to] ? [] : [`at ${seconds(to)} a seek's full-state hash is ${String(hashes.at(-1))}, playing's ${played.hashes[to]}`]),
    ...(played.given === null || givenOf(reply, hashes.length, what).at(-1) === played.given[to] ? [] : [`at ${seconds(to)} a seek reads the latch as ${played.given[to] ? 'shut' : 'given'}, playing the other`]),
  ];
}
export function firstNames(failures: readonly string[], name: RegExp, what: string): void {
  caught(failures, what);
  expect(failures[0], `${what}: its first failure names ${String(name)}`).toMatch(name);
}
