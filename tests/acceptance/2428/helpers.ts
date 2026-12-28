import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { file, isObject, outputOf } from '../125/jobs/helpers.ts';
import {
  REPO, TIMEOUT, deliver, drawingWorld, evidencePngs, job, passesPixelGrid, png, sha256, shaOf, show, statusOf, stored, unpng,
  type Image, type Json, type Outcome, type World,
} from '../2373/pixel/helpers.ts';
import { CELL, CLEAR, KEY, PALETTE, at, hexOf, imageOf, type Art, type Beside } from './fixtures.ts';

export { REPO, TIMEOUT, png, sha256, shaOf, show, statusOf, stored, unpng };
export type { Image, Json, Outcome, World };

export const AC = {
  1: 'AC1 #2428.285b53d4', 2: 'AC2 #2428.c200f2db', 3: 'AC3 #2428.b78abece', 4: 'AC4 #2428.efd02a2b',
  5: 'AC5 #2428.b1f25b0f', 6: 'AC6 #2428.324d5985', 7: 'AC7 #2428.c18e1035',
} as const;
export const PLANTS = { rulerLines: 'beside-reads-on-ruler-lines', box: 'cast_reads_box' } as const;
const PLANT_ENV = 'DEEP_2428_PLANT';
const PIXEL_CHECKS = join(REPO, 'packages', 'jobs', 'asset-tools', 'check', 'pixel.mjs');
const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools', 'index.ts');
const HEADLESS = 'deepbuild-headless';
const PROMPT = 'a mage in the same manner and scale as the hero, standing beside it, pixel art';

export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (w: string): RegExp => new RegExp(`(?<![\\w.])${esc(w)}(?![\\w]|\\.\\d)`);

export const pngOf = (a: Art): Buffer => png(imageOf(a));

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], pattern: RegExp, what: string): void {
  expect(failures.some((f) => pattern.test(f)), `${what}: a failure matches ${pattern}; the failures were:\n  ${failures.join('\n  ') || 'none'}`).toBe(true);
}
export function naming(lines: readonly string[], code: string, ...words: string[]): string[] {
  return lines.filter((l) => l.startsWith(code) && words.every((w) => word(w).test(l)));
}

interface CastInput { reference: string; heights: Record<string, number | number[]>; tolerance?: number }
interface Reading { height: number; feet: number[]; anchor: number[] }
export interface Cast { failures: string[]; cast: Record<string, Reading> }

const castOf = (out: unknown): Cast => {
  const o = isObject(out) ? out : {};
  const cast = isObject(o['cast']) ? o['cast'] as Record<string, Json> : {};
  return {
    failures: Array.isArray(o['failures']) ? (o['failures'] as unknown[]).map(String) : [],
    cast: Object.fromEntries(Object.keys(cast).sort().map((n) => [n, { height: cast[n]!['height'], feet: cast[n]!['feet'], anchor: cast[n]!['anchor'] } as Reading])),
  };
};

export async function castHolds(sprites: Record<string, Buffer>, input: CastInput): Promise<Cast> {
  let m: Record<string, unknown> = {};
  try { m = (await import(pathToFileURL(PIXEL_CHECKS).href)) as Record<string, unknown>; } catch (e) { expect.fail(`packages/jobs/asset-tools/check/pixel.mjs can't be loaded: ${message(e)}`); }
  expect(typeof m['castHolds'], 'packages/jobs/asset-tools/check/pixel.mjs exports castHolds').toBe('function');
  return castOf(await (m['castHolds'] as (s: Record<string, Buffer>, i: CastInput) => unknown)(sprites, input));
}

const CAST_IN_CHILD = `
const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const a = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const { castHolds } = await import(a.url);
const sprites = Object.fromEntries(Object.entries(a.sprites).map(([n, b]) => [n, Buffer.from(b, 'base64')]));
process.stdout.write(JSON.stringify(await castHolds(sprites, a.input)));
`;

