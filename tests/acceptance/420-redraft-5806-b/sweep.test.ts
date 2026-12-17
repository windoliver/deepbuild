import { beforeAll, describe, expect, it } from 'vitest';
import { ownCases } from './fixtures.ts';
import { AC8, baseCase, deepShowBinary, schemaPaths, sceneKinds, sweep, type Case, type Kind, type Outcome } from './sweep.ts';

const TIMEOUT = 1_800_000;
const PLANTED = 'slab_size_as_shading';

let bin = '';
let kinds: Kind[] = [];
let paths = new Map<string, string[]>();
let cases: Case[] = [];

const named = (o: Outcome): string => `${o.kind} ${o.path}: ${o.verdict} ${o.detail}`;

beforeAll(() => {
  bin = deepShowBinary();
  kinds = sceneKinds(bin);
  paths = schemaPaths(bin, kinds);
  cases = [
    ...kinds.flatMap((k) => (paths.get(k.kind) ?? []).map((path) => baseCase(k, path)).filter((c): c is Case => c !== null)),
    ...ownCases(),
  ];
}, TIMEOUT);

describe(`${AC8} every schema path's dirty class holds against a clean rebuild`, () => {
  it(`${AC8} lists scene3d and building kinds, and gives every schema path of each one a sweep of two values`, () => {
    expect(kinds.some((k) => k.module === 'scene3d')).toBe(true);
    expect(kinds.some((k) => k.module === 'building')).toBe(true);
    const swept = new Set(cases.map((c) => `${c.kind} ${c.path}`));
    const unswept = kinds.flatMap((k) => (paths.get(k.kind) ?? []).map((path) => `${k.kind} ${path}`)).filter((p) => !swept.has(p));
    expect(unswept).toEqual([]);
  });

  it(`${AC8} a patch changing only one path of a scene3d or building kind, then one frame, equals a clean rebuild by hash`, async () => {
    const outcomes = await sweep(bin, cases);
    expect(outcomes.length).toBe(cases.length);
    expect(outcomes.filter((o) => o.verdict !== 'equal').map(named)).toEqual([]);
  }, TIMEOUT);

  it(`${AC8} a planted kind that maps slab@1's rebuild-class size to shading fails the sweep, naming params/size`, async () => {
    const planted = sceneKinds(bin, PLANTED).find((k) => k.kind === 'slab@1')!;
    expect(planted.dirty['params/size']).toBe('shading');
    const slab = cases.filter((c) => c.kind === 'slab@1');
    expect(slab.map((c) => c.path)).toContain('params/size');
    const failed = (await sweep(bin, slab, PLANTED)).filter((o) => o.verdict !== 'equal');
    expect(failed.map((o) => `${o.kind} ${o.path} ${o.verdict}`)).toEqual(['slab@1 params/size differs']);
  }, TIMEOUT);
});
