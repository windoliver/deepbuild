import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  REPO, SIZE, draw, fixtureDoc, fixtureLook, frameAt, inconclusive, namedFile, none, readIds, readTarget, requireGpu, writeJson,
  type JsonObject, type Plant,
} from '../2516/helpers.ts';
import { luma, texel, type F32, type Frame } from '../418/helpers.ts';
import { LIT, SUB_SAMPLES, patchProblems, patchesOf, spread, type Planted, type Seen, type Spread } from './judges.ts';

export * from './judges.ts';
export {
  AO_DEFAULTS, DEFAULT_SETTING, GPU_LEASE, ISSUE, REPO, SETTINGS, SIZE, WALL_BOXES, aoOn, failsNaming, fixtureDoc, fixtureLook, frameAt, inconclusive, judgeLimit, load, look, median, namedFile, none,
  room, settingName, sha256, takeGpuLease, useGpuBin, useOut, writeJson,
} from '../2516/helpers.ts';
export type { JsonObject, JsonValue, Setting } from '../2516/helpers.ts';
export { decodePng, encodePng } from '../418/helpers.ts';
export type { Image } from '../418/helpers.ts';

export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export const tilde = (text: string): string => text.split(homedir()).join('~');

interface Bench { references: { model: string }[]; fingerprint: () => JsonObject }
export const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;

export async function requireReferenceGpu(): Promise<void> {
  requireGpu();
  const read = spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' });
  const model = read.status === 0 ? read.stdout.trim() : '';
  const models = (await bench()).references.map((r) => r.model);
  if (!models.includes(model)) inconclusive(`a bound is read on a reference Mac (${models.join(', ')}), and this machine's hw.model is ${model || 'unread'}`);
}

export function drawn(bin: string, out: string, calls: JsonObject[], plant?: Planted): JsonObject[] {
  try {
    return draw(bin, out, calls, plant as unknown as Plant | undefined);
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    if (/"code":\s*"no_device"/.test(text)) blocked(`deep-gpu found no GPU to draw on: ${tilde(text).slice(0, 600)}`);
    if (plant && /"code":\s*"bad_input"/.test(text)) blocked(`deep-gpu run has no planted program ${plant}, the wrong program its criterion names (README: Two planted programs)`);
    throw e;
  }
}

export interface Shot { label: string; ao: JsonObject; vary?: readonly string[] }
export interface Shown { linear: string; reads: Map<string, Spread> }

const perFrameLook = (ao: JsonObject | 'none', vary: readonly string[]): JsonObject =>
  ({ ...fixtureLook(ao), samples: { live: 1, export: SUB_SAMPLES, at_rest: 'none' }, vary: [...vary] });
const still = (doc: string, look: JsonObject, targets: string[]): JsonObject => ({ call: 'view3d', doc, look, size: SIZE, frames: 1, targets, capture: [0] });
const perFrame = (doc: string, ao: JsonObject | 'none', vary: readonly string[]): JsonObject => ({ ...still(doc, perFrameLook(ao, vary), ['linear']), class: 'export' });

export function holdsSamples(frame: Frame, count: number, what: string): void {
  expect(frame.raw['samples'], `${what}: the frame reports the ${count} sub-sample${count === 1 ? '' : 's'} it holds`).toEqual({ drawn: count, settling: false });
}