export function castHoldsPlanted(plant: string, sprites: Record<string, Buffer>, input: CastInput): Cast {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') || /^DEEP_\d+_PLANT$/.test(k)) delete env[k];
  env[PLANT_ENV] = plant;
  const encoded = Object.fromEntries(Object.entries(sprites).map(([n, b]) => [n, b.toString('base64')]));
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', CAST_IN_CHILD], {
    cwd: REPO, input: JSON.stringify({ url: pathToFileURL(PIXEL_CHECKS).href, sprites: encoded, input }), encoding: 'utf8', maxBuffer: 1 << 26, env, timeout: 300_000, killSignal: 'SIGKILL',
  });
  expect(r.status, `castHolds planted ${plant} runs in its own process: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  return castOf(JSON.parse(r.stdout));
}

const LINUX_RUN = [
  "const [m, dir, given] = process.argv.slice(1); const fs = require('node:fs'); const { names, input } = JSON.parse(given);",
  "const sprites = Object.fromEntries(names.map((n) => [n, fs.readFileSync(dir + '/' + n + '.png')]));",
  'import(m).then(async ({ castHolds }) => { const out = await castHolds(sprites, input);',
  'process.stdout.write(JSON.stringify({ out, arch: process.arch, platform: process.platform })); });',
].join(' ');

function amd64Headless(): { image: string } | { absent: string } {
  const listed = spawnSync('docker', ['image', 'ls', '--filter', `reference=${HEADLESS}`, '--format', '{{.Repository}}:{{.Tag}}'], { encoding: 'utf8', timeout: 60_000 });
  if (listed.error || listed.status !== 0) return { absent: `Docker isn't here (${(listed.error?.message ?? listed.stderr).trim().slice(0, 300)})` };
  const tags = listed.stdout.split('\n').map((t) => t.trim()).filter((t) => t && !t.endsWith(':<none>'));
  const image = tags.find((t) => spawnSync('docker', ['image', 'inspect', '--format', '{{.Architecture}}', t], { encoding: 'utf8', timeout: 60_000 }).stdout?.trim() === 'amd64');
  return image ? { image } : { absent: `no local ${HEADLESS} image is linux/amd64 (${tags.join(', ') || 'none listed'})` };
}

export function linuxCast(sprites: Record<string, Buffer>, input: CastInput): { ran: Cast & { triple: string; image: string } } | { absent: string } | { failed: string } {
  const found = amd64Headless();
  if ('absent' in found) return found;
  const { image } = found;
  const dir = join(REPO, 'target', 'x86-2428');
  mkdirSync(dir, { recursive: true });
  for (const [n, b] of Object.entries(sprites)) writeFileSync(join(dir, `${n}.png`), b);
  const ran = spawnSync('docker', [
    'run', '--rm', '--pull', 'never', '--platform', 'linux/amd64', '--network', 'none', '-v', `${REPO}:/repo:ro`, image,
    'node', '-e', LINUX_RUN, '/repo/packages/jobs/asset-tools/check/pixel.mjs', '/repo/target/x86-2428', JSON.stringify({ names: Object.keys(sprites), input }),
  ], { encoding: 'utf8', timeout: 600_000, maxBuffer: 64 * 1024 * 1024 });
  if (ran.status !== 0) return { failed: `castHolds in ${image} (linux/amd64) exited ${ran.status}: ${(ran.stderr || ran.error?.message || '').slice(-1500)}` };
  try {
    const got = JSON.parse(ran.stdout) as Json;
    return { ran: { ...castOf(got['out']), triple: `${got['platform']}-${got['arch']}`, image } };
  } catch { return { failed: `castHolds in ${image} printed no JSON: ${ran.stdout.slice(0, 600)}` }; }
}

type CheckFn = (spec: unknown) => Promise<unknown>;
interface Put { path: string; bytes: Buffer }
const puts: Put[] = [];
let registered: Promise<Record<string, CheckFn> | string> | undefined;
async function registerOnce(): Promise<Record<string, CheckFn> | string> {
  const checks: Record<string, CheckFn> = {};
  const evidence = { put: async (path: unknown): Promise<string> => { const bytes = readFileSync(String(path)); puts.push({ path: String(path), bytes }); return sha256(bytes); } };
  const deep = new Proxy({}, {
    get: (_t, name) => {
      if (name === 'then') return undefined;
      if (name === 'evidence') return evidence;
      if (name === 'registerCheck') return async (n: unknown, fn: unknown) => { if (typeof fn === 'function') checks[String(n)] = fn as CheckFn; };
      return async () => undefined;
    },
  });
  try {
    const plugin = (await import(pathToFileURL(ASSET_TOOLS).href)) as { default?: (d: unknown) => Promise<void> };
    await plugin.default?.(deep);
  } catch (e) {
    return `packages/jobs/asset-tools/index.ts couldn't register its kinds: ${message(e)}`;
  }
  return checks;
}

