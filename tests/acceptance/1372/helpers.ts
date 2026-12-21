import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, expect, vi } from 'vitest';
import { readPdf, type PdfPage } from './pdf.ts';
import { readSvg, type SvgPage } from './svg.ts';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 7_200_000 });

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const AC = {
  1: 'AC1 #1372.dbc4668b', 2: 'AC2 #1372.36f3bcf6', 3: 'AC3 #1372.d89ac1ef', 4: 'AC4 #1372.430a6e71', 5: 'AC5 #1372.6315fe71',
  6: 'AC6 #1372.7896b684', 7: 'AC7 #1372.c0599422', 8: 'AC8 #1372.cdc1099e', 9: 'AC9 #1372.9fba930e', 10: 'AC10 #1372.bc7f3ac6',
} as const;
export const PLANT_ENV = 'DEEP_1372_PLANT';
export const TIMEOUT = 3_600_000;

const HERE = dirname(fileURLToPath(import.meta.url));
export const SUITE = HERE;
export const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
const TMP = tmpdir();

function redact(text: string): string {
  const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${TMP}`, '<tmp>'], [TMP, '<tmp>'], [homedir(), '~']];
  return swaps.reduce((out, [from, to]) => (from ? out.split(from).join(to) : out), text);
}
export const shown = (v: JsonValue | undefined, limit = 1500): string => redact(JSON.stringify(v)?.slice(0, limit) ?? 'undefined');
export const fmt = (n: number, digits = 3): string => n.toFixed(digits);
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${shown(value)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${shown(value)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${shown(value)}`).toBe(true);
  return value as number;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).map(redact).join('\n  ')}`).toEqual([]);
}
export function attempt<T>(failures: string[], what: string, fn: () => T): T | undefined {
  try { return fn(); } catch (e) { failures.push(`${what}: ${redact((e as Error).message).split('\n')[0]!}`); return undefined; }
}
export function plantedFails(failures: readonly string[], naming: string, plant: string): void {
  expect(failures.length, `with ${PLANT_ENV}=${plant} the judge finds a failure`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(naming)), `with ${PLANT_ENV}=${plant} a failure names ${naming}:\n  ${failures.slice(0, 20).map(redact).join('\n  ')}`).toBe(true);
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${redact(reason)}; this is not a pass`);
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${redact(reason)}; this is not a pass`);
}

const cargoEnv = (): NodeJS.ProcessEnv => ({
  ...process.env,
  PATH: `/opt/homebrew/opt/rustup/bin:${process.env['PATH'] ?? '/usr/bin:/bin'}`,
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
});
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));

function built(dir: string): { path: string; error: string } {
  const supplied = process.env['DEEP_BIN_DIR'];
  if (supplied !== undefined) {
    const path = join(resolve(supplied), SHOW);
    try { accessSync(path, constants.X_OK); return { path, error: '' }; } catch { return { path, error: `DEEP_BIN_DIR holds no ${SHOW} to run` }; }
  }
  const args = ['build', '--locked', '--bin', SHOW];
  const made = spawnSync('cargo', args, { cwd: REPO, env: cargoEnv(), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (made.error) return { path: '', error: `cargo could not run: ${redact(made.error.message)}` };
  if (made.status !== 0) {
    const tail = made.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating/.test(l)).join('\n').slice(-4000);
    return { path: '', error: `cargo ${args.join(' ')} failed:\n${redact(tail)}` };
  }
  const path = join(dir, SHOW);
  copyFileSync(join(targetDir(), 'debug', SHOW), path);
  return { path, error: '' };
}

export interface Show { bin: () => string; folder: () => string }
export function useShow(): Show {
  let dir = '';
  let made: { path: string; error: string } | null = null;
  let folders = 0;
  beforeAll(() => {
    dir = mkdtempSync(join(TMP, 'deep-1372-'));
    made = built(dir);
  });
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return {
    bin: () => {
      expect(made, 'the file built deep-show before its tests').not.toBeNull();
      expect(made!.error, 'deep-show builds').toBe('');
      return made!.path;
    },
    folder: () => { const f = join(dir, `run-${++folders}`); mkdirSync(f); return f; },
  };
}

const ALPHA = { id: 'sess-alpha', thread: 'thread-alpha', name: 'Claude Code: pages', process: { pid: 4100, start: 1_000 } } as const;
const SESSIONS: JsonObject = { [ALPHA.id]: { thread: ALPHA.thread, name: ALPHA.name, process: { ...ALPHA.process } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB1372D', n);
export const claimId = (n: number): string => `claim:${ulid('01JB1372C', n)}`;
export const reqId = (n: number): string => `req:${ulid('01JB1372Q', n)}`;

export interface Claimed { doc: string; check: JsonObject }
export function scenario(evidence: string, docs: readonly string[], calls: JsonObject[], claimed: readonly Claimed[] = []): JsonObject {
  const panelOf = (k: number): string => (k === 0 ? 'main' : `side-${k}`);
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES,
    panels: Object.fromEntries([['main', { rect: [0, 0, 1280, 720] }], ...docs.slice(1).map((_, k) => [panelOf(k + 1), { rect: [0, 720, 640, 360] }])]),
    docs: Object.fromEntries(docs.map((d, k) => [d, { panel: panelOf(k) }])),
    claims: Object.fromEntries(claimed.map((c, k) => [claimId(k + 1), { session: ALPHA.id, deliverables: [c.doc], requirements: [{ id: reqId(k + 1), check: c.check }] }])),
    calls,
  };
}

export function run(bin: string, sc: JsonObject, what: string, plant?: string): JsonObject[] {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env[PLANT_ENV];
  if (plant) env[PLANT_ENV] = plant;
  const label = `${what}${plant ? ` (${PLANT_ENV}=${plant})` : ''}`;
  const ran = spawnSync(bin, ['run'], { cwd: REPO, env, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (ran.error) throw Error(redact(`${label}: ${SHOW} run: ${ran.error.message}`));
  expect(ran.status, `${label}: ${SHOW} run exits 0 (${ran.signal ?? 'no signal'}); stdout: ${redact(ran.stdout.slice(0, 1500))}; stderr: ${redact(ran.stderr.slice(-3000))}`).toBe(0);
  const lines = ran.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${label}: the answer`);
  expect(out['ok'], `${label}: ${SHOW} run answers the scenario: ${shown(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${label}: replies`).map((v, i) => obj(v, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(arr(sc['calls'], 'the calls').length);
  return replies;
}

export const show = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session: ALPHA.id, doc, document, include: ['issues'] });
export const verdict = (claim: number): JsonObject => ({ call: 'verdict', claim: claimId(claim) });

