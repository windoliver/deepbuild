import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import { expect } from 'vitest';
import { jpeg, PIC_H, PIC_W, picture, pngRgb, put, REPO, sha256 } from '../1486/helpers.ts';

export { judgeLimit, machine, percentile } from '../1486/helpers.ts';
export { REPO };

export const AC = {
  1: 'AC1 #4454.7198374d',
  2: 'AC2 #4454.33828eb2',
  3: 'AC3 #4454.d6fce886',
  4: 'AC4 #4454.1caf73dc',
} as const;

export const WORK = join(REPO, 'target', 'acceptance-4454');
const PROBE = join(REPO, 'tests', 'acceptance', '4454', 'probe');
const CARGO_ENV: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_RELEASE_DEBUG: '0' };
const tail = (text: string | null | undefined, n = 3000): string => String(text ?? '').slice(-n);

function git(...args: string[]): string {
  const r = spawnSync('git', ['-C', REPO, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) expect.fail(`BLOCKED: git ${args.join(' ')} exited ${r.status}: ${tail(r.stderr)}`);
  return r.stdout;
}

export function mergeBase(): string {
  return git('merge-base', 'HEAD', 'origin/main').trim();
}

function layMergeBase(commit: string): string {
  const root = join(WORK, `base-${commit.slice(0, 12)}`);
  if (existsSync(join(root, '.laid'))) return root;
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  const paths = ['Cargo.lock', 'crates/deep-images', 'crates/deep-canvas', 'packages/contracts/canvas-schemas'];
  const archive = spawnSync('git', ['-C', REPO, 'archive', '--format=tar', commit, '--', ...paths], { maxBuffer: 1 << 30 });
  if (archive.status !== 0) expect.fail(`BLOCKED: git archive ${commit} exited ${archive.status}: ${tail(String(archive.stderr))}`);
  const untar = spawnSync('tar', ['-x', '-C', root], { input: archive.stdout });
  if (untar.status !== 0) expect.fail(`BLOCKED: the merge base's files can't be unpacked: ${tail(String(untar.stderr))}`);
  writeFileSync(join(root, '.laid'), commit);
  return root;
}

function buildProbe(checkout: string, side: string): string {
  const copy = join(WORK, `probe-${side}`);
  mkdirSync(join(copy, 'src'), { recursive: true });
  const manifest = readFileSync(join(PROBE, 'Cargo.toml'), 'utf8').replace('path = "../../../../crates/deep-images"', `path = ${JSON.stringify(join(checkout, 'crates', 'deep-images'))}`);
  writeFileSync(join(copy, 'Cargo.toml'), manifest);
  copyFileSync(join(PROBE, 'src', 'main.rs'), join(copy, 'src', 'main.rs'));
  copyFileSync(join(checkout, 'Cargo.lock'), join(copy, 'Cargo.lock'));
  const args = ['build', '--release', '--quiet', '--manifest-path', join(copy, 'Cargo.toml'), '--target-dir', join(WORK, 'build')];
  const r = spawnSync('cargo', args, { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 3_600_000 });
  if (r.error) expect.fail(`BLOCKED: cargo ${args.join(' ')} did not run: ${r.error.message}`);
  if (r.status !== 0) expect.fail(`BLOCKED: the probe does not build against the ${side}'s deep-images (cargo exited ${r.status}):\n${tail(r.stderr)}`);
  const binary = join(WORK, `acceptance-4454-probe-${side}`);
  copyFileSync(join(WORK, 'build', 'release', 'acceptance-4454-probe'), binary);
  return binary;
}

const probes = new Map<string, string>();
export function changeProbe(): string {
  if (!probes.has('change')) probes.set('change', buildProbe(REPO, 'change'));
  return probes.get('change')!;
}
export function mergeBaseProbe(): string {
  if (!probes.has('base')) probes.set('base', buildProbe(layMergeBase(mergeBase()), 'base'));
  return probes.get('base')!;
}

export type Report = Record<string, unknown>;
export function probe(binary: string, ...args: (string | number)[]): Report {
  const shown = `${binary.split('/').at(-1)} ${args.join(' ')}`;
  const r = spawnSync(binary, args.map(String), { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 3_600_000 });
  let report: Report | null = null;
  try {
    report = JSON.parse(r.stdout.trim().split('\n').at(-1) ?? '') as Report;
  } catch {
    report = null;
  }
  if (report && typeof report['blocked'] === 'string') return report;
  if (r.error) expect.fail(`BLOCKED: ${shown} did not run: ${r.error.message}`);
  if (r.status !== 0 || !report) expect.fail(`BLOCKED: ${shown} exited ${r.status ?? r.signal} with no report: ${tail(r.stderr) || tail(r.stdout)}`);
  return report;
}

export function unblocked(report: Report, what: string): Report {
  expect(report['blocked'], `${what}: ${String(report['blocked'])}`).toBeUndefined();
  return report;
}

export interface Pictures { list: string; store: string; count: number }

export function gridPictures(count = 1000): Pictures {
  const store = join(WORK, 'pictures');
  const list = join(WORK, `pictures-${count}.txt`);
  if (existsSync(list)) {
    const names = readFileSync(list, 'utf8').split('\n').filter(Boolean);
    if (names.length === count && names.every((name) => existsSync(join(store, name)) && sha256(readFileSync(join(store, name))) === name)) return { list, store, count };
  }
  mkdirSync(store, { recursive: true });
  const names = Array.from({ length: count }, (_, n) => {
    const p = picture(n);
    return put(store, n % 2 === 0 ? jpeg(PIC_W, PIC_H, p.rgb) : pngRgb(PIC_W, PIC_H, p.rgb));
  });
  writeFileSync(list, `${names.join('\n')}\n`);
  return { list, store, count };
}

export function pictureList(name: string, files: Buffer[]): Pictures {
  const store = join(WORK, `fixtures-${name}`);
  rmSync(store, { recursive: true, force: true });
  const names = files.map((bytes) => put(store, bytes));
  const list = join(WORK, `fixtures-${name}.txt`);
  writeFileSync(list, `${names.join('\n')}\n`);
  return { list, store, count: names.length };
}

export interface LevelRow { picture: number; level: number; size: [number, number]; sha256: string; file: string }

export function levels(binary: string, pictures: Pictures, out: string, planted?: string): LevelRow[] | string {
  const report = probe(binary, 'levels', pictures.list, pictures.store, out, 0, pictures.count, ...(planted ? [planted] : []));
  if (typeof report['blocked'] === 'string') return report['blocked'];
  return report['levels'] as LevelRow[];
}

export async function levelsAsync(binary: string, pictures: Pictures, out: string, from: number, count: number): Promise<LevelRow[]> {
  const args = ['levels', pictures.list, pictures.store, out, from, count].map(String);
  const shown = `${binary.split('/').at(-1)} ${args.join(' ')}`;
  const { status, stdout, stderr } = await new Promise<{ status: number | null; stdout: string; stderr: string }>((done) => {
    const child = spawn(binary, args, { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', (b: Buffer) => { out += b.toString('utf8'); });
    child.stderr.on('data', (b: Buffer) => { err += b.toString('utf8'); });
    child.on('error', (e) => done({ status: null, stdout: out, stderr: `${err}${e.message}` }));
    child.on('close', (code) => done({ status: code, stdout: out, stderr: err }));
  });
  let report: Report | null = null;
  try {
    report = JSON.parse(stdout.trim().split('\n').at(-1) ?? '') as Report;
  } catch {
    report = null;
  }
  if (report && typeof report['blocked'] === 'string') expect.fail(`BLOCKED: ${shown}: ${report['blocked']}`);
  if (status !== 0 || !report) expect.fail(`BLOCKED: ${shown} exited ${status} with no report: ${tail(stderr) || tail(stdout)}`);
  return report['levels'] as LevelRow[];
}

export interface Drift { compared: number; exact: number; worst: number; problems: string[] }

export function driftFromMergeBase(base: LevelRow[], change: LevelRow[]): Drift {
  const problems: string[] = [];
  let exact = 0, worst = 0;
  const theirs = new Map(change.map((row) => [`${row.picture}/${row.level}`, row]));
  for (const want of base) {
    const name = `picture ${want.picture} level ${want.level}`;
    const got = theirs.get(`${want.picture}/${want.level}`);
    if (!got) { problems.push(`${name}: not made`); continue; }
    if (got.size[0] !== want.size[0] || got.size[1] !== want.size[1]) { problems.push(`${name}: ${got.size.join(' × ')}, the merge base's is ${want.size.join(' × ')}`); continue; }
    const a = readFileSync(want.file), b = readFileSync(got.file);
    if (a.length !== b.length) { problems.push(`${name}: ${b.length} bytes, the merge base's ${a.length}`); continue; }
    let far = 0, here = 0;
    for (let i = 0; i < a.length; i++) {
      const d = Math.abs(a[i]! - b[i]!);
      if (d > here) here = d;
      if (d > 1) far++;
    }
    worst = Math.max(worst, here);
    if (far) problems.push(`${name}: ${far} channel values more than 1 LSB from the merge base's (up to ${here})`);
    if (here === 0) {
      exact++;
      if (got.sha256 !== want.sha256) problems.push(`${name}: byte-exact pixels, but Level::sha256 ${got.sha256} where the merge base's is ${want.sha256}`);
    }
  }
  return { compared: base.length, exact, worst, problems };
}

export function loadNow(): number {
  return loadavg()[0]!;
}

function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(body.length);
  const typed = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  const end = Buffer.alloc(4);
  end.writeUInt32BE(crc32(typed));
  return Buffer.concat([head, typed, end]);
}

export function withGama(png: Buffer, gamma: number): Buffer {
  const body = Buffer.alloc(4);
  body.writeUInt32BE(Math.round(gamma * 100_000));
  const afterIhdr = 8 + 12 + 13;
  return Buffer.concat([png.subarray(0, afterIhdr), chunk('gAMA', body), png.subarray(afterIhdr)]);
}

export function gradient(width: number, height: number): Uint8Array {
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 3;
      rgb[o] = Math.round((x / (width - 1)) * 255);
      rgb[o + 1] = Math.round((y / (height - 1)) * 255);
      rgb[o + 2] = Math.round(((x + y) / (width + height - 2)) * 255);
    }
  }
  return rgb;
}