interface Checked { outcome: unknown; messages: string[]; readings: Record<string, unknown>; evidence: unknown; puts: Put[]; raw: unknown }
export async function spriteCast(sprites: Record<string, Buffer>, input: CastInput): Promise<Checked> {
  const checks = await (registered ??= registerOnce());
  expect(typeof checks === 'string' ? checks : '', 'the asset-tools plug-in registers its check kinds').toBe('');
  const all = checks as Record<string, CheckFn>;
  expect(Object.keys(all), 'the asset-tools plug-in registers the check kind sprite.cast').toContain('sprite.cast');
  const names = Object.fromEntries(Object.entries(sprites).map(([n, b]) => [n, sha256(b)]));
  const images = Object.fromEntries(Object.values(sprites).map((b) => [sha256(b), b.toString('base64')]));
  puts.length = 0;
  const raw = await all['sprite.cast']!({ kind: 'sprite.cast', sprites: names, reference: input.reference, heights: input.heights, ...(input.tolerance !== undefined && { tolerance: input.tolerance }), images });
  const r = isObject(raw) ? raw : {};
  const failures = Array.isArray(r['failures']) ? (r['failures'] as unknown[]) : [];
  const rd = r['readings'];
  const readings = Array.isArray(rd) ? Object.fromEntries(rd.filter(isObject).map((x) => [String(x['name']), x['value']])) : isObject(rd) ? rd : {};
  return { outcome: r['outcome'], messages: failures.map((f) => (isObject(f) ? String(f['message'] ?? '') : String(f))), readings, evidence: r['evidence'], puts: [...puts], raw };
}

export function heightsRead(c: Checked, want: Record<string, number>): string[] {
  return Object.entries(want).filter(([n, h]) => c.readings[`${n}.height`] !== h).map(([n, h]) => `the check reads ${n}.height ${show(c.readings[`${n}.height`])}, not ${h}: ${show(c.readings, 600)}`);
}

export function passesCast(c: Checked, what: string): void {
  expect({ outcome: c.outcome, failures: c.messages }, `${what} passes sprite.cast: ${show(c.raw)}`).toEqual({ outcome: 'passed', failures: [] });
}

interface Ran { w: World; r: Outcome; b: Beside; hero: { sha: string; bytes: Buffer }; result: Buffer; before: Set<string> }

export async function ranBeside(b: Beside, plant?: string): Promise<Ran> {
  const w = await drawingWorld(plant);
  const result = png(b.result);
  deliver(w, { [PROMPT]: result });
  const bytes = pngOf(b.hero);
  const sha = sha256(bytes);
  const before = evidencePngs(w);
  const r = await job(w, {
    op: 'run', kind: 'drawing', tool: 'gen-hosted@1.0.0', inputs: [{ name: 'reference', path: file(w, 'hero.png', bytes) }],
    params: JSON.stringify({ prompt: PROMPT, frames: 1, size: b.size, pixel: { cell: CELL, palette: PALETTE }, beside: sha }),
  });
  return { w, r, b, hero: { sha, bytes }, result, before };
}

const besideMade = (r: Outcome): Json => {
  const made = outputOf(r, 'frame.0')?.['made_by'];
  return isObject(made) && isObject(made['beside']) ? made['beside'] as Json : {};
};

const rgbaAt = (img: Image, x: number, y: number): number[] => [...img.rgba.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];
const shown = (p: number[]): string => (p[3] === 0 ? `transparent (${p.join(', ')})` : `${hexOf((p[0]! << 16) | (p[1]! << 8) | p[2]!)} alpha ${p[3]}`);

function frameDiffers(img: Image, want: Art, what: string): string[] {
  if (img.width !== want.w || img.height !== want.h) return [`${what} is ${img.width} × ${img.height}, not ${want.w} × ${want.h}`];
  let count = 0;
  let first = '';
  for (let y = 0; y < want.h; y++) for (let x = 0; x < want.w; x++) {
    const c = at(want, x, y);
    const p = rgbaAt(img, x, y);
    const same = c === CLEAR ? p[3] === 0 : p[3] === 255 && ((p[0]! << 16) | (p[1]! << 8) | p[2]!) === c;
    if (same) continue;
    count++;
    first ||= `(${x}, ${y}): ${shown(p)}, where the expected frame has ${c === CLEAR ? 'transparent' : `${hexOf(c)} alpha 255`}`;
  }
  return count ? [`${what} differs from the expected frame first at ${first}; ${count} cells differ`] : [];
}

function pictureDiffers(got: Image, want: Image, what: string): string[] {
  if (got.width !== want.width || got.height !== want.height) return [`${what} is ${got.width} × ${got.height} px, not ${want.width} × ${want.height}`];
  for (let i = 0; i < want.rgba.length; i += 4) {
    if (want.rgba.subarray(i, i + 4).every((v, c) => v === got.rgba[i + c])) continue;
    const p = i / 4;
    return [`${what} differs from the brief's layout first at pixel (${p % want.width}, ${Math.floor(p / want.width)}): ${shown([...got.rgba.subarray(i, i + 4)])}, where it is ${shown([...want.rgba.subarray(i, i + 4)])}`];
  }
  return [];
}

