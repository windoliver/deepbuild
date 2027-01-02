import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, expect } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };
type Rgb = [number, number, number];
interface Picture { width: number; height: number; channels: number; bytes: Uint8Array }

export type Kind = 'wipe' | 'push' | 'zoom_through';
export type Progress = 'in_cubic' | 'out_cubic';

export const TIMEOUT = 3_600_000;
export const CUT_FRAME = 120;

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const BINARY = process.platform === 'win32' ? 'deep-show.exe' : 'deep-show';
const BUILD = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
const FRAME_FLICKS = 705_600_000 / 60;
const WIDTH = 320;
const HEIGHT = 180;
const DOC = '01JB142D000000000000000001';
const SHELL = { pid: 3002, start: 3_000 };
const OUTGOING_FRAME = 30;
const INCOMING_FRAME = 210;
const SAMPLED_FRAMES = Array.from({ length: 61 }, (_, k) => CUT_FRAME - 30 + k);

export function useShow(): { bin: () => string; evidence: () => string } {
  let dir = '';
  let error = 'deep-show is not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-142-ac5a-'));
    const run = spawnSync('cargo', BUILD, {
      cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' },
    });
    error = run.error?.message ?? (run.status === 0 ? '' : run.stderr.slice(-4000));
    if (error === '') copyFileSync(join(TARGET, 'debug', BINARY), join(dir, BINARY));
  }, TIMEOUT);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  return {
    bin: () => {
      expect(error, `cargo ${BUILD.join(' ')}`).toBe('');
      return join(dir, BINARY);
    },
    evidence: () => mkdtempSync(join(dir, 'evidence-')),
  };
}

function page(id: string, left: number, role: string): JsonObject {
  return { id, kind: 'rect@1', name: `Page ${id}`, order: `b${id}`, params: { box: [left, 0, WIDTH, HEIGHT], paint: { fill: { role } } }, at: { pos: [0, 0, 0] } };
}

function shotOf(left: number, start: string, end: string): JsonObject {
  return { start, end, camera: 'cam', move: 'hold', target: [left + WIDTH / 2, HEIGHT / 2, 0], view_width: WIDTH };
}

function revealAlignedFilm(kind: Kind, progress: Progress): JsonObject {
  return {
    format: 1, profile: 'film', title: 'Reveal on the cut',
    description: 'Two plain pages joined by one transition aligned on its reveal.',
    size: [WIDTH, HEIGHT], camera: 'cam', transport: { span: '4s', frame_rate: '60/1' },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [WIDTH / 2, HEIGHT / 2, 0], view_width: WIDTH } },
      light: page('light', 0, 'ground'),
      dark: page('dark', 4000, 'ink'),
    },
    shots: { first: shotOf(0, '0s', '2s'), second: shotOf(4000, '2s', '4s') },
    transitions: { joined: { from: 'first', to: 'second', kind, span: '1s', align: 'reveal', progress } },
  };
}

function picturesOf(bin: string, evidence: string, film: JsonObject, frames: readonly number[]): Picture[] {
  const scenario = {
    evidence, sessions: {},
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3001, ppid: 1, start: 110 }, { ...SHELL, ppid: 3001 }],
    panels: { main: { rect: [0, 0, 1920, 1080] } },
    docs: { [DOC]: { panel: 'main' } },
    calls: [
      { call: 'deep show', peer: SHELL, doc: DOC, document: film, include: ['issues'] },
      ...frames.map((frame) => ({ call: 'eval', doc: DOC, t: frame * FRAME_FLICKS, pixels: true })),
    ],
  };
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT });
  expect(run.status, `deep-show run exits 0: ${run.error?.message ?? ''} ${run.stdout.slice(0, 1500)} ${run.stderr.slice(-1500)}`).toBe(0);
  const answer = JSON.parse(run.stdout) as { ok: boolean; replies: JsonObject[] };
  expect(answer.ok, `deep-show run takes the scenario: ${run.stdout.slice(0, 1500)}`).toBe(true);
  const [presented, ...evaluated] = answer.replies;
  expect(presented?.['outcome'], `the film is presented: ${JSON.stringify(presented)?.slice(0, 1500)}`).toBe('presented');
  expect(evaluated.length, 'one reply a frame').toBe(frames.length);
  return evaluated.map((reply, k) => {
    const sha = (reply['snapshots'] as { sha256: string }[] | undefined)?.[0]?.sha256;
    expect(sha, `frame ${frames[k]} is drawn: ${JSON.stringify(reply).slice(0, 1500)}`).toBeTypeOf('string');
    const file = join(evidence, sha!.slice(0, 2), sha!.slice(2));
    expect(existsSync(file), `frame ${frames[k]}'s picture is in the evidence store`).toBe(true);
    return decodePng(readFileSync(file));
  });
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodePng(file: Buffer): Picture {
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  const color = file[25]!;
  expect([file[24], color === 2 || color === 6, file[28]], 'the PNG is 8-bit RGB or RGBA with no interlace').toEqual([8, true, 0]);
  const packed: Buffer[] = [];
  for (let at = 8; at < file.length; at += 12 + file.readUInt32BE(at)) {
    if (file.toString('latin1', at + 4, at + 8) === 'IDAT') packed.push(file.subarray(at + 8, at + 8 + file.readUInt32BE(at)));
  }
  const raw = inflateSync(Buffer.concat(packed));
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  const bytes = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? bytes[y * stride + i - channels]! : 0;
      const up = y > 0 ? bytes[(y - 1) * stride + i]! : 0;
      const corner = y > 0 && i >= channels ? bytes[(y - 1) * stride + i - channels]! : 0;
      const predicted = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter]!;
      bytes[y * stride + i] = raw[y * (stride + 1) + 1 + i]! + predicted;
    }
  }
  return { width, height, channels, bytes };
}

function meanColor(picture: Picture): Rgb {
  const sum: Rgb = [0, 0, 0];
  for (let i = 0; i < picture.bytes.length; i += picture.channels) {
    for (const c of [0, 1, 2] as const) sum[c] += picture.bytes[i + c]!;
  }
  const pixels = picture.width * picture.height;
  return [sum[0] / pixels, sum[1] / pixels, sum[2] / pixels];
}

function incomingShare(mixed: Rgb, outgoing: Rgb, incoming: Rgb): number {
  const along = ([0, 1, 2] as const).map((c) => (mixed[c] - outgoing[c]) * (incoming[c] - outgoing[c]));
  const whole = ([0, 1, 2] as const).map((c) => (incoming[c] - outgoing[c]) ** 2);
  return along.reduce((a, b) => a + b) / whole.reduce((a, b) => a + b);
}

export function firstFrameCovering(bin: string, evidence: string, kind: Kind, progress: Progress, share: number): number | null {
  const pictures = picturesOf(bin, evidence, revealAlignedFilm(kind, progress), [OUTGOING_FRAME, INCOMING_FRAME, ...SAMPLED_FRAMES]);
  const [outgoing, incoming, ...mixed] = pictures.map(meanColor);
  expect(Math.abs(outgoing![0] - incoming![0]), 'the two pages draw apart').toBeGreaterThan(100);
  const found = mixed.findIndex((color) => incomingShare(color, outgoing!, incoming!) >= share);
  return found === -1 ? null : SAMPLED_FRAMES[found]!;
}
