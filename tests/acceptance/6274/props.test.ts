import { beforeAll, describe, expect, it } from 'vitest';
import { ASSET_TOOLS, GAME, Jobs } from '../6273/chain.ts';
import { fromBase } from '../6273/helpers.ts';
import { withDefaults, type Entry } from '../6273/tool.ts';
import { AC, NEW, OLD, Unwraps } from './helpers.ts';
import { fillOf } from './measure.ts';
import { PROPS, unwrapStep, type Prop } from './meshes.ts';

const WHOLE_PIXELS = 0.05;
const names = Object.keys(PROPS) as Prop[];
const kept = (fill: number, before: number): boolean => fill >= (1 - WHOLE_PIXELS) * before;

let unwraps: Unwraps;
let jobs: Jobs;
let base: { recipe: Entry; remesh: Entry };
beforeAll(async () => {
  [unwraps, jobs] = await Promise.all([Unwraps.load(), Jobs.load()]);
  base = { recipe: fromBase(GAME, 'tool', 'asset.mjs'), remesh: fromBase(ASSET_TOOLS, 'mesh', 'run-remesh.mjs') };
});

describe(`${AC[3]} the crate and the props of #936 keep their uv fill`, () => {
  it.each(names)(`${AC[3]} the %s, unwrapped on ${NEW} as asset.game asks, passes unwrap.charts and covers no less of the unit square than on the base's ${OLD}`, async (name) => {
    const step = await unwrapStep(jobs, name, base);
    const params = withDefaults(unwraps.found.jobs.get('unwrap')!.schema.params, step.params);
    const before = fillOf((await unwraps.judged(OLD, params, step.mesh)).uv);
    const { findings, uv } = await unwraps.judged(NEW, params, step.mesh);
    expect(findings).toEqual([]);
    expect({ kept: kept(fillOf(uv), before), before, fill: fillOf(uv) }).toMatchObject({ kept: true });
  });

  it(`${AC[3]} the three-material crate laid out at 0.91 of the density asked for passes unwrap.charts and doesn't keep its uv fill`, async () => {
    const step = await unwrapStep(jobs, 'three-material crate', base);
    const params = withDefaults(unwraps.found.jobs.get('unwrap')!.schema.params, step.params);
    const before = fillOf((await unwraps.judged(OLD, params, step.mesh)).uv);
    const sparse = await unwraps.judged(OLD, { ...params, texel_density: 0.91 * params.texel_density }, step.mesh, params);
    expect(sparse.findings).toEqual([]);
    expect(kept(fillOf(sparse.uv), before), `${fillOf(sparse.uv)} beside ${before}`).toBe(false);
  });
});
