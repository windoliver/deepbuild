import { describe, expect, it } from 'vitest';
import { channelOf, evalFrames, ms, num, sec, useBinaries, wptCubicBezier as bisectionCubicBezier, type JsonObject } from '../391/helpers.ts';

useBinaries('deep-motion');

interface Handles { x1: number; y1: number; x2: number; y2: number }
interface HandleSet { id: string; why: string; h: Handles; neverFalls: boolean }

const HANDLE_SETS: HandleSet[] = [
  { id: 'mid-handles-high-then-low', why: 'cubic-bezier(0.5, 1, 0.5, 0)', h: { x1: 0.5, y1: 1, x2: 0.5, y2: 0 }, neverFalls: true },
  { id: 'end-handles-above-one', why: 'cubic-bezier(0, 1.5, 1, 1.5): handles at x = 0 and 1, y above 1', h: { x1: 0, y1: 1.5, x2: 1, y2: 1.5 }, neverFalls: false },
  { id: 'end-handles-below-zero', why: 'cubic-bezier(0, -0.5, 1, -0.5): handles at x = 0 and 1, y below 0', h: { x1: 0, y1: -0.5, x2: 1, y2: -0.5 }, neverFalls: false },
  { id: 'end-handles', why: 'handles at x = 0 and x = 1: dx/ds = 0 at both ends', h: { x1: 0, y1: 1, x2: 1, y2: 0 }, neverFalls: true },
  { id: 'linear-pair', why: 'a linear pair: the curve is y = x', h: { x1: 0.25, y1: 0.25, x2: 0.75, y2: 0.75 }, neverFalls: true },
  { id: 'near-vertical', why: 'near-vertical handles at x = 1e-9 and 1 - 1e-9', h: { x1: 1e-9, y1: 0.9, x2: 1 - 1e-9, y2: 0.1 }, neverFalls: true },
];

const PAST_NEIGHBOURS_ID = 'handles-past-neighbour-keys';
const PAST_NEIGHBOURS = { h: { x1: 1, y1: 0, x2: 0, y2: 1 }, values: [0, 0.004713400732725859, 0.022335870191454887, 0.06331237405538559, 0.16721539199352264, 0.8327845335006714, 0.9366875886917114, 0.9776642322540283, 0.9952865839004517, 1] };
const STORED_F32_TOLERANCE = 2e-7;
const REFERENCE_EPSILON = 0.02;

function handleSetsDocument(): JsonObject {
  const items: JsonObject = {};
  const channels: JsonObject = {};
  const add = (id: string, h: Handles, end: string, to: number): void => {
    items[id] = { id, kind: 'rect@1', layer: 'main', name: id, order: 'a0', params: { box: [0, 0, 10, 10], paint: { fill: { role: 'accent' } } } };
    channels[id] = {
      target: `items/${id}/at/pos/0`, type: 'f32',
      keys: { k0: { t: '0s', value: 0, interp: { bezier: { ...h } } }, k1: { t: end, value: to, interp: 'linear' } },
    };
  };
  for (const set of HANDLE_SETS) add(set.id, set.h, '1s', 100);
  add(PAST_NEIGHBOURS_ID, PAST_NEIGHBOURS.h, '9s', 1);
  return {
    format: 1, id: 'bezier-391', profile: 'film', title: 'Bezier timing', description: 'One channel per handle set.', size: [320, 180],
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, items, channels,
  };
}

const EVERY_MS = Array.from({ length: 1001 }, (_, k) => ms(k));
const WHOLE_SECONDS = Array.from({ length: 9 }, (_, k) => sec(k + 1));
const TIMES = [...EVERY_MS, ...WHOLE_SECONDS];
let frames: JsonObject[] | null = null;
const evaluatedFrames = (): JsonObject[] => (frames ??= evalFrames(handleSetsDocument(), TIMES));
const valueAt = (i: number, id: string): number => num(channelOf(evaluatedFrames()[i]!, id)['value'], `channels.${id}.value at t=${TIMES[i]}`);
const solverStepsAt = (i: number, id: string): number => num(channelOf(evaluatedFrames()[i]!, id)['iterations'], `channels.${id}.iterations at t=${TIMES[i]}`);

