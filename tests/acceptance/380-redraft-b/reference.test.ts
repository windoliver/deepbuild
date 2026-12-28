import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  arr, code10, code10Problems, effectScene, EFFECTS, look, obj, operatorsReply, OPERATORS, readF32, REPO, requireGpu, run, run1, shippedEffects,
  str, TOLERANCE10, answered, tiedReferences, useBin, useOut, writeJson,
  type Effect, type F32, type JsonObject, type JsonValue, type Operator,
} from '../380/helpers.ts';

type Encoding = 'linear' | 'display';

const bins = useBin();
const out = useOut();

function callFor(op: Operator): JsonObject | null {
  if (op.fixture !== null) {
    const doc = join(REPO, op.fixture);
    const size = arr(obj(JSON.parse(readFileSync(doc, 'utf8')) as JsonValue, op.fixture)['size'], `${op.fixture}: size`);
    return { call: 'reference', operator: op.name, doc, look: look(), size };
  }
  if (!EFFECTS.some((effect) => effect === op.effect)) return null;
  const scene = effectScene(op.effect as Effect);
  return { call: 'reference', operator: op.name, doc: writeJson(out(), `${op.name}.json`, scene.doc), look: scene.look, size: scene.doc['size']!, selection: scene.selection };
}

function drawnPixels(input: F32, picture: F32, encoding: Encoding): number {
  const colorAt = (image: F32, i: number): string => [0, 1, 2].map((c) => code10(image.rgba[i * 4 + c]!, encoding)).join();
  const counts = new Map<string, number>();
  for (let i = 0; i < picture.width * picture.height; i++) {
    const color = colorAt(picture, i);
    counts.set(color, (counts.get(color) ?? 0) + 1);
  }
  const ground = [...counts].reduce((most, next) => (next[1] > most[1] ? next : most))[0];
  let drawn = 0;
  for (let i = 0; i < picture.width * picture.height; i++) {
    const color = colorAt(picture, i);
    if (color !== ground && color !== colorAt(input, i)) drawn++;
  }
  return drawn;
}

it('#380.639458be every shipped pass operator matches its CPU reference within one 10-bit code per channel on 99.9% of pixels, and one whose scene gives it nothing to draw is BLOCKED', () => {
  requireGpu();
  const operators = operatorsReply(run1(bins.bin(), out(), OPERATORS));
  shippedEffects(operators, 'the operators call');
  const passes = operators.filter((op) => op.origin === 'shipped' && op.kind === 'pass');
  const calls = passes.map((op) => ({ op, call: callFor(op) }));
  const drawable = calls.flatMap(({ op, call }) => (call ? [{ op, call }] : []));
  const replies = run(bins.bin(), out(), drawable.map(({ call }) => call));
  const unseen = calls.filter(({ call }) => call === null).map(({ op }) => `BLOCKED: operator ${op.name} names no document it draws in, so nothing compares it`);
  const compared = drawable.flatMap(({ op, call }, i) => {
    const reply = answered(replies[i]!, `the reference call for ${op.name}`);
    expect(reply['operator']).toBe(op.name);
    const encoding = str(reply['encoding'], `${op.name}: encoding`) as Encoding;
    expect(['linear', 'display']).toContain(encoding);
    const size = call['size'] as [number, number];
    const target = (name: 'input' | 'gpu' | 'cpu'): F32 => readF32(out(), str(reply[name], `${op.name}: ${name}`), size, `${op.name}: ${name}`);
    const [input, gpu, cpu] = [target('input'), target('gpu'), target('cpu')];
    const pixels = size[0] * size[1];
    const needed = Math.ceil((1 - TOLERANCE10.share) * pixels) + 1;
    const drawn = drawnPixels(input, cpu, encoding);
    const { problems, off, worst } = code10Problems(gpu, cpu, encoding, op.name, tiedReferences(bins.bin(), out(), call, encoding));
    console.log(`${op.name}: draws ${drawn} of ${pixels} pixels; ${off} more than one code off, worst ${worst}`);
    const blank = drawn < needed ? [`BLOCKED: operator ${op.name} draws ${drawn} of ${pixels} pixels, fewer than ${needed}, the first count the share would notice missing, so its match shows nothing`] : [];
    return [...blank, ...problems];
  });
  expect([...unseen, ...compared]).toEqual([]);
}, 1_800_000);
