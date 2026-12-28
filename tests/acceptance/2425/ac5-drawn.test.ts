import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { raster, tempDir } from '../516/helpers.ts';
import { WALK, png, sha256, stripOf, type Frame } from './fixtures.ts';
import { AC, TIMEOUT, none, walkRun } from './helpers.ts';

const RATE = 12;
const MARGIN = 4;
const FLICKS = 705_600_000;
const SAMPLES = Array.from({ length: 50 }, (_, k) => (k * 31 + 7) % (3 * WALK.frames));
const flicksAt = (slot: number): number => ((slot + 0.5) * FLICKS) / RATE;

const column = (dtype: 'i32' | 'u16' | 'u8', values: number[]): { dtype: string; len: number; data: string } => {
  const size = { i32: 4, u16: 2, u8: 1 }[dtype];
  const b = Buffer.alloc(size * values.length);
  values.forEach((v, i) => (dtype === 'i32' ? b.writeInt32LE(v, i * 4) : dtype === 'u16' ? b.writeUInt16LE(v, i * 2) : b.writeUInt8(v, i)));
  return { dtype, len: values.length, data: b.toString('base64') };
};

function flipbookOf(atlas: string): Record<string, unknown> {
  const side = WALK.side;
  return {
    format: 1, id: 'flipbook-2425', profile: 'figure', title: 'The held walk', description: 'The stored frames of the held walk, played as one flipbook.',
    size: [side + 2 * MARGIN, side + 2 * MARGIN], layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: {
      walk: {
        id: 'walk', kind: 'marks@1', layer: 'main', name: 'Walk', order: 'a0', at: { pos: [MARGIN + side / 2, MARGIN + side / 2, 0] },
        params: {
          mark: 'image', n: 1, atlas: { asset: atlas, cell: [side, side], margin: [0, 0], separation: [0, 0] }, grid: { shape: 'square', cell: [side, side] },
          columns: { cx: column('i32', [0]), cy: column('i32', [0]), tile: column('u16', [0]), flip: column('u8', [0]), frames: column('u8', [WALK.frames]), frame_rate: { dtype: 'str', len: 1, data: [String(RATE)] } },
        },
      },
    },
    assets: { [atlas]: { sha256: atlas, license: 'NOASSERTION' } },
  };
}

function seen(drawn: { width: number; rgba: Uint8Array }): string {
  const out = Buffer.alloc(WALK.side * WALK.side * 3);
  for (let y = 0; y < WALK.side; y++) {
    for (let x = 0; x < WALK.side; x++) {
      const o = ((y + MARGIN) * drawn.width + x + MARGIN) * 4;
      out.set(drawn.rgba.subarray(o, o + 3), (y * WALK.side + x) * 3);
    }
  }
  return sha256(out);
}

function overGround(frame: Frame, ground: Uint8Array): string {
  const out = Buffer.alloc(WALK.side * WALK.side * 3);
  for (let p = 0; p < WALK.side * WALK.side; p++) out.set(frame.rgba[p * 4 + 3] ? frame.rgba.subarray(p * 4, p * 4 + 3) : ground, p * 3);
  return sha256(out);
}

describe(`${AC[5]} a flipbook item draws its stored frames, seeked or played`, () => {
  it(`${AC[5]} the walk's 24 stored frames, played by a marks@1 atlas set at 12 frames a second, draw at 50 sampled times over three loops equal to the stored frame each time shows by hash, each time drawn alone and all drawn in order in one run`, async () => {
    const { frames, problems } = await walkRun();
    none(problems, 'the walk the flipbook plays');
    const dir = tempDir();
    const store = join(dir, 'store');
    mkdirSync(store);
    const atlas = png(stripOf(frames));
    writeFileSync(join(store, sha256(atlas)), atlas);
    const doc = flipbookOf(sha256(atlas));
    const played = raster(dir, doc, [...SAMPLES].sort((a, b) => a - b).map(flicksAt), store, 'played in order');
    const byPlay = new Map([...SAMPLES].sort((a, b) => a - b).map((slot, k) => [slot, played[k]!]));
    const found: string[] = [];
    for (const [k, slot] of SAMPLES.entries()) {
      const alone = raster(dir, doc, [flicksAt(slot)], store, `seeked ${k}`)[0]!;
      const want = overGround(frames[slot % WALK.frames]!, alone.rgba.subarray(0, 3));
      if (seen(alone) !== want) found.push(`seeked to ${(slot + 0.5) / RATE} s the flipbook draws ${seen(alone).slice(0, 12)}, not frame.${slot % WALK.frames} (${want.slice(0, 12)})`);
      if (seen(byPlay.get(slot)!) !== want) found.push(`played to ${(slot + 0.5) / RATE} s the flipbook draws ${seen(byPlay.get(slot)!).slice(0, 12)}, not frame.${slot % WALK.frames} (${want.slice(0, 12)})`);
    }
    console.log(`${AC[5]}: ${SAMPLES.length} times over three loops, seeked and played, each against frame.<slot mod 24> by hash: ${found.length} differ`);
    none(found, 'the flipbook drawn at 50 sampled times');
  }, TIMEOUT);
});
