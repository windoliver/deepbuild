import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, present, presented, runShow, scenario } from '../501/helpers.ts';
import { decodePng } from '../3890/helpers.ts';
import {
  type Image, type JsonObject, PACKS, SCENE, arr, film2d, flatLook, frameAt, hex, inconclusive, isObject, lumaOf, namingLook, none,
  obj, packLooks, pixel, readFinal, readJson, runGpu, str, useDeepGpu, useDirs, useShowFull,
} from '../5661/helpers.ts';

const show = useShowFull();
const gpu = useDeepGpu();
const dir = useDirs();
const FRAME = 30;
const FPS = 30;
const RANGE = ['60f', '62f'];
const STANDARD_FLOOR_DB = 40;
const EDGE = 3;
const LEAST_COMPARED = 2000;
const GPU_REFUSALS = /gpu_unavailable|print_unavailable|software_adapter_unavailable|unsupported_platform/;

function heldAndExported(bin: string, evidence: string, document: JsonObject, what: string): { held: JsonObject; image: Image } {
  const out = join(mkdtempSync(join(tmpdir(), 'deep-5754-out-')), 'frames');
  try {
    const exportCall = { call: 'export', doc: DOC.a, out, video: { codec: 'png_seq' }, frame_rate: [FPS, 1], range: RANGE };
    const [shown, read, reply] = runShow(bin, scenario(evidence, [present(DOC.a, document), { call: 'read', doc: DOC.a }, exportCall]), what);
    presented(shown!, `${what}: the document`);
    const held = obj(read!['document'], `${what}: the document the hub holds`);
    const text = JSON.stringify(reply);
    if (GPU_REFUSALS.test(text)) inconclusive(`${what}: the export found no GPU for the print pass: ${text.slice(0, 600)}`);
    expect(reply!['outcome'], `${what} is exported: ${text.slice(0, 1500)}`).toBe('exported');
    expect(existsSync(out), `${what}: the export wrote ${out}`).toBe(true);
    const frames = statSync(out).isFile() ? [readFileSync(out)] : readdirSync(out).filter((f) => f.endsWith('.png')).sort().map((f) => readFileSync(join(out, f)));
    expect(frames.length, `${what}: the export wrote one PNG frame`).toBe(1);
    return { held, image: decodePng(frames[0]!) };
  } finally {
    rmSync(join(out, '..'), { recursive: true, force: true });
  }
}

const roleOf = (item: JsonObject): string | undefined => {
  const paint = isObject(item['params']) && isObject(item['params']['paint']) ? item['params']['paint'] : undefined;
  const fill = paint && isObject(paint['fill']) ? paint['fill']['role'] : undefined;
  const stroke = paint && isObject(paint['stroke']) ? paint['stroke']['role'] : undefined;
  return typeof fill === 'string' ? fill : typeof stroke === 'string' ? stroke : undefined;
};

function withItems(film: JsonObject, items: JsonObject[]): JsonObject {
  const kept = new Set(items.map((i) => String(i['id'])));
  const channels = Object.fromEntries(Object.entries(isObject(film['channels']) ? film['channels'] : {}).filter(([, c]) =>
    kept.has((isObject(c) ? String(c['target']) : '').split('/')[1] ?? '')));
  return { ...film, items: Object.fromEntries(items.map((i) => [String(i['id']), i])), channels };
}

const masked = (item: JsonObject): JsonObject => JSON.parse(JSON.stringify(item).replace(/"role":"[^"]*"/g, '"role":"mask"')) as JsonObject;

function inkMask(film: JsonObject, items: JsonObject[], separated: Set<string>): JsonObject {
  return withItems(film, items.filter((i) => roleOf(i) === undefined || separated.has(roleOf(i)!)).map(masked));
}

function overMask(film: JsonObject, items: JsonObject[], separated: Set<string>): JsonObject {
  const firstInk = items.filter((i) => separated.has(roleOf(i) ?? '')).map((i) => String(i['order'])).sort()[0] ?? '~';
  return withItems(film, items.filter((i) => roleOf(i) === undefined || (!separated.has(roleOf(i)!) && String(i['order']) > firstInk)).map(masked));
}

function overInk(ink: Image, over: Image): Uint8Array {
  const marked = (img: Image, x: number, y: number): boolean => Math.min(...pixel(img, x, y)) < 250;
  const both = new Uint8Array(ink.width * ink.height);
  for (let y = 0; y < ink.height; y++) for (let x = 0; x < ink.width; x++) both[y * ink.width + x] = marked(ink, x, y) && marked(over, x, y) ? 1 : 0;
  const inside = new Uint8Array(both.length);
  for (let y = EDGE; y < ink.height - EDGE; y++) for (let x = EDGE; x < ink.width - EDGE; x++) {
    let all = 1;
    for (let dy = -EDGE; dy <= EDGE && all; dy++) for (let dx = -EDGE; dx <= EDGE && all; dx++) all = both[(y + dy) * ink.width + x + dx]!;
    inside[y * ink.width + x] = all;
  }
  return inside;
}

function psnrY(a: Image, b: Image, region: Uint8Array): { db: number; count: number; worst: string[] } {
  let sse = 0; let count = 0;
  const diffs: [number, number, number][] = [];
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
    if (!region[y * a.width + x]) continue;
    const d = lumaOf(...pixel(a, x, y)) - lumaOf(...pixel(b, x, y));
    sse += d * d; count++;
    if (Math.abs(d) > 1) diffs.push([Math.abs(d), x, y]);
  }
  const worst = diffs.sort((p, q) => q[0] - p[0]).slice(0, 4).map(([, x, y]) => `(${x}, ${y}) exported ${hex(pixel(a, x, y))}, canvas ${hex(pixel(b, x, y))}`);
  const mse = count ? sse / count : 0;
  return { db: mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse), count, worst };
}