export function raisedBy(reply: JsonObject): JsonObject[] {
  return [...(Array.isArray(reply['notices']) ? reply['notices'] : []), ...(Array.isArray(reply['issues']) ? reply['issues'] : [])].filter(isObject);
}
export function presented(reply: JsonObject, what: string): void {
  const skipped = raisedBy(reply).filter((n) => n['code'] === 'unknown_kind' || n['code'] === 'module_missing');
  expect(skipped.map((n) => shown(n, 300)), `${what}: this build knows every kind the page uses`).toEqual([]);
  const errors = raisedBy(reply).filter((n) => n['severity'] === 'error').map((n) => `${String(n['code'])} at ${String(n['path'])} (${shown(n['actual'], 80)})`);
  expect(reply['outcome'], `${what} is presented, not refused for ${errors.join('; ') || shown(reply, 600)}`).toBe('presented');
}

export interface Row { result: string; issues: JsonObject[]; raw: JsonObject }
export function rowOf(v: JsonObject, claim: number, what: string): Row {
  const rows = Array.isArray(v['requirements']) ? v['requirements'].filter(isObject) : [];
  const raw = rows.find((r) => r['id'] === reqId(claim));
  expect(raw, `${what}: the verdict has a row for its requirement: ${shown(v)}`).toBeDefined();
  return { result: String(raw!['result']), issues: (Array.isArray(raw!['issues']) ? raw!['issues'] : []).filter(isObject), raw: raw! };
}

export function mentions(value: JsonValue | undefined, id: string): boolean {
  if (typeof value === 'string') return value === id || value.split('#')[0] === id;
  if (Array.isArray(value)) return value.some((v) => mentions(v, id));
  return isObject(value) && Object.entries(value).some(([k, v]) => k !== 'why' && k !== 'what' && k !== 'fix' && k !== 'message' && mentions(v, id));
}
export function numbersNamed(value: JsonValue | undefined, name: string): number[] {
  if (Array.isArray(value)) return value.flatMap((v) => numbersNamed(v, name));
  if (!isObject(value)) return [];
  const own = value[name];
  return [...(typeof own === 'number' && Number.isFinite(own) ? [own] : []), ...Object.values(value).flatMap((v) => numbersNamed(v, name))];
}

export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

