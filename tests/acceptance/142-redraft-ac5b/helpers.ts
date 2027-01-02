import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Rgb = [number, number, number];
export interface Image { width: number; height: number; channels: number; bytes: Uint8Array }

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const BUILD = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
const MAX_OUTPUT = 1024 * 1024 * 1024;
export const TIMEOUT = 3_600_000;

const FLICKS = 705_600_000;
export const FRAMES_A_SECOND = 30;
const FRAME = FLICKS / FRAMES_A_SECOND;
const SIZE: [number, number] = [320, 180];
const DOC = '01JB142D000000000000000001';

export function useShow(): { bin: () => string; evidence: () => string } {
  let dir = '';
  let error = 'not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-142-ac5b-'));
    const build = spawnSync('cargo', BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: MAX_OUTPUT });
    error = build.status === 0 ? '' : `${build.error?.message ?? ''}${(build.stderr ?? '').slice(-4000)}`;
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-show'), join(dir, 'deep-show'));
  }, TIMEOUT);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  return {
    bin: () => { expect(error, `cargo ${BUILD.join(' ')}`).toBe(''); return join(dir, 'deep-show'); },
    evidence: () => mkdtempSync(join(dir, 'evidence-')),
  };
}

function world(id: string, x: number, role: string): JsonObject {
  return { id, kind: 'rect@1', name: `The ${id}`, order: `b${id}`, params: { box: [x - 2000, -2000, 4000, 4000], paint: { fill: { role } } }, at: { pos: [0, 0, 0] } };
}

export function revealAlignedFilm(kind: string, fields: JsonObject): JsonObject {
  const shot = (start: string, end: string, x: number): JsonObject => ({ start, end, camera: 'cam', move: 'hold', target: [x, 90, 0], view_width: SIZE[0] });
  return {
    format: 1, profile: 'film', title: `A reveal-aligned ${kind}`, description: `Two flat worlds joined by a ${kind} whose reveal lands on the cut.`,
    size: SIZE, camera: 'cam', transport: { span: '4s', frame_rate: `${FRAMES_A_SECOND}/1` },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [160, 90, 0], view_width: SIZE[0] } },
      outgoing: world('outgoing', 160, 'accent'),
      incoming: world('incoming', 10160, 'ink'),
    },
    shots: { first: shot('0s', '2s', 160), second: shot('2s', '4s', 10160) },
    transitions: { join: { from: 'first', to: 'second', kind, [kind]: fields, span: '1s', align: 'reveal', progress: 'in_quad' } },
  };
}

export function drawFrames(bin: string, evidence: string, document: JsonObject, frames: readonly number[]): Image[] {
  const scenario: JsonObject = {
    evidence, sessions: {},
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3001, ppid: 1, start: 110 }, { pid: 3002, ppid: 3001, start: 3000 }],
    panels: { main: { rect: [0, 0, 1920, 1080] } },
    docs: { [DOC]: { panel: 'main' } },
    calls: [
      { call: 'deep show', peer: { pid: 3002, start: 3000 }, doc: DOC, document, include: ['issues'] },
      ...frames.map((k): JsonObject => ({ call: 'eval', doc: DOC, t: k * FRAME, pixels: true })),
    ],
  };
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: MAX_OUTPUT, timeout: TIMEOUT });
  expect(run.status, `deep-show run exits 0: ${run.stderr}`).toBe(0);
  const answer = JSON.parse(run.stdout) as { ok: boolean; replies: JsonObject[] };
  expect(answer.ok, `deep-show run accepts the scenario: ${run.stdout.slice(0, 1500)}`).toBe(true);
  const [shown, ...drawn] = answer.replies;
  expect(shown?.['outcome'], `the film is presented: ${JSON.stringify(shown)}`).toBe('presented');
  expect(drawn.length, 'one reply a frame').toBe(frames.length);
  return drawn.map((reply, i) => {
    const sha = (reply['snapshots'] as { sha256: string }[] | undefined)?.[0]?.sha256;
    expect(sha, `frame ${frames[i]} is drawn: ${JSON.stringify(reply).slice(0, 1500)}`).toMatch(/^[0-9a-f]{64}$/);
    return decodePng(readFileSync(join(evidence, sha!.slice(0, 2), sha!.slice(2))));
  });
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodePng(file: Buffer): Image {
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  const color = file[25]!;
  expect([file[24], color === 2 || color === 6, file[28]], 'the snapshot is an 8-bit RGB or RGBA PNG with no interlace').toEqual([8, true, 0]);
  const channels = color === 6 ? 4 : 3;
  const data: Buffer[] = [];
  for (let p = 8; p < file.length; p += 12 + file.readUInt32BE(p)) {
    if (file.toString('latin1', p + 4, p + 8) === 'IDAT') data.push(file.subarray(p + 8, p + 8 + file.readUInt32BE(p)));
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const bytes = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const at = y * stride + i;
      const left = i >= channels ? bytes[at - channels]! : 0;
      const up = y > 0 ? bytes[at - stride]! : 0;
      const corner = y > 0 && i >= channels ? bytes[at - stride - channels]! : 0;
      const predicted = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter]!;
      bytes[at] = raw[y * (stride + 1) + 1 + i]! + predicted;
    }
  }
  return { width, height, channels, bytes };
}

export const cornerColor = (image: Image): Rgb => [image.bytes[0]!, image.bytes[1]!, image.bytes[2]!];

export function incomingShare(image: Image, outgoing: Rgb, incoming: Rgb): number {
  const axis = incoming.map((v, c) => v - outgoing[c]!);
  const length = axis.reduce((sum, v) => sum + v * v, 0);
  let total = 0;
  for (let at = 0; at < image.bytes.length; at += image.channels) {
    for (let c = 0; c < 3; c++) total += ((image.bytes[at + c]! - outgoing[c]!) * axis[c]!) / length;
  }
  return total / (image.width * image.height);
}
