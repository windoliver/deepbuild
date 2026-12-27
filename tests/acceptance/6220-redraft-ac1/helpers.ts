import { inflateSync } from 'node:zlib';
import { expect } from 'vitest';
import { FLICKS, blocked, exportOnce, webReceiptOf, type JsonObject, type Played } from '../172/helpers.ts';

export const AC = '#6220.4236b23d';
export const TIMEOUT = 3_600_000;
export const WIDTH = 320;
export const OWN_X = 20;
export const FIRST_KEY_X = 120;
export const LAST_KEY_X = 240;
export const CLIP_SECONDS = 1;
export const ONE_FLICK_SECONDS = 1 / FLICKS;
const ENDED_WITHIN_MS = 30_000;

const docId = (k: number): string => `01JB6220D${String(k).padStart(17, '0')}`;
export const DOCS = { oneSecond: docId(1), twoSeconds: docId(2) } as const;

export function slidingBoxPiece(id: string, span: string): JsonObject {
  return {
    format: 1, id, profile: 'film', title: `A box slid by a 1 s clip in a piece of ${span}`, description: 'A box whose own place is left of every key of the clip that slides it.',
    size: [WIDTH, 180], camera: 'cam', transport: { span, frame_rate: [60, 1] },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [160, 90, 0], view_width: WIDTH } },
      back: { id: 'back', kind: 'rect@1', name: 'Back', order: 'a1', role: 'decoration', params: { box: [0, 0, WIDTH, 180], paint: { fill: { role: 'ground' } } }, at: { pos: [0, 0, 0] } },
      box: { id: 'box', kind: 'rect@1', name: 'Box', order: 'a2', role: 'part', params: { box: [0, 60, 40, 60], paint: { fill: { role: 'accent' } } }, at: { pos: [OWN_X, 0, 0] } },
    },
    clips: {
      slide: {
        slots: { target: { type: 'rect@1', required: true } },
        span: `${CLIP_SECONDS}s`,
        channels: {
          x: { target: 'slot:target/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: FIRST_KEY_X, interp: 'linear' }, k1: { t: `${CLIP_SECONDS}s`, value: LAST_KEY_X, interp: 'linear' } } },
        },
      },
    },
    placements: { p: { clip: 'slide', slots: { target: 'box' }, start: '0s' } },
  };
}

export function exportedToWeb(bin: string, evidence: string, doc: JsonObject, out: string, what: string): void {
  webReceiptOf(exportOnce(bin, evidence, doc, out, what), what);
}

const PLAYER = `const player = document.querySelector('deep-player'); const canvas = player.querySelector('canvas');`;

export async function durationOf(p: Played): Promise<number> {
  return p.tab.evaluate<number>(`(() => { ${PLAYER} return player.duration; })()`);
}

export async function canvasAtEnded(p: Played, what: string): Promise<Buffer> {
  const url = await p.tab.evaluate<string | null>(`(async () => { ${PLAYER}
    return new Promise((resolve) => {
      const late = setTimeout(() => resolve(null), ${ENDED_WITHIN_MS});
      player.addEventListener('ended', () => { clearTimeout(late); resolve(canvas.toDataURL('image/png')); }, { once: true });
      player.currentTime = 0;
      player.play();
    }); })()`, ENDED_WITHIN_MS + 30_000, true);
  if (url === null) return expect.fail(`${what}: the player fires no ended event within ${ENDED_WITHIN_MS} ms of play() from 0`);
  return pngOfDataUrl(url);
}

export async function canvasAfterSeek(p: Played, seconds: string): Promise<Buffer> {
  return pngOfDataUrl(await p.tab.evaluate<string>(`(() => { ${PLAYER} player.currentTime = ${seconds}; return canvas.toDataURL('image/png'); })()`));
}

const pngOfDataUrl = (url: string): Buffer => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export interface Picture { width: number; height: number; rgb: (x: number, y: number) => [number, number, number] }

export function pictureOf(png: Buffer, what: string): Picture {
  expect(png.subarray(0, 8).equals(PNG_SIGNATURE), `${what} is a PNG`).toBe(true);
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < png.length) {
    const len = png.readUInt32BE(at); const type = png.toString('latin1', at + 4, at + 8); const body = png.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  expect(depth === 8 && (color === 2 || color === 6) && interlace === 0, `${what}: an 8-bit RGB or RGBA PNG, not interlaced (depth ${depth}, color ${color}, interlace ${interlace})`).toBe(true);
  const per = color === 6 ? 4 : 3; const stride = width * per;
  const raw = inflateSync(Buffer.concat(data));
  const lines: Uint8Array[] = [];
  let previous = new Uint8Array(stride);
  let lit = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= per ? line[i - per]! : 0; const b = previous[i]!; const c = i >= per ? previous[i - per]! : 0;
      line[i] = (line[i]! + (filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : filter === 4 ? paeth(a, b, c) : 0)) & 255;
    }
    for (let x = 0; x < width; x++) if (line[x * per]! + line[x * per + 1]! + line[x * per + 2]! > 0) lit += 1;
    lines.push(line);
    previous = line;
  }
  if (lit === 0) blocked(`${what}: the canvas's PNG (toDataURL in the task of the draw, decoded in node) has no pixel with a colour byte set; this Chrome can't show the player's frame to a test. Unblock: run on a machine whose headless Chrome reads back its WebGPU canvas, such as the Mac`);
  return { width, height, rgb: (x, y) => [lines[y]![x * per]!, lines[y]![x * per + 1]!, lines[y]![x * per + 2]!] };
}

const COLOUR_STEP = 40;

export function boxLeftEdge(picture: Picture, what: string): number {
  const y = Math.floor(picture.height / 2);
  const ground = picture.rgb(1, y);
  for (let x = 2; x < picture.width; x++) {
    if (picture.rgb(x, y).some((v, i) => Math.abs(v - ground[i]!) > COLOUR_STEP)) return x;
  }
  return expect.fail(`${what}: the picture's middle row (y = ${y}) shows no box: every pixel is within ${COLOUR_STEP} of the ground's colour ${JSON.stringify(ground)}`);
}

export const pixelsAcross = (picture: Picture, x: number): number => (x * picture.width) / WIDTH;
export const onePixel = (picture: Picture): number => Math.max(1, picture.width / WIDTH);

export function heldFailures(what: string, edge: number, lastFlickEdge: number, ownEdge: number, within: number): string[] {
  if (Math.abs(edge - ownEdge) <= within) return [`${what}: the box is back at its own place, its left edge at ${edge} px (its own x is ${ownEdge} px), where the last flick shows it at ${lastFlickEdge} px`];
  if (Math.abs(edge - lastFlickEdge) > within) return [`${what}: the box's left edge is at ${edge} px, where the last flick shows it at ${lastFlickEdge} px (its own x is ${ownEdge} px)`];
  return [];
}
