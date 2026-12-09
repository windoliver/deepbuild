import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

export const ROWS = 10_000;
export const FRAMES = 300;
export const CHUNK = 30;
export const CHUNKS = FRAMES / CHUNK;
const SLIDE = 15;
const SIZE: [number, number] = [404 + 6 * SLIDE, 408];
const SESSION = { s1: { thread: 'thread-2386-redraft', name: 'budget', process: { pid: 4100, start: 1000 } } };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }];
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'The #2386 budget redraft fixture.' };
const DOC_DRAW = '01JB2386T00000000000000001';
const DOC_PLAIN = '01JB2386T00000000000000002';

type Json = Record<string, unknown>;

function crc32(bytes: Buffer): number {
  let c = ~0;
  for (const x of bytes) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}

function atlasPng(): Buffer {
  const [width, height] = [8, 8];
  const raw = Buffer.alloc((4 * width + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) Buffer.from(x < 4 ? [64, 112, 72, 255] : [236, 196, 64, 255]).copy(raw, y * (4 * width + 1) + 1 + 4 * x);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export function storeAtlas(evidence: string): string {
  const bytes = atlasPng();
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

const column = (dtype: 'i32' | 'u16', values: number[]): Json => ({
  dtype,
  len: values.length,
  data: Buffer.from((dtype === 'i32' ? Int32Array.from(values) : Uint16Array.from(values)).buffer).toString('base64'),
});

export function rowsDocument(atlas: string, draw: boolean): Json {
  const cells = Array.from({ length: ROWS }, (_, i) => [i % 100, Math.floor(i / 100)] as const);
  const set = {
    id: 'rows', kind: 'marks@1', name: 'Rows', order: 'a1', at: { pos: [4, 8, 0] },
    params: {
      mark: 'image', n: ROWS,
      atlas: { asset: atlas, cell: [4, 8], padding: 1, ...(draw ? { draw: [4, 8], anchor: [0.5, 0.75] } : {}) },
      grid: { shape: 'square', cell: [4, 4] },
      columns: { cx: column('i32', cells.map(([cx]) => cx)), cy: column('i32', cells.map(([, cy]) => cy)), tile: column('u16', cells.map(([cx, cy]) => (cx + cy) % 2)) },
    },
  };
  const cam = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } };
  return {
    format: 1, id: draw ? 'rows-draw' : 'rows-plain', profile: 'film', title: 'Rows', description: '#2386 budget: 10,000 atlas rows.', size: SIZE, seed: 2386,
    camera: 'cam', transport: { span: '6s', frame_rate: [60, 1] }, items: { cam, rows: set }, assets: { rows_atlas: { sha256: atlas, license: LICENSE } },
    channels: { slide: { target: 'items/rows/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 4, interp: 'linear' }, k1: { t: '6s', value: 4 + 6 * SLIDE, interp: 'linear' } } } },
  };
}

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

export interface Sides { added: number; withDraw: number; without: number }

export function bothSides(bin: string, cwd: string, evidence: string, drawFirst: boolean): Sides {
  const atlas = storeAtlas(evidence);
  const shows: [string, boolean][] = drawFirst ? [[DOC_DRAW, true], [DOC_PLAIN, false]] : [[DOC_PLAIN, false], [DOC_DRAW, true]];
  const turns = Array.from({ length: CHUNKS }, (_, c) => (c % 2 === 0 ? shows : [shows[1]!, shows[0]!]).map(([doc, draw]) => ({ doc, draw, from: c * CHUNK })));
  const chunks = turns.flat();
  const calls = [
    ...shows.map(([doc, draw]) => ({ call: 'deep_show', session: 's1', doc, document: rowsDocument(atlas, draw), include: ['issues'] })),
    ...chunks.map(({ doc, from }) => ({ call: 'frames', doc, count: CHUNK, from: from === 0 ? '0s' : `${from}/60s`, pixels: false })),
  ];
  const panels = { p1: { rect: [0, 0, 808, 816] }, p2: { rect: [0, 0, 808, 816] } };
  const line = { evidence, sessions: SESSION, processes: PROCESSES, panels, docs: { [DOC_DRAW]: { panel: 'p1' }, [DOC_PLAIN]: { panel: 'p2' } }, calls };
  const out = spawnSync(bin, ['run'], {
    cwd, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, killSignal: 'SIGKILL',
    // deadline: one process shows two 10,000-row documents and evaluates 300 frames of each, seconds on a reference Mac
    timeout: 300_000,
  });
  const last = (out.stdout ?? '').trim().split('\n').at(-1) ?? '';
  let answer: Json = {};
  try {
    answer = JSON.parse(last) as Json;
  } catch {
    answer = {};
  }
  const replies = (Array.isArray(answer['replies']) ? answer['replies'] : []) as Json[];
  const framesOf = (k: number): number[] => {
    const frames = replies[2 + k]?.['frames'];
    return Array.isArray(frames) ? frames.map((f) => Number((f as Json)['frame_ms'])) : [];
  };
  const shown = `deep-show exited ${out.status}${out.error ? ` (${out.error.message})` : ''}: ${last.slice(0, 1500)} ${(out.stderr ?? '').slice(-1500)}`;
  const presented = [replies[0]?.['outcome'], replies[1]?.['outcome']];
  const counted = chunks.map((_, k) => framesOf(k)).map((f) => f.length === CHUNK && f.every((ms) => Number.isFinite(ms) && ms >= 0));
  if (out.status !== 0 || presented.some((o) => o !== 'presented') || counted.some((ok) => !ok)) throw Error(`BLOCKED: the release deep-show did not present both 10,000-row sets and time ${FRAMES} frames of each in ${CHUNKS} alternating runs of ${CHUNK}: ${shown}`);
  const ms = (draw: boolean): number => median(chunks.flatMap((c, k) => (c.draw === draw ? framesOf(k).slice(1) : [])));
  const [withDraw, without] = [ms(true), ms(false)];
  return { added: Math.max(0, withDraw - without), withDraw, without };
}
