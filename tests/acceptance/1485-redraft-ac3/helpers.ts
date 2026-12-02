import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { afterAll, beforeAll, expect } from 'vitest';

export type Rgb = [number, number, number];

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Buffer): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(body.length);
  const typed = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(typed));
  return Buffer.concat([head, typed, tail]);
}

export function flatPng(width: number, height: number, rgb: Rgb): Buffer {
  const stride = 1 + width * 4;
  const row = Buffer.alloc(stride);
  for (let x = 0; x < width; x++) row.set([rgb[0], rgb[1], rgb[2], 255], 1 + x * 4);
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) row.copy(raw, y * stride);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function scratch(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), `deep-1485-redraft-ac3-${prefix}-`));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function putEvidence(store: string, bytes: Uint8Array): string {
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(store, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(store, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

export function useApp(): () => string {
  let dir = '';
  let error = 'not built here';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1485-redraft-ac3-bin-'));
    const env = {
      ...process.env,
      CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
      CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    };
    const r = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-app', '--features', 'canvas-fixture', '--bin', 'deep-app'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) {
      const said = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading|Finished/.test(l));
      error = `cargo build of deep-app with canvas-fixture failed:\n${said.join('\n').slice(0, 4000)}`;
    } else {
      error = '';
      copyFileSync(join(resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target'), 'release', 'deep-app'), join(dir, 'deep-app'));
    }
  }, 7_200_000);
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  return () => {
    expect(error, 'it builds: cargo build --locked --release -p deep-app --features canvas-fixture --bin deep-app').toBe('');
    return join(dir, 'deep-app');
  };
}

export interface Frame {
  frame: number;
  at_ms: number;
  cpu_ms: number;
  pictures: string[];
}

export interface Report {
  frames: Frame[];
  handed: { rev: number; frame: number }[];
}

export function runCanvas(bin: string, scenarioFile: string, plant: string | undefined): Report {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env['DEEP_CANVAS_PLANT'];
  if (plant) env['DEEP_CANVAS_PLANT'] = plant;
  const run = spawnSync(bin, ['--canvas', scenarioFile], {
    cwd: REPO,
    env,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    timeout: 600_000,
    killSignal: 'SIGKILL',
  });
  if (run.error) throw Error(`deep-app --canvas: ${run.error.message}`);
  if (run.status !== 0) throw Error(`deep-app --canvas exited ${run.status}:\n${(run.stderr ?? '').slice(-4000)}`);
  const line = run.stdout.split('\n').find((l) => l.startsWith('{') && l.includes('"canvas"'));
  if (!line) throw Error(`deep-app --canvas printed no report:\n${run.stdout.slice(-2000)}\n${(run.stderr ?? '').slice(-2000)}`);
  return JSON.parse(line) as Report;
}

export function p99(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.99 * sorted.length) - 1)] ?? Number.NaN;
}
