// AC2 #195.c9dd6e81: atlas.pack packs 40 fixture sprites of 16 px into a 512 px atlas with a 1 px extruded padding and
// a name index, byte for byte the same on macOS arm64 and Linux x86_64, and a rerun is a cache hit; an atlas tile set
// draws the tile the index names door_open; and a planted packer that leaves the padding empty fails its own padding
// check, naming the first tile. README: The surface under test; Readings.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { counted, job, openHub, outputsOf, receiptOf, statusOf, toolsOf, type Hub } from '../../3569/helpers.ts';
import { col, doc, putAssets, rasterLine, rasterLines, rowPixel, rgbOff } from '../../1653/helpers.ts';
import { decodePng, item, px, useDir } from '../../467/helpers.ts';
import { SPRITE_NAMES, atlasJob, byCodePoint, sha256, signature, spritePixel, spritePng } from './fixtures.ts';
import { AC, TIMEOUT, built, checkFailures, inconclusive, jobTool, namesWord, run, show } from './helpers.ts';

const KIND = 'atlas.pack';
const SIZE = 512;
const CELL: [number, number] = [16, 16];
const P = 1;
const PNGS = SPRITE_NAMES.map((_, k) => spritePng(k));
const PACK = atlasJob([...SPRITE_NAMES].reverse(), [...PNGS].reverse(), CELL, SIZE);
const SORTED = [...SPRITE_NAMES].sort(byCodePoint);
const OTHER = 'x64-linux';
const EXPORT_ENV = 'DEEP_195_X64_LINUX_EXPORT';
const PROOF = join(tmpdir(), 'deep-195-proof');
const dir = useDir();

function wantedAtlas(): Uint8Array {
  const [w, h] = CELL;
  const columns = Math.floor((SIZE - P + 2 * P) / (w + 2 * P));
  const out = new Uint8Array(SIZE * SIZE * 4);
  SORTED.forEach((name, k) => {
    const s = SPRITE_NAMES.indexOf(name);
    const x0 = P + (k % columns) * (w + 2 * P);
    const y0 = P + Math.floor(k / columns) * (h + 2 * P);
    for (let j = -P; j < h + P; j++) for (let i = -P; i < w + P; i++) {
      out.set(spritePixel(s, Math.min(w - 1, Math.max(0, i)), Math.min(h - 1, Math.max(0, j))), ((y0 + j) * SIZE + x0 + i) * 4);
    }
  });
  return out;
}