describe('AC3 Bézier timing with handles at x = 0 and x = 1, a linear pair and near-vertical handles stays finite and monotonic in x with a fixed iteration count in f64', () => {
  it('#391.267b700a AC3 every sample of every handle set is finite, and the segment ends on its keys', () => {
    const notFinite: string[] = [];
    for (const id of [...HANDLE_SETS.map((set) => set.id), PAST_NEIGHBOURS_ID]) {
      TIMES.forEach((t, i) => { const v = valueAt(i, id); if (!Number.isFinite(v)) notFinite.push(`${id} at t=${t}: ${v}`); });
    }
    expect(notFinite, 'non-finite Bézier values').toEqual([]);
    for (const set of HANDLE_SETS) {
      expect(valueAt(0, set.id), `${set.id}: at its first key the value is the key's, 0`).toBe(0);
      expect(valueAt(1000, set.id), `${set.id}: at its last key (1 s) the value is the key's, 100`).toBe(100);
    }
  });

  it('#391.267b700a AC3 every handle set matches a 30-step bisection reference of cubic-bezier timing within 0.02 at ten sample times of a 1000 ms animation', () => {
    const sampleMs = [0, 10, 230, 240, 300, 700, 750, 770, 990, 1000];
    const misses: string[] = [];
    for (const set of HANDLE_SETS) {
      const reference = bisectionCubicBezier(set.h.x1, set.h.y1, set.h.x2, set.h.y2);
      for (const m of sampleMs) {
        const want = reference(m / 1000) * 100;
        const got = valueAt(m, set.id);
        if (!(Math.abs(got - want) <= REFERENCE_EPSILON)) misses.push(`${set.why} at ${m} ms: ${got}, the bisection reference gives ${want}`);
      }
    }
    expect(misses, 'Bézier values more than 0.02 from the bisection reference').toEqual([]);
  });

  it('#391.267b700a AC3 a segment whose handles reach past its neighbouring keys is finite, increasing, and at each frame within 2e-7 of its stored value', () => {
    const got = [valueAt(0, PAST_NEIGHBOURS_ID), ...WHOLE_SECONDS.map((_, k) => valueAt(EVERY_MS.length + k, PAST_NEIGHBOURS_ID))];
    const misses = got.flatMap((v, k) => (Math.abs(v - PAST_NEIGHBOURS.values[k]!) <= STORED_F32_TOLERANCE ? [] : [`frame ${k + 1} (${k} s): ${v}, the stored value is ${PAST_NEIGHBOURS.values[k]}`]));
    expect(misses, 'values off the stored ones for handles past the neighbouring keys').toEqual([]);
    for (let k = 1; k < got.length; k++) expect(got[k]! > got[k - 1]!, `frame ${k + 1} (${got[k]}) is above frame ${k} (${got[k - 1]})`).toBe(true);
  });

  it('#391.267b700a AC3 monotonic in x: for every handle set whose y never falls, no later sample is lower than an earlier one', () => {
    const falls: string[] = [];
    for (const set of HANDLE_SETS.filter((candidate) => candidate.neverFalls)) {
      for (let i = 1; i < EVERY_MS.length; i++) {
        if (valueAt(i, set.id) < valueAt(i - 1, set.id)) falls.push(`${set.why}: ${valueAt(i - 1, set.id)} at ${i - 1} ms, then ${valueAt(i, set.id)} at ${i} ms`);
      }
    }
    for (let i = 1; i < EVERY_MS.length; i++) if (valueAt(i, PAST_NEIGHBOURS_ID) < valueAt(i - 1, PAST_NEIGHBOURS_ID)) falls.push(`${PAST_NEIGHBOURS_ID} at ${i} ms`);
    expect(falls, 'the value fell while x grew').toEqual([]);
  });

  it('#391.267b700a AC3 a fixed iteration count: every sample inside a Bézier segment reports the same positive solver count, near-vertical handles included', () => {
    const firstSeen = new Map<number, string>();
    for (const id of [...HANDLE_SETS.map((set) => set.id), PAST_NEIGHBOURS_ID]) {
      const lastKey = id === PAST_NEIGHBOURS_ID ? sec(9) : sec(1);
      TIMES.forEach((t, i) => {
        if (t <= 0 || t >= lastKey) return;
        const n = solverStepsAt(i, id);
        if (!firstSeen.has(n)) firstSeen.set(n, `${id} at t=${t}`);
      });
    }
    const seen = [...firstSeen.entries()].map(([n, where]) => `${n} (first at ${where})`);
    expect(firstSeen.size, `one iteration count for every interior sample; seen ${seen.join(', ')}`).toBe(1);
    expect([...firstSeen.keys()][0]! > 0, 'the count is positive').toBe(true);
    expect(solverStepsAt(1000, 'linear-pair'), 'at the last key (a linear segment) no Bézier step runs').toBe(0);
  });
});
