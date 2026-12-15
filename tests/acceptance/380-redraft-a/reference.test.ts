import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
  answered, code10, code10Problems, EFFECTS, effectScene, type F32, look, obj, type Operator, OPERATORS, operatorsReply, readF32,
  REPO, requireGpu, run, run1, type Scene, shippedEffects, str, tiedReferences, TOLERANCE10, useBin, useOut, writeJson,
} from '../380/helpers.ts';

const bins = useBin();
const outDir = useOut();

interface Compared { operator: string; scene: Scene; size: [number, number] }

function sceneOf(operator: Operator): Scene {
  const effect = EFFECTS.find((name) => name === operator.effect);
  if (effect) return effectScene(effect);
  expect(operator.fixture, `BLOCKED: ${operator.name} names no document to be compared on`).not.toBeNull();
  return { doc: obj(JSON.parse(readFileSync(join(REPO, operator.fixture!), 'utf8')), `${operator.name}'s fixture`), look: look(), selection: [] };
}

function drawnPixels(input: F32, output: F32, encoding: 'linear' | 'display'): number {
  let drawn = 0;
  for (let i = 0; i < output.rgba.length; i += 4) {
    const codes = [0, 1, 2].map((c) => code10(output.rgba[i + c]!, encoding));
    const before = [0, 1, 2].map((c) => code10(input.rgba[i + c]!, encoding));
    if (codes.some((code) => code > 0) && codes.some((code, c) => Math.abs(code - before[c]!) > TOLERANCE10.within)) drawn++;
  }
  return drawn;
}

function problemsOf(bin: string, out: string, cases: Compared[]): string[][] {
  const calls = cases.map(({ operator, scene, size }, i) => ({
    call: 'reference', operator, look: scene.look, size, selection: scene.selection, doc: writeJson(out, `${i}.json`, scene.doc),
  }));
  return run(bin, out, calls).map((reply, i) => {
    const { operator, size } = cases[i]!;
    answered(reply, operator);
    const encoding = str(reply['encoding'], `${operator}: encoding`);
    if (encoding !== 'linear' && encoding !== 'display') throw Error(`${operator}: encoding ${encoding}`);
    const [input, gpu, cpu] = (['input', 'gpu', 'cpu'] as const).map((name) => readF32(out, str(reply[name], `${operator}: ${name}`), size, `${operator}: ${name}`));
    const drawn = drawnPixels(input!, cpu!, encoding);
    const forgiven = Math.floor((1 - TOLERANCE10.share) * size[0] * size[1]);
    const { problems, off, worst } = code10Problems(gpu!, cpu!, encoding, operator, tiedReferences(bin, out, calls[i]!, encoding));
    console.log(`${operator}: ${drawn} of ${size[0] * size[1]} pixels drawn, ${off} off, worst ${worst} codes`);
    return drawn > forgiven ? problems : [`BLOCKED: operator ${operator} draws ${drawn} pixels, no more than the ${forgiven} the share forgives, so the pictures prove no match`, ...problems];
  });
}

test('#380.639458be every shipped pass operator matches its CPU reference within one 10-bit code on 99.9% of a picture it draws in, and an outline with nothing selected is BLOCKED', () => {
  requireGpu();
  const bin = bins.bin();
  const out = outDir();
  const operators = operatorsReply(run1(bin, out, OPERATORS));
  shippedEffects(operators, 'the operators call');
  const cases = operators.filter((operator) => operator.origin === 'shipped' && operator.kind === 'pass').map((operator): Compared => {
    const scene = sceneOf(operator);
    return { operator: operator.name, scene, size: scene.doc['size'] as [number, number] };
  });
  const outline = cases.find(({ scene }) => scene.selection.length > 0)!;
  const unselected = { ...outline, scene: { ...outline.scene, selection: [] } };
  const problems = problemsOf(bin, out, [...cases, unselected]);
  expect(problems.pop()).toEqual([expect.stringMatching(/^BLOCKED: operator outline\S* draws 0 pixels/)]);
  expect(problems.flat()).toEqual([]);
}, 1_800_000);