describe(`${AC[2]} atlas.pack`, () => {
  it(`${AC[2]} atlas.pack packs 40 sprites of 16 px into a 512 px RGBA8 atlas in name order with each padding ring extruded, writes the name index, passes its own checks, and an atlas tile set draws the tile the index names door_open`, async () => {
    const ran = await run(KIND, PACK);
    expect(Object.keys(ran.outputs).sort(), 'atlas.pack writes atlas and index').toEqual(['atlas', 'index']);
    const index = JSON.parse(ran.outputs['index']!.toString('utf8')) as Record<string, number>;
    expect(index, 'the index gives each name its place in code point order').toEqual(Object.fromEntries(SORTED.map((n, k) => [n, k])));
    const png = ran.outputs['atlas']!;
    expect([png[24], png[25]], 'the atlas is an 8-bit RGBA PNG').toEqual([8, 6]);
    const atlas = decodePng(png);
    expect([atlas.width, atlas.height], 'the atlas is 512 × 512').toEqual([SIZE, SIZE]);
    const want = wantedAtlas();
    const off: string[] = [];
    for (let i = 0; i < want.length && off.length < 12; i += 4) {
      if (atlas.rgba[i] !== want[i] || atlas.rgba[i + 1] !== want[i + 1] || atlas.rgba[i + 2] !== want[i + 2] || atlas.rgba[i + 3] !== want[i + 3]) {
        off.push(`(${(i / 4) % SIZE}, ${Math.floor(i / 4 / SIZE)}) is [${[...atlas.rgba.subarray(i, i + 4)].join(', ')}], not [${[...want.subarray(i, i + 4)].join(', ')}]`);
      }
    }
    expect(off, 'every tile sits in its cell, every padding ring repeats its nearest edge pixel, and every other pixel is (0, 0, 0, 0)').toEqual([]);
    expect(await checkFailures(KIND, PACK, ran), "atlas.pack's own output checks pass").toEqual({});

    const store = dir();
    const [asset] = putAssets(store, [png]);
    const set = item('door', 'marks@1', 'a1', {
      mark: 'image', n: 1, atlas: { asset: asset!, cell: CELL, margin: [P, P], separation: [2 * P, 2 * P], padding: P },
      grid: { shape: 'square', cell: CELL }, columns: { cx: col('i32', [1]), cy: col('i32', [1]), tile: col('u16', [index['door_open']!]) },
    });
    const [drawn] = rasterLines(await built('deep-canvas-render'), [rasterLine(dir(), doc('door-open', [48, 48], [set]), 0, { store })], 'the row the index names door_open');
    const [x, y] = rowPixel(1, 1);
    const seen = px(drawn!.image, x, y);
    const nearest = SPRITE_NAMES.map((n, k) => ({ n, off: rgbOff(drawn!.image, x, y, signature(k)) })).sort((a, b) => a.off - b.off)[0]!;
    expect([nearest.n, nearest.off <= 3], `the row draws door_open's tile; pixel (${x}, ${y}) shows [${seen.join(', ')}]`).toEqual(['door_open', true]);
  }, TIMEOUT);

  it(`${AC[2]} a rerun through deep_job is a cache hit that starts no tool, and the atlas and index are byte for byte the same on macOS arm64 and Linux x86_64`, async () => {
    const here = await run(KIND, PACK);
    const mine = { atlas: sha256(here.outputs['atlas']!), index: sha256(here.outputs['index']!) };
    const hub = await openHub();
    expect(typeof hub === 'string' ? hub : '', 'a hub with packages/jobs/asset-tools installed').toBe('');
    const w = (hub as Hub).w;
    const tools = await toolsOf(w, KIND);
    expect(typeof tools === 'string' ? tools : '', `deep_job lists the kind ${KIND}`).toBe('');
    const tool = String((tools as { tool?: string }[])[0]?.tool);
    mkdirSync(join(w.tmp, 'tiles'));
    const paths = [...SPRITE_NAMES].reverse().map((n) => { const p = join(w.tmp, 'tiles', `${n}.png`); writeFileSync(p, PNGS[SPRITE_NAMES.indexOf(n)]!); return p; });
    const ask = { op: 'run', kind: KIND, tool, params: JSON.stringify(PACK.params), inputs: paths.map((path) => ({ name: 'tiles', path })) };
    const first = await counted(w, () => job(w, ask));
    expect(statusOf(first.outcome), `the first run is done: ${first.outcome.text.slice(0, 1500)}`).toBe('done');
    const again = await counted(w, () => job(w, ask));
    expect(statusOf(again.outcome), `the rerun is done: ${again.outcome.text.slice(0, 1500)}`).toBe('done');
    const [a, b] = [receiptOf(first.outcome), receiptOf(again.outcome)];
    expect([a['cache'], b['cache']], `the first run misses and the rerun hits: ${show(b)}`).toEqual(['miss', 'hit']);
    expect(b['key'], "the rerun has the first run's key").toBe(a['key']);
    expect(outputsOf(first.outcome), "the hub's run stores the tool's own bytes").toEqual(mine);
    expect(outputsOf(again.outcome), 'the rerun answers the stored outputs').toEqual(mine);
    expect(first.started, 'the first run starts the tool').toBeGreaterThan(0);
    expect(again.started, 'the cache hit starts no tool').toBe(0);

    const q = (await jobTool(KIND)).qualification;
    expect(q['same_bytes'], `the ${KIND} tool claims the same bytes on every triple: ${show(q)}`).toBe(true);
    expect(q['triples'], `its claim names macOS arm64 and Linux x86_64: ${show(q)}`).toEqual(expect.arrayContaining(['arm64-darwin', OTHER]));
    mkdirSync(join(PROOF, 'tiles'), { recursive: true });
    writeFileSync(join(PROOF, 'atlas.params.json'), `${JSON.stringify(PACK.params)}\n`);
    SPRITE_NAMES.forEach((n, k) => writeFileSync(join(PROOF, 'tiles', `${n}.png`), PNGS[k]!));
    const folder = process.env[EXPORT_ENV];
    if (!folder || !existsSync(join(folder, 'jobs.json'))) inconclusive(`no ${OTHER} bytes to read: ${EXPORT_ENV} names no \`deep job export\` folder made on Linux x86_64 from the job in ${PROOF}`);
    const jobs = JSON.parse(readFileSync(join(folder!, 'jobs.json'), 'utf8')) as { outputs?: { kind?: string; triple?: string; outputs?: Record<string, string> }[] };
    const theirs = (jobs.outputs ?? []).filter((o) => o.kind === KIND && o.triple === OTHER).map((o) => o.outputs ?? {});
    expect(theirs.some((o) => o['atlas'] === mine.atlas && o['index'] === mine.index), `an ${OTHER} ${KIND} output holds this machine's atlas and index ${show(mine)}: ${show(theirs)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[2]} planted atlas_padding_empty leaves the padding transparent and fails its own padding check, naming the first tile, ${SORTED[0]}`, async () => {
    const ran = await run(KIND, PACK, 'atlas_padding_empty');
    const found = await checkFailures(KIND, PACK, ran);
    expect(Object.keys(found), `the planted atlas fails atlas.pack.padding: ${show(found)}`).toContain('atlas.pack.padding');
    const text = found['atlas.pack.padding']!.join('\n');
    expect(namesWord(text, SORTED[0]!), `the failure names the first tile in index order, ${SORTED[0]}: ${text}`).toBe(true);
  }, TIMEOUT);
});
