import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { refusal } from '../1731/helpers.ts';
import { freeBytes } from '../1820/helpers.ts';
import { CC0, writePack, type Asset } from '../1820/pack.ts';
import { bytes, installOrBlock, scopedWorld, type Scoped } from '../1820/scope/world.ts';
import { byteCountsIn, fetchAfterOneYes, TWIN } from './helpers.ts';

const PACK = 'acme/stems';
const VERSION = '1.0.0';
const PATH = 'stems/full-mix.bin';
const ROUTE = `/${PACK}/${PATH}`;
const BODY = bytes('5390-disk', 4096);

let w: Scoped;
let size: number;

beforeAll(async () => {
  w = await scopedWorld();
  size = Math.floor(freeBytes(w) * 0.6);
  const listedSize = TWIN === 'disk-one-times' ? Math.floor(size / 2.2) : size;
  w.srv.routes.set(ROUTE, { body: BODY });
  const listed: Asset = { path: PATH, listed: BODY, served: BODY, size: listedSize, license: CC0 };
  await installOrBlock(w, writePack(join(w.tmp, 'stems'), w.srv.host, PACK, VERSION, [listed]));
}, 600_000);

describe('#1820.bd8f8f74 With less than 2.2× the asset\'s size free on disk, the fetch is refused before any byte is read, naming both sizes', () => {
  it('an asset listed at 0.6× the free bytes, over free/2.2 and under free, is refused with no GET of its url, naming its listed size and the free bytes', async () => {
    const mark = w.srv.log.length;
    const freeBefore = freeBytes(w);
    const outcome = await fetchAfterOneYes(w, { op: 'fetch', pack: `${PACK}@${VERSION}`, asset: PATH });
    const freeAfter = freeBytes(w);
    const scene = `${PATH} listed at ${size} bytes with ${freeBefore} bytes free, under 2.2× its size`;

    const words = refusal(outcome);
    expect(words, `${scene}, was not refused: ${outcome.text.slice(0, 800)}`).toBeDefined();
    const read = w.srv.since(mark).filter((r) => r.method === 'GET' && r.path === ROUTE).map((r) => `${r.method} ${r.path}${r.range ? ` ${r.range}` : ''}`);
    expect(read, `${scene}, was read before it was refused: ${words!.slice(0, 600)}`).toEqual([]);

    const counts = byteCountsIn(words!);
    expect(counts.some((n) => Math.abs(n - size) <= size * 0.01), `the refusal doesn't name the asset's ${size} bytes: ${words!.slice(0, 600)}`).toBe(true);
    const slack = Math.max(freeBefore, freeAfter) * 0.02;
    const [low, high] = [Math.min(freeBefore, freeAfter) - slack, Math.max(freeBefore, freeAfter) + slack];
    expect(counts.some((n) => n >= low && n <= high && Math.abs(n - size) > size * 0.01), `the refusal doesn't name the free bytes (${freeBefore} before, ${freeAfter} after): ${words!.slice(0, 600)}`).toBe(true);
  }, 600_000);
});