export function stripedPng(width: number, height: number, [r, g, b]: [number, number, number]): Buffer {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = y * (width * 3 + 1) + 1 + x * 3;
    const stripe = (x >> 5) % 2 === (y >> 5) % 2 ? 1 : 0.8;
    rows[at] = Math.round(r * stripe);
    rows[at + 1] = Math.round(g * stripe);
    rows[at + 2] = Math.round(b * stripe);
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export type Format = 'pdf' | 'svg' | 'png';
export const exportPage = (doc: string, out: string, format: Format, more: JsonObject = {}): JsonObject => ({ call: 'export', doc, out, target: { page: { format } }, ...more });

export interface Element { kind: string; item: string; key: string; inputs: JsonValue[] | null }
export interface PageReceipt { page: number; file: string; images: { item: string; dpi: number }[]; elements: Element[] }
export function receiptOf(reply: JsonObject, what: string): { pages: PageReceipt[]; raw: JsonObject } {
  expect(reply['outcome'], `${what} is exported: ${shown(reply, 3000)}`).toBe('exported');
  const raw = obj(reply['receipt'], `${what}: receipt`);
  const pages = arr(raw['pages'], `${what}: receipt.pages`).map((p, k) => {
    const page = obj(p, `${what}: pages[${k}]`);
    const images = arr(page['images'], `${what}: pages[${k}].images`).map((im, j) => {
      const o = obj(im, `${what}: pages[${k}].images[${j}]`);
      expect(typeof o['item'], `${what}: pages[${k}].images[${j}].item is an item's ID`).toBe('string');
      return { item: o['item'] as string, dpi: num(o['dpi'], `${what}: pages[${k}].images[${j}].dpi`) };
    });
    const elements = (Array.isArray(page['elements']) ? page['elements'] : []).map((e, j) => {
      const o = obj(e, `${what}: pages[${k}].elements[${j}]`);
      return { kind: String(o['kind']), item: String(o['item']), key: typeof o['key'] === 'string' ? o['key'] : '', inputs: Array.isArray(o['inputs']) ? o['inputs'] : null };
    });
    return { page: num(page['page'], `${what}: pages[${k}].page`), file: String(page['file']), images, elements };
  });
  return { pages, raw };
}
export function refusedExport(reply: JsonObject, what: string): JsonObject {
  expect(typeof reply['outcome'], `${what} answers with an outcome: ${shown(reply, 2000)}`).toBe('string');
  expect(reply['outcome'], `${what} is not exported: ${shown(reply, 2000)}`).not.toBe('exported');
  return reply;
}

export function filesUnder(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => statSync(join(folder, name)).isFile()).sort();
}

export function snapshotOf(evidence: string, reply: JsonObject, what: string): Buffer {
  expect(reply['outcome'], `${what} is evaluated: ${shown(reply, 600)}`).toBe('evaluated');
  const list = arr(reply['snapshots'], `${what}: snapshots`);
  expect(list.length, `${what}: one snapshot of the frame`).toBe(1);
  const hash = obj(list[0], `${what}: snapshots[0]`)['sha256'];
  expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `${what}: snapshots[0].sha256, got ${shown(hash)}`).toBe(true);
  const path = join(evidence, (hash as string).slice(0, 2), (hash as string).slice(2));
  expect(existsSync(path), `${what}: the evidence store holds the frame ${String(hash)}`).toBe(true);
  return readFileSync(path);
}
export const pixelsAt = (doc: string): JsonObject => ({ call: 'eval', doc, t: 0, pixels: true });

export function pdfAt(path: string, what: string): PdfPage[] {
  expect(existsSync(path), `${what}: the export wrote ${redact(path)}`).toBe(true);
  try { return readPdf(readFileSync(path)); } catch (e) { return expect.fail(`${what}: the reader cannot read the PDF: ${redact((e as Error).message)}`); }
}
export function svgAt(path: string, items: readonly string[], what: string): SvgPage {
  expect(existsSync(path), `${what}: the export wrote ${redact(path)}`).toBe(true);
  try { return readSvg(readFileSync(path, 'utf8'), new Set(items), (name) => readFileSync(join(dirname(path), name))); } catch (e) { return expect.fail(`${what}: the reader cannot read the SVG: ${redact((e as Error).message)}`); }
}

export const PINNED_MACOS = 27;
export interface Raster { reader: () => string; rasterize: (pdf: string, page: number, dpi: number, png: string) => Buffer }
export function usePdfRaster(): Raster {
  let dir = '';
  let made = '';
  let error = '';
  let version = '';
  beforeAll(() => {
    dir = mkdtempSync(join(TMP, 'deep-1372-raster-'));
    const sw = spawnSync('/usr/bin/sw_vers', [], { encoding: 'utf8' });
    const product = /ProductVersion:\s*(\S+)/.exec(sw.stdout ?? '')?.[1] ?? '';
    const build = /BuildVersion:\s*(\S+)/.exec(sw.stdout ?? '')?.[1] ?? '';
    version = `macOS ${product} (${build}) CoreGraphics PDF renderer`;
    if (Number(product.split('.')[0]) !== PINNED_MACOS) { error = `the pinned reader is macOS ${PINNED_MACOS}'s CoreGraphics PDF renderer, and this machine runs ${product || 'no macOS'}`; return; }
    const out = join(dir, 'rasterize-pdf');
    const compiled = spawnSync('/usr/bin/swiftc', ['-O', join(HERE, 'rasterize-pdf.swift'), '-o', out], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (compiled.status !== 0) { error = `swiftc could not build the pinned reader: ${redact(`${compiled.error?.message ?? ''}${compiled.stderr ?? ''}`).slice(-2000)}`; return; }
    made = out;
  });
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return {
    reader: () => version,
    rasterize: (pdf, page, dpi, png) => {
      if (error) blocked(error);
      const r = spawnSync(made, [pdf, String(page), String(dpi), png], { encoding: 'utf8' });
      expect(r.status, `the pinned reader rasterizes page ${page} of ${redact(pdf)} at ${dpi} dpi: ${redact(r.stderr ?? '')}`).toBe(0);
      return readFileSync(png);
    },
  };
}
