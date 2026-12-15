import { describe, expect, it } from 'vitest';
import {
  MOTION_BIN, accepted, arr, canonical, channelOf, clone, evalFrames, fixture, floatEq as withinFourF32Ulps, isObject, num, obj, sec, ulps64, useBinaries,
  type JsonObject, type JsonValue,
} from '../391/helpers.ts';

useBinaries('deep-motion');

const FILM = fixture('parity/animation/subdivision-stable.film');

const INSERTS: { channel: string; t: number; why: string }[] = [
  { channel: 'lin', t: sec(1), why: 'a linear channel, a quarter of the way along its one segment' },
  { channel: 'held', t: sec(3), why: 'the linear segment after a hold segment' },
  { channel: 'curve', t: sec(3), why: 'the linear segment after a Bézier segment' },
  { channel: 'tint', t: sec(1), why: 'an OKLab color channel, a quarter of the way along' },
];

const TIMES = [sec(-0.5), ...Array.from({ length: 401 }, (_, k) => k * sec(0.01)), sec(4.5)];

function components(value: JsonValue | undefined, what: string): number[] {
  if (typeof value === 'number') return [value];
  return arr(value, what).map((v, i) => num(v, `${what}[${i}]`));
}

function keysOf(doc: JsonObject, channel: string): JsonObject {
  return obj(obj(obj(doc['channels'], 'channels')[channel], `channels.${channel}`)['keys'], `channels.${channel}.keys`);
}

function insertKey(doc: JsonObject, channel: string, t: number): { doc: JsonObject; key: string } {
  const out = accepted(MOTION_BIN, 'insert', { doc, channel, t });
  expect(typeof out['key'], `insert ${channel} at ${t}: the new key's ID`).toBe('string');
  return { doc: obj(out['doc'], `insert ${channel}: doc`), key: out['key'] as string };
}

describe('AC4 a key inserted at the curve\'s own value on a linear segment changes nothing within 1 ulp in f64 (parity/animation/subdivision-stable.film)', () => {
  for (const { channel, t, why } of INSERTS) {
    it(`#391.99899fba AC4 ${channel}: ${why}`, () => {
      const before = evalFrames(FILM, TIMES);
      const { doc: after, key } = insertKey(clone(FILM), channel, t);
      const keys = keysOf(after, channel);
      expect(Object.keys(keys).length, `${channel}: one key more`).toBe(Object.keys(keysOf(FILM, channel)).length + 1);
      const added = obj(keys[key], `${channel}: the new key ${key}`);
      expect(added['interp'], `${channel}: the new key keeps the split segment's interpolation`).toBe('linear');
      const at = TIMES.indexOf(t);
      const own = components(channelOf(before[at]!, channel)['value'], `${channel} at ${t}`);
      expect(components(added['value'], `${channel}: the new key's value`).map((v, i) => ulps64(v, own[i]!)), `${channel}: the new key's value is the curve's own`).toEqual(own.map(() => 0n));
      const without = clone(after);
      delete keysOf(without, channel)[key];
      expect(canonical(without['channels']), `${channel}: the insert changed nothing but adding its key`).toBe(canonical(FILM['channels']));

      const afterFrames = evalFrames(after, TIMES);
      const off: string[] = [];
      for (const id of INSERTS.map((i) => i.channel)) {
        TIMES.forEach((time, i) => {
          const a = components(channelOf(before[i]!, id)['value'], `${id} before at ${time}`);
          const b = components(channelOf(afterFrames[i]!, id)['value'], `${id} after at ${time}`);
          a.forEach((v, c) => {
            const d = ulps64(v, b[c]!);
            if (d > 1n) off.push(`${id}${a.length > 1 ? `[${c}]` : ''} at t=${time} (${(time / sec(1)).toFixed(2)} s): ${v} before, ${b[c]} after, ${d} ulps apart`);
          });
        });
      }
      expect(off.slice(0, 20), `inserting into ${channel} moved the curve by more than 1 ulp (${off.length} samples)`).toEqual([]);
    });
  }
});

