import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type Verdict = { outcome: string; failures: { message: string }[] };
type Check = (spec: unknown) => Promise<Verdict>;

const BASIN = { kind: 'plate@1', params: { terrain: { height: '0.02 * position.x + 10 - max(0, 3 - 0.1 * sqrt((position.x - 20) * (position.x - 20) + position.z * position.z))', size: [120, 80], spacing: 2 } } };
const PARAMS = { threshold: 0.001, freeboard: 1, width: { a: 2, b: 0.5 } };

async function registered(): Promise<{ checks: Map<string, Check>; listed: string[] }> {
  const checks = new Map<string, Check>();
  let listed: string[] = [];
  const deep = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerCheck') return async (kind: string, run: Check) => { checks.set(kind, run); };
      if (name === 'registerJob') return async (kind: string, d: { output_checks: string[] }) => { if (kind === 'hydro') listed = d.output_checks; };
      return async () => undefined;
    },
  });
  const loaded = (await import('../asset-tools/index.ts')) as { default: (deep: unknown) => Promise<void> };
  await loaded.default(deep);
  return { checks, listed };
}

function ran(): Record<string, Buffer> {
  const heights = Buffer.from(JSON.stringify(BASIN));
  const tool = spawnSync(process.execPath, ['run-hydro.mjs'], { cwd: join(import.meta.dirname, '..', 'asset-tools', 'erode'), input: JSON.stringify({ params: PARAMS, inputs: { heights: heights.toString('base64') } }), encoding: 'utf8' });
  const { outputs } = JSON.parse(tool.stdout) as { outputs: Record<string, string> };
  return { heights, ...Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, Buffer.from(b, 'base64')])) };
}

const spec = (o: Record<string, Buffer>) => ({
  job: { params: PARAMS, inputs: { heights: o['heights']!.toString('base64') } },
  outputs: Object.fromEntries(['rivers', 'bed.f64', 'surface'].map((n) => [n, o[n]!.toString('base64')])),
});

function rivers(o: Record<string, Buffer>, change: (points: { surface: number }[]) => void): Record<string, Buffer> {
  const r = JSON.parse(o['rivers']!.toString('utf8')) as { curves: { points: { surface: number }[] }[] };
  change(r.curves[0]!.points);
  return { ...o, rivers: Buffer.from(JSON.stringify(r)) };
}

function sunk(o: Record<string, Buffer>): Record<string, Buffer> {
  const glb = Buffer.from(o['surface']!);
  glb.writeFloatLE(-100, 20 + glb.readUInt32LE(12) + 8 + 4);
  return { ...o, surface: glb };
}

describe('the hydro job lists two output checks that hold its never rules', () => {
  it('hydro.descent passes the job\'s rivers and fails one whose last point rises half a metre', async () => {
    const { checks, listed } = await registered();
    expect(listed).toEqual(['hydro.descent', 'hydro.ground']);
    const o = ran();
    expect((await checks.get('hydro.descent')!(spec(o))).outcome).toBe('passed');
    const risen = await checks.get('hydro.descent')!(spec(rivers(o, (p) => { p[p.length - 1]!.surface = p[p.length - 2]!.surface + 0.5; })));
    expect([risen.outcome, risen.failures[0]?.message]).toEqual(['failed', expect.stringMatching(/^hydro\.descent: the river \S+ rises 0\.5/)]);
  });

  it('hydro.ground passes the job\'s water and fails water under the ground or a river more than freeboard over it', async () => {
    const { checks } = await registered();
    const ground = checks.get('hydro.ground')!;
    const o = ran();
    expect((await ground(spec(o))).outcome).toBe('passed');
    const under = await ground(spec(sunk(o)));
    expect([under.outcome, under.failures[0]?.message]).toEqual(['failed', expect.stringMatching(/^hydro\.ground: the water surface at .* below the ground$/)]);
    const over = await ground(spec(rivers(o, (p) => { p[0]!.surface += 5; })));
    expect([over.outcome, over.failures[0]?.message]).toEqual(['failed', expect.stringMatching(/more than freeboard 1 m$/)]);
  });
});