export function readPatches(bin: string, out: string, fixture: 'wall' | 'slab', shots: readonly Shot[], plant?: Planted): Map<string, Shown> {
  const own = patchesOf(fixture);
  const what = `the ${fixture} fixture${plant ? ` (--planted ${plant})` : ''}`;
  const doc = writeJson(out, `${fixture}-2704${plant ? `-${plant}` : ''}.json`, fixtureDoc(`${fixture}-2704`, own[0]!.boxes, own[0]!.cam));
  const varied = [...new Set(shots.filter((s) => s.vary).map((s) => s.vary!.join('+')))];
  const replies = drawn(bin, out, [
    still(doc, fixtureLook('none'), ['linear', 'ids', 'depth']),
    ...varied.map((v) => perFrame(doc, 'none', v.split('+'))),
    ...shots.map((s) => (s.vary ? perFrame(doc, s.ao, s.vary) : still(doc, fixtureLook(s.ao), ['linear']))),
  ], plant);

  const first = frameAt(replies[0]!, 0, `${what}, ao none`);
  holdsSamples(first, 1, `${what}, ao none`);
  const plain = readTarget(out, first, 'linear', SIZE, `${what}, ao none`);
  const ids = readIds(out, first, `${what}, ao none`);
  const depth = namedFile(out, typeof first.raw['depth'] === 'string' ? first.raw['depth'] : null, 'f32', `${what}, ao none: depth`);
  expect(depth.length, `${what}: the depth target holds one f32 a pixel`).toBe(SIZE[0] * SIZE[1] * 4);
  const lit = (image: F32) => (x: number, y: number): number => luma(texel(image, x, y));
  const seen: Seen = { id: ids.at, depth: (x, y) => depth.readFloatLE((y * SIZE[0] + x) * 4), light: lit(plain) };
  none(own.flatMap((p) => patchProblems(p, seen)), `${what}: each patch holds the floor pixels its camera states, lit with ao none`);

  const unshaded = new Map<string, F32>();
  varied.forEach((v, k) => {
    const frame = frameAt(replies[1 + k]!, 0, `${what}, ao none, ${SUB_SAMPLES} samples per frame with vary [${v.split('+').join(', ')}]`);
    holdsSamples(frame, SUB_SAMPLES, `${what}, ao none, vary [${v.split('+').join(', ')}]`);
    const image = readTarget(out, frame, 'linear', SIZE, `${what}, ao none, vary [${v.split('+').join(', ')}]`);
    const dark = own.flatMap((p) => p.pixels.filter((px) => !(lit(image)(px.x, px.y) > LIT)).length ? [p.name] : []);
    expect(dark, `${what}: the ambient light reaches every patch pixel of the ${SUB_SAMPLES}-sample frame with ao none`).toEqual([]);
    unshaded.set(v, image);
  });

  const shown = new Map<string, Shown>();
  shots.forEach((s, k) => {
    const frame = frameAt(replies[1 + varied.length + k]!, 0, `${what}, ${s.label}`);
    holdsSamples(frame, s.vary ? SUB_SAMPLES : 1, `${what}, ${s.label}`);
    const on = readTarget(out, frame, 'linear', SIZE, `${what}, ${s.label}`);
    const off = s.vary ? unshaded.get(s.vary.join('+'))! : plain;
    const reads = new Map<string, Spread>();
    for (const p of own) {
      const values = new Float64Array(p.pixels.length);
      p.pixels.forEach((px, i) => { values[i] = luma(texel(on, px.x, px.y)) / luma(texel(off, px.x, px.y)); });
      reads.set(p.name, spread(values));
    }
    shown.set(s.label, { linear: String(frame.raw['linear']), reads });
  });
  return shown;
}

const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
export function git(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: gitEnv() });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
export function mergeBase(): string {
  const r = git(['merge-base', 'HEAD', 'origin/main']);
  const commit = r.stdout.trim();
  if (r.status !== 0 || !/^[0-9a-f]{40}$/.test(commit)) blocked(`this checkout has no merge base with origin/main to read main from: ${r.stderr.trim().split('\n')[0] ?? ''}`);
  return commit;
}

function archive(commit: string, into: string): Promise<string> {
  return new Promise((resolve) => {
    const from = spawn('git', ['archive', '--format=tar', commit], { cwd: REPO, env: gitEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    const to = spawn('tar', ['-x', '-C', into], { stdio: ['pipe', 'ignore', 'pipe'] });
    let errors = '';
    const codes: (number | null)[] = [];
    const ended = (code: number | null): void => {
      codes.push(code);
      if (codes.length === 2) resolve(codes.every((c) => c === 0) ? '' : `git archive ${commit} | tar -x exited ${codes.join(' and ')}: ${errors.slice(0, 2000)}`);
    };
    from.stderr.on('data', (d: Buffer) => { errors += d.toString(); });
    to.stderr.on('data', (d: Buffer) => { errors += d.toString(); });
    to.stdin.on('error', () => { errors += 'tar closed its input early\n'; });
    from.on('error', (e) => resolve(`git could not run: ${e.message}`));
    to.on('error', (e) => resolve(`tar could not run: ${e.message}`));
    from.on('close', ended);
    to.on('close', ended);
    from.stdout.pipe(to.stdin);
  });
}

export interface Main { commit: string; bin: string; tree: string }
export const MAIN_ROOT = join(REPO, 'target', 'acceptance-2704-main');
export async function mainBin(): Promise<Main> {
  const commit = mergeBase();
  const tree = join(MAIN_ROOT, `${commit}-tree`);
  const target = join(MAIN_ROOT, commit);
  if (!existsSync(join(tree, 'Cargo.lock'))) {
    const partial = `${tree}.partial`;
    rmSync(partial, { recursive: true, force: true });
    mkdirSync(partial, { recursive: true });
    expect(await archive(commit, partial), `main's tree at ${commit.slice(0, 8)} is written from git archive`).toBe('');
    renameSync(partial, tree);
  }
  const build = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-gpu'], {
    cwd: tree, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, CARGO_TARGET_DIR: target, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  if (build.error) blocked(`cargo could not run to build main's deep-gpu: ${build.error.message}`);
  const said = (build.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n');
  expect(build.status, `main's deep-gpu builds from ${commit.slice(0, 8)}: ${tilde(said).slice(0, 4000)}`).toBe(0);
  return { commit, bin: join(target, 'debug', 'deep-gpu'), tree };
}