export function checker(width: number, height: number): Uint8Array {
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rgb.fill((x + y) & 1 ? 255 : 0, (y * width + x) * 3, (y * width + x) * 3 + 3);
  return rgb;
}

export function linearMeanOfBlackAndWhite(): number {
  const encode = (l: number): number => (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);
  return Math.round(encode(0.5) * 255);
}

export function gammaProblems(rows: LevelRow[]): string[] {
  const problems: string[] = [];
  for (const tagged of rows.filter((row) => row.picture === 1)) {
    const plain = rows.find((row) => row.picture === 0 && row.level === tagged.level);
    if (!plain) { problems.push(`level ${tagged.level}: the untagged PNG has none`); continue; }
    const a = readFileSync(plain.file), b = readFileSync(tagged.file);
    let worst = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) worst = Math.max(worst, Math.abs(a[i]! - b[i]!));
    if (a.length !== b.length || worst > 1) problems.push(`gAMA applied: level ${tagged.level} of the PNG tagged gAMA 1.0 is up to ${worst} codes from the same PNG untagged`);
  }
  return problems;
}

export function linearLightProblems(rows: LevelRow[]): string[] {
  const want = linearMeanOfBlackAndWhite();
  const problems: string[] = [];
  for (const row of rows.filter((r) => r.level >= 1)) {
    const px = readFileSync(row.file);
    let worst = 0;
    for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(px[i + c]! - want));
    if (worst > 1) problems.push(`linear light skipped: level ${row.level} of the black and white checker is up to ${worst} codes from ${want}, the sRGB code of their mean in linear light`);
  }
  return problems;
}

export function scratchUnder(name: string): string {
  const dir = join(WORK, 'scratch', `${name}-${process.pid}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}
