import { describe, expect, it } from 'vitest';
import { decodePng, type Image } from '../467/helpers.ts';
import { atlasJob, basePng, encodeInputs, runTool, toolFor, transitionsJob, type Inputs, type JobTool, type Ran } from '../195/jobs/fixtures.ts';
import { AC, TIMEOUT, keyOf, passing, putAssets, squareDoc, strip, useDir, useRender, type Tile } from './helpers.ts';

const ID = AC[7];
const bin = useRender();
const dir = useDir();

const G = 'grass';
const W = 'water';
const PX = 16;
const BASES = { grass: basePng(G, 23851, PX, PX), water: basePng(W, 23852, PX, PX) };
const JOB = transitionsJob(BASES, [[G, W]], 'sides', 2385);
const MIDPOINTS: [number, number][] = [[PX / 2, 0], [PX, PX / 2], [PX / 2, PX], [0, PX / 2]];
const probe = ([mx, my]: [number, number]): [number, number] => [Math.min(PX - 1, Math.floor(mx + (PX / 2 - mx) / 8)), Math.min(PX - 1, Math.floor(my + (PX / 2 - my) / 8))];
const pixel = (im: Image, x: number, y: number): string => Array.from(im.rgba.subarray((y * im.width + x) * 4, (y * im.width + x) * 4 + 4)).join(',');

interface Row { name: string; terrain: string; labels?: string[] }
async function tool(kind: string): Promise<JobTool> {
  const t = await toolFor(kind);
  expect(typeof t === 'string' ? t : '', `the asset-tools plug-in registers ${kind}`).toBe('');
  return t as JobTool;
}
async function ran(kind: string, job: { params: Record<string, unknown>; inputs: Inputs }): Promise<Ran> {
  const r = runTool(await tool(kind), job.params, job.inputs);
  expect(r.status, `${kind} exits 0: ${r.stderr}`).toBe(0);
  expect(r.refused, `${kind} isn't refused`).toBeNull();
  return r;
}
const rowsOf = (r: Ran): Row[] => JSON.parse(r.outputs['tiles']!.toString('utf8')) as Row[];
async function ownCheckFailures(r: Ran): Promise<Record<string, string[]>> {
  const t = await tool('tiles.transitions');
  const outputs = Object.fromEntries(Object.entries(r.outputs).map(([n, b]) => [n, b.toString('base64')]));
  const found: Record<string, string[]> = {};
  for (const name of t.checks) {
    const v = await t.run[name]!({ kind: name, runner: t.tool, inputs: [], depth: 'job', oracle: 'code', contract: null, outputs, job: { params: JOB.params, inputs: encodeInputs(JOB.inputs) } });
    if (v?.outcome !== 'passed') found[name] = (v?.failures ?? []).map((f) => String(f.message));
  }
  return found;
}

describe(`${ID} tiles.transitions writes square labels the recipe reads`, () => {
  it(`${ID} sides for [grass, water] writes 16 grass tiles with four labels each, each label the class whose base fills that side's midpoint, and the job's own checks pass`, async () => {
    const r = await ran('tiles.transitions', JOB);
    const rows = rowsOf(r);
    expect(rows.map((row) => `${row.terrain} ${row.labels?.length}`), '16 grass tiles with four labels each').toEqual(Array(16).fill(`${G} 4`));
    const bases = { grass: decodePng(BASES.grass), water: decodePng(BASES.water) };
    const off = rows.flatMap((row) => {
      const im = decodePng(r.outputs[`tile.${row.name}`]!);
      return MIDPOINTS.flatMap((m, i) => {
        const [x, y] = probe(m);
        const fills = ([G, W] as const).filter((c) => pixel(bases[c], x, y) === pixel(im, x, y));
        return fills.includes(row.labels![i] as typeof G) ? [] : [`${row.name} label ${i} is ${row.labels![i]}; (${x}, ${y}) shows ${fills.join(' or ') || 'neither base'}`];
      });
    });
    expect(off, 'each side\'s midpoint, an eighth of the way in, shows the declared class\'s base').toEqual([]);
    expect(await ownCheckFailures(r), 'the job\'s own output checks pass').toEqual({});
  }, TIMEOUT);

  it(`${ID} the second criterion's first fixture, given only those tiles packed by atlas.pack, the water base tile and precedence [water, grass], finds a tile for every cell`, async () => {
    const r = await ran('tiles.transitions', JOB);
    const rows = rowsOf(r);
    const packed = await ran('atlas.pack', atlasJob([...rows.map((row) => row.name), W], [...rows.map((row) => r.outputs[`tile.${row.name}`]!), BASES.water], [PX, PX], 512));
    const index = JSON.parse(packed.outputs['index']!.toString('utf8')) as Record<string, number>;
    const tiles: Tile[] = [...rows.map((row) => ({ tile: index[row.name]!, terrain: row.terrain, labels: row.labels! })), { tile: index[W]!, terrain: W, labels: [W, W, W, W] }];
    const store = dir();
    const [asset] = putAssets(store, [packed.outputs['atlas']!]);
    const cells = strip(G, W);
    const got = passing(bin(), squareDoc('from-transitions', asset!, { cells, tiles, rules: 'sides', precedence: [W, G] }, { margin: [1, 1], separation: [2, 2] }), store, 'the first fixture on the job\'s tiles');
    const off = cells.flatMap(([x, y, t]) => {
      const tile = tiles.find((c) => c.tile === got.get(keyOf(x, y)));
      const want = t === G ? [G, W, G, G] : [W, W, W, W];
      return tile?.terrain === t && (tile.labels ?? []).join() === want.join() ? [] : [`cell (${x}, ${y}) ${t}: tile ${got.get(keyOf(x, y))} ${tile?.terrain} [${tile?.labels?.join(', ')}]`];
    });
    expect(off, 'every grass cell takes the job\'s grass tile with water to its right and every water cell the water base tile').toEqual([]);
  }, TIMEOUT);
});
