import { expect, it } from 'vitest';
import {
  AC, CLIPS, FAITHFUL, SKIN, TIMEOUT, arr, clipOf, clipsOf, comparisonsListed, gltfPath, jointsOf, numbers, obj, onGrid, oracleComparison, parentsOf,
  readJson, reasonOf, rowOf, runImport, said, shippedFixture, verdictOf, worldWith, type JsonObject,
} from './helpers.ts';

interface Animation { name: string; channels: { node: number; path: string; interpolation: string; input: number }[] }

function animationsOf(doc: JsonObject): Animation[] {
  return arr(doc['animations'], 'the glTF animations').map((a) => obj(a, 'an animation')).map((a) => {
    const samplers = arr(a['samplers'], 'samplers').map((s) => obj(s, 'a sampler'));
    return {
      name: String(a['name']),
      channels: arr(a['channels'], 'channels').map((c) => obj(c, 'a channel')).map((c) => {
        const target = obj(c['target'], 'a channel target');
        const sampler = samplers[Number(c['sampler'])]!;
        return { node: Number(target['node']), path: String(target['path']), interpolation: String(sampler['interpolation'] ?? 'LINEAR'), input: Number(sampler['input']) };
      }),
    };
  });
}

function lengthOf(doc: JsonObject, animation: Animation): number {
  const accessors = arr(doc['accessors'], 'the glTF accessors').map((a) => obj(a, 'an accessor'));
  return Math.max(...animation.channels.map((c) => numbers(accessors[c.input]!['max'], `animation ${animation.name}'s input max`)[0]!));
}

function movesAJoint(doc: JsonObject, animation: Animation): boolean {
  const parents = parentsOf(doc);
  const above = (node: number): number[] => {
    const parent = parents.get(node);
    return parent === null || parent === undefined ? [] : [parent, ...above(parent)];
  };
  const reached = new Set(jointsOf(doc).flatMap((joint) => [joint, ...above(joint)]));
  return animation.channels.some((c) => reached.has(c.node));
}

it(`${AC[3]} on the skin fixture, joint world matrices at bind and at ten 1/30 s grid times of its STEP, LINEAR and vector CUBICSPLINE clips match ours with a faithful importer`, () => {
  const skin = shippedFixture(SKIN);
  expect(comparisonsListed(skin)).toEqual(expect.arrayContaining(['counts', 'hierarchy', 'bind', 'clips']));
  const doc = readJson(gltfPath(skin));
  const animations = animationsOf(doc);
  expect(animations.map((a) => a.name).sort(), `${SKIN}'s animations`).toEqual(CLIPS);
  const byName = new Map(animations.map((a) => [a.name, a]));
  expect(byName.get('step')!.channels.every((c) => c.interpolation === 'STEP'), 'step samples by STEP').toBe(true);
  expect(byName.get('linear')!.channels.every((c) => c.interpolation === 'LINEAR'), 'linear samples by LINEAR').toBe(true);
  const cubic = byName.get('cubic')!.channels.filter((c) => c.interpolation === 'CUBICSPLINE').map((c) => c.path);
  expect([...new Set(cubic)].sort(), 'cubic samples translation and scale, and only those, by CUBICSPLINE').toEqual(['scale', 'translation']);
  for (const a of animations) {
    expect(lengthOf(doc, a), `${a.name} is 1.25 s long`).toBeCloseTo(1.25, 6);
    expect(movesAJoint(doc, a), `${a.name} moves a joint or one of its ancestors`).toBe(true);
  }

  const row = rowOf(runImport(worldWith([skin], FAITHFUL)), SKIN);
  expect(verdictOf(row), said(row)).toBe('PASS');
  for (const name of ['bind', 'clips']) expect(verdictOf(oracleComparison(row, name)), `${name}: ${said(row)}`).toBe('PASS');
  expect(clipsOf(row).map((c) => String(c['name'])).sort()).toEqual(CLIPS);
  for (const clip of clipsOf(row)) {
    const name = String(clip['name']);
    expect(verdictOf(clip), `${name}: ${reasonOf(clip)}`).toBe('PASS');
    const compared = numbers(clip['compared'], `${name}'s compared times`);
    expect(compared.length, `${name} compares ten times`).toBe(10);
    expect(new Set(compared).size, `${name}'s compared times are distinct`).toBe(10);
    expect([...compared].sort((a, b) => a - b), `${name}'s compared times ascend`).toEqual(compared);
    for (const t of compared) {
      expect(onGrid(t, 30), `${name} compares ${t}, which is k ÷ 30`).toBe(true);
      expect(Math.round(t * 30), `${name} compares ${t}, a key the 1.25 s clip has on the grid`).toBeLessThanOrEqual(37);
    }
  }
}, TIMEOUT);

it(`${AC[3]} planted samples-every-clip-linearly: an importer that samples STEP and CUBICSPLINE as LINEAR fails clips on the step and cubic clips and keeps the linear clip and bind`, () => {
  const row = rowOf(runImport(worldWith([shippedFixture(SKIN)], { ...FAITHFUL, interpolation: 'LINEAR' })), SKIN);
  expect(verdictOf(row), said(row)).toBe('FAIL');
  const clips = oracleComparison(row, 'clips');
  expect(verdictOf(clips), said(row)).toBe('FAIL');
  expect(reasonOf(clips)).toMatch(/^clips/);
  expect(verdictOf(oracleComparison(row, 'bind')), 'bind holds no clip').toBe('PASS');
  expect(verdictOf(clipOf(row, 'step')), 'the step clip').toBe('FAIL');
  expect(verdictOf(clipOf(row, 'cubic')), 'the cubic clip').toBe('FAIL');
  expect(verdictOf(clipOf(row, 'linear')), 'the linear clip').toBe('PASS');
}, TIMEOUT);