function requestSent(w: World): { image: Buffer; body: Json } | null {
  const s = [...w.provider.submits].reverse().find((x) => x.stage === 'draw' && isObject(x.body['beside']));
  if (!s) return null;
  return { image: Buffer.from(String((s.body['beside'] as Json)['image'] ?? ''), 'base64'), body: s.body };
}

export async function judged(ran: Ran): Promise<string[]> {
  const { w, r, b } = ran;
  if (statusOf(r) !== 'done') return [`the beside drawing isn't done: ${r.text.slice(0, 1500)}`];
  const out: string[] = [];
  const bytes = stored(w, shaOf(r, 'frame.0'));
  if (!bytes) out.push(`the beside drawing's frame.0 isn't in the evidence store: ${show(r.value['outputs'], 800)}`);
  else out.push(...frameDiffers(unpng(bytes), b.expected, 'the stored frame'), ...(await passesPixelGrid(w, r, PALETTE, CELL)));
  const made = besideMade(r);
  const request = shaOf(r, 'request');
  const near = (v: unknown, want: number, within: number): boolean => Math.abs(Number(v) - want) <= within;
  const pair = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  if (made['of'] !== ran.hero.sha) out.push(`made_by.beside.of is ${show(made['of'])}, not the hero ${ran.hero.sha}`);
  if (!request || made['request'] !== request) out.push(`made_by.beside.request is ${show(made['request'])}, not the request output ${request || '(none)'}`);
  if (!near(made['found'], 0.96, 0.005)) out.push(`made_by.beside.found is ${show(made['found'])}, not 0.96`);
  if (!(pair(made['block']).length === 2 && pair(made['block']).every((v) => near(v, b.layout.k, 0.001)))) out.push(`made_by.beside.block is ${show(made['block'])}, not [${b.layout.k}, ${b.layout.k}]`);
  if (show(made['offset']) !== show(b.shift)) out.push(`made_by.beside.offset is ${show(made['offset'])}, not the figure's own lines ${show(b.shift)} px from the hero's`);
  if (made['specks'] !== 2) out.push(`made_by.beside.specks is ${show(made['specks'])}, not the 2 specks of 1 and 3 cells`);
  const kept = request ? stored(w, request) : null;
  if (!kept) out.push(`the request output isn't in the evidence store: ${show(r.value['outputs'], 600)}`);
  else out.push(...pictureDiffers(unpng(kept), b.request, 'the request picture'));
  const sent = requestSent(w);
  if (!sent) out.push('no POST /v1/draw body carried beside');
  else {
    if (sha256(sent.image) !== request) out.push(`the beside.image the provider got is ${sha256(sent.image)}, not the request output ${request || '(none)'}`);
    if (sent.body['key'] !== KEY || show(sent.body['size']) !== show(b.size)) out.push(`the POST /v1/draw body names key ${show(sent.body['key'])} and size ${show(sent.body['size'])}, not ${KEY} and ${show(b.size)}`);
  }
  console.log(`beside: frame.0 ${shaOf(r, 'frame.0') || '(none)'}, request ${request || '(none)'}, made_by.beside ${show(made)}`);
  return out;
}

export function refusal(ran: Ran, code: string, share: RegExp): string[] {
  const { w, r, before } = ran;
  const out: string[] = [];
  const reason = String(r.value['reason'] ?? '');
  if (statusOf(r) !== 'refused') out.push(`the beside drawing isn't refused: it ended ${statusOf(r) || 'with no status'}: ${r.text.slice(0, 1200)}`);
  else {
    if (!reason.startsWith(code)) out.push(`the refusal's reason doesn't start with ${code}: ${reason.slice(0, 800)}`);
    if (!share.test(reason)) out.push(`the refusal's reason doesn't name the share ${share.source}: ${reason.slice(0, 800)}`);
  }
  const frame = shaOf(r, 'frame.0');
  if (frame && stored(w, frame)) out.push(`the run stores frame.0 ${frame}: ${show(r.value['outputs'], 600)}`);
  const sent = requestSent(w);
  const allowed = new Set([ran.hero.sha, sent ? sha256(sent.image) : '']);
  const added = [...evidencePngs(w)].filter((s) => !before.has(s) && !allowed.has(s));
  if (added.length) out.push(`the run keeps PNG assets other than the hero and the request picture: ${added.join(', ')}`);
  return out;
}