describe('AC4 a key inserted at the curve\'s own value on a Bézier segment splits its handles so the curve keeps its shape', () => {
  const doc: JsonObject = {
    format: 1, id: 'subdivide-391', profile: 'film', title: 'Bezier subdivision', description: 'A Bézier segment split at its own value.', size: [320, 180],
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: { box: { id: 'box', kind: 'rect@1', layer: 'main', name: 'Box', order: 'a0', params: { box: [0, 0, 10, 10], paint: { fill: { role: 'accent' } } } } },
    channels: {
      bez: {
        target: 'items/box/at/pos/0', type: 'f32',
        keys: {
          a: { t: '1s', value: 0, interp: { bezier: { x1: 1 / 12, y1: 2, x2: 1, y2: -1 } } },
          b: { t: '13s', value: 2, interp: 'linear' },
        },
      },
    },
  };
  const T = sec(7.375);

  function bezierOf(key: JsonValue | undefined, what: string): [number, number, number, number] {
    const interp = obj(key, what)['interp'];
    expect(isObject(interp) && isObject(interp['bezier']), `${what} interpolates by Bézier, got ${JSON.stringify(interp)}`).toBe(true);
    const h = (interp as JsonObject)['bezier'] as JsonObject;
    return [num(h['x1'], `${what}.x1`), num(h['y1'], `${what}.y1`), num(h['x2'], `${what}.x2`), num(h['y2'], `${what}.y2`)];
  }
  const sameWithinFourF32Ulps = (got: number[], want: number[]): boolean => got.length === want.length && got.every((g, i) => withinFourF32Ulps(g, want[i]!));

  it('#391.99899fba AC4 the split handles and the new key\'s value are the expected ones, within 4 ulps of f32', () => {
    const { doc: after, key } = insertKey(clone(doc), 'bez', T);
    const keys = keysOf(after, 'bez');
    expect(Object.keys(keys).sort(), 'the two keys and the new one').toEqual(['a', 'b', key].sort());
    expect(withinFourF32Ulps(num(obj(keys[key], 'new key')['value'], 'new key value'), 1), `the new key sits at the curve's own value, 1 (y_delta 0): ${JSON.stringify(keys[key])}`).toBe(true);
    const left = [0.5 / 6.375, 2, 3.5 / 6.375, 1.5];
    expect(sameWithinFourF32Ulps(bezierOf(keys['a'], 'key a'), left), `key a's handles are split to ${JSON.stringify(left)}, got ${JSON.stringify(bezierOf(keys['a'], 'key a'))}`).toBe(true);
    const right = [2.875 / 5.625, -0.5, 1, -1];
    expect(sameWithinFourF32Ulps(bezierOf(keys[key], 'new key'), right), `the new key's handles are ${JSON.stringify(right)}, got ${JSON.stringify(bezierOf(keys[key], 'new key'))}`).toBe(true);
    expect(canonical(keys['b']), 'key b is untouched').toBe(canonical(obj(obj(obj(doc['channels'], 'channels')['bez'], 'bez')['keys'], 'keys')['b']));
  });

  it('#391.99899fba AC4 the subdivided curve keeps its shape: every sample within 4 ulps of f32 of the original', () => {
    const { doc: after } = insertKey(clone(doc), 'bez', T);
    const times = Array.from({ length: 141 }, (_, k) => sec(0.1 * k));
    const before = evalFrames(doc, times);
    const afterFrames = evalFrames(after, times);
    const off = times.flatMap((t, i) => {
      const a = num(channelOf(before[i]!, 'bez')['value'], `before at ${t}`);
      const b = num(channelOf(afterFrames[i]!, 'bez')['value'], `after at ${t}`);
      return withinFourF32Ulps(a, b) ? [] : [`t = ${(t / sec(1)).toFixed(1)} s: ${a} before, ${b} after`];
    });
    expect(off, 'the curve changed shape').toEqual([]);
  });
});