describe(`#5754.21fde2cb an export draws print@1's shared test scene dressed by the print look as the canvas's film2d does`, () => {
  it(`#5754.21fde2cb each print@1 look's exported frame 30 at 30 fps of the shared scene matches film2d's frame of the document the hub holds within the export's standard floor where a shape in an unseparated role lies over an ink`, () => {
    const looks = packLooks();
    const ids = Object.keys(looks);
    expect(ids.length, 'print@1 has its fourteen looks').toBe(14);
    const film = obj(obj(readJson(SCENE), 'the scene')['2d'], 'the scene\'s 2D film');
    const items = Object.values(obj(film['items'], 'the 2D film\'s items')).map((v, i) => obj(v, `items[${i}]`));
    const separatedOf = (id: string): Set<string> => new Set(arr(obj(looks[id], id)['separations'], `${id}.separations`).map((s, i) => str(obj(s, `${id}.separations[${i}]`)['role'], `${id}.separations[${i}].role`)));
    const keyOf = (id: string): string => [...separatedOf(id)].sort().join(',');
    const sets = new Map(ids.map((id) => [keyOf(id), separatedOf(id)]));

    const exported = ids.map((id) => {
      const evidence = dir();
      return heldAndExported(show(), evidence, namingLook(evidence, film, id.replace(/\W/g, '_'), looks[id]!), `the export of look ${id}'s frame ${FRAME}`);
    });

    const at = { fps: FPS, from: FRAME, frames: 1, capture: [FRAME] };
    const MASK = flatLook('mask-5754', { ground: '#ffffff', mask: '#000000' });
    const calls = [
      ...ids.map((id, k) => film2d(exported[k]!.held, id, { packs: PACKS, ...at })),
      ...[...sets.values()].flatMap((separated) => [film2d(inkMask(film, items, separated), MASK, at), film2d(overMask(film, items, separated), MASK, at)]),
    ];
    const out = dir();
    const replies = runGpu(gpu(), out, calls);
    const canvasFrame = (k: number, what: string): Image => {
      const reply = replies[k]!;
      if (reply['code'] === 'unsupported_platform') inconclusive(`${what}: deep-gpu reports unsupported_platform`);
      return readFinal(out, frameAt(reply, FRAME, what), what);
    };
    const regions = new Map<string, Uint8Array>();
    [...sets.keys()].forEach((key, k) => {
      const n = ids.length + 2 * k;
      regions.set(key, overInk(canvasFrame(n, `the ink mask ${key}`), canvasFrame(n + 1, `the over mask ${key}`)));
    });

    const problems: string[] = [];
    ids.forEach((id, k) => {
      const canvas = canvasFrame(k, `the canvas's film2d frame of look ${id}`);
      const { image } = exported[k]!;
      expect([image.width, image.height], `look ${id}: the exported frame is the canvas frame's size`).toEqual([canvas.width, canvas.height]);
      const { db, count, worst } = psnrY(image, canvas, regions.get(keyOf(id))!);
      if (count < LEAST_COMPARED) problems.push(`look ${id}: only ${count} pixels lie where a shape in an unseparated role is over an ink, not at least ${LEAST_COMPARED}`);
      else if (db < STANDARD_FLOOR_DB) problems.push(`look ${id}: over the ${count} pixels where a shape in an unseparated role lies over an ink the export reads PSNR-Y ${db.toFixed(2)} dB against the canvas's film2d frame, under the export's ${STANDARD_FLOOR_DB} dB floor: ${worst.join(', ')}`);
    });
    none(problems, `#5754.21fde2cb the exported frames against the canvas's`);
  });
});
