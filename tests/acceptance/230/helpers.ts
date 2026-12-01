import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, expect } from 'vitest';
import {
  DOC, REPO, arr, blocked, inconclusive, int, isObject, obj, present, putEvidence, referenceMacProblem, scenario, sha256, show, str,
  type JsonObject, type JsonValue,
} from '../501/helpers.ts';
import { FIXTURE, RATE, filmDocument, fixtureRecord, musicBed, pcmBytes, wavF32, type Voice } from '../502/helpers.ts';
import {
  FETCH_PATTERN, GPL_CONFIG_PATTERN, deviceFindings, driverFindings, listingFindings, proveJudges, type Facts, type Picture,
} from './judges.ts';

export {
  DOC, REPO, arr, bgra, blake3, blocked, decodePng, filesUnder, inconclusive, int, isObject, num, obj, pngFrames, present, putEvidence, sha256, show, str,
  type JsonObject, type JsonValue,
} from '../501/helpers.ts';
export * from './judges.ts';

proveJudges();

export const AC = {
  1: 'AC1 #230.cada17cc',
  2: 'AC2 #230.8a47990d',
  3: 'AC3 #230.7b97295f',
  4: 'AC4 #230.c8a1d807',
  5: 'AC5 #230.d83951c8',
  6: 'AC6 #230.920589e5',
  7: 'AC7 #230.3434e1a6',
  8: 'AC8 #230.a0caa65b',
  9: 'AC9 #230.b4425f65',
} as const;

export const LONG = 6 * 3_600_000;
const BUILD_MS = 5 * 3_600_000;
const RUN_MS = 3_600_000;

export const PLATFORMS = ['linux/amd64', 'linux/arm64'] as const;
export type Platform = (typeof PLATFORMS)[number];
export type Leg = 'cpu' | 'gpu';
const ARCH: Record<Platform, string> = { 'linux/amd64': 'x86_64', 'linux/arm64': 'aarch64' };
const rustArch = (name: string): string => ({ amd64: 'x86_64', x64: 'x86_64', arm64: 'aarch64' })[name] ?? name;

export const RECIPE = join(REPO, 'scripts', 'headless-image.mjs');
export const FULL = 'full';
export const NO_SCENE3D = 'full,test-leave-out-scene3d';
export const EXPORT_NEEDS_SCENE3D = 'full,test-leave-out-scene3d,test-export-needs-scene3d';
export type Without = 'adapter' | 'aac-tool';
export interface Variant { features?: string; without?: Without }
export interface Image { ref: string; platform: Platform; key: string; built: boolean; emulated: boolean; features: string; without: Without | null; facts: Facts }

export const IN = { dir: '/work', evidence: '/work/evidence', out: '/work/out', home: '/work/home' } as const;
export const COMMANDS = ['deep', 'deep-show', 'deep-gpu'] as const;

interface Ran { status: number | null; stdout: string; stderr: string; timedOut: boolean; ms: number }
function run(command: string, args: string[], opts: { input?: string; timeoutMs?: number; cwd?: string; env?: NodeJS.ProcessEnv } = {}): Ran {
  const started = Date.now();
  const r = spawnSync(command, args, {
    cwd: opts.cwd ?? REPO, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, killSignal: 'SIGKILL',
    timeout: opts.timeoutMs ?? 120_000, // deadline: a helper that never answers must end the test, not hang it
    ...(opts.input !== undefined ? { input: opts.input } : {}), ...(opts.env ? { env: opts.env } : {}),
  });
  const timedOut = (r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  return { status: r.error ? null : r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? r.error?.message ?? '', timedOut, ms: Date.now() - started };
}
const lastLine = (text: string): string => text.trim().split('\n').slice(-1)[0] ?? '';

export interface Runtime { arch: string; cpus: number; memoryBytes: number }
let runtime: Runtime | undefined;
export function containerRuntime(): Runtime {
  if (!runtime) {
    const info = run('docker', ['info', '--format', '{{.Architecture}} {{.NCPU}} {{.MemTotal}}'], { timeoutMs: 30_000 });
    const [arch, cpus, memory] = info.stdout.trim().split(/\s+/);
    if (info.status !== 0 || !arch || !Number(cpus) || !Number(memory)) {
      blocked(`the container runtime is unreachable (docker info: ${lastLine(info.stderr) || `exit ${info.status}`}); the headless Linux image runs in it: start it (colima start), then run this file again`);
    }
    runtime = { arch: rustArch(arch!), cpus: Number(cpus), memoryBytes: Number(memory) };
  }
  return runtime;
}
export const emulatedHere = (platform: Platform): boolean => ARCH[platform] !== containerRuntime().arch;

const WORK_ROOT = join(REPO, 'target', 'acceptance-230');
const DOWNLOADS = join(REPO, 'target', 'acceptance-230-downloads');
export interface Work { dir: string; evidence: string; out: string; home: string }
export function useWork(): () => Work {
  const made: string[] = [];
  afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => {
    mkdirSync(WORK_ROOT, { recursive: true });
    const dir = mkdtempSync(join(WORK_ROOT, 'run-'));
    made.push(dir);
    const w = { dir, evidence: join(dir, 'evidence'), out: join(dir, 'out'), home: join(dir, 'home') };
    for (const d of [w.evidence, w.out, w.home]) mkdirSync(d);
    return w;
  };
}
export const inWork = (path: string): string => `${IN.dir}/${path}`;

let containers = 0;
export interface RunOpts { openh264?: Fetched; env?: Record<string, string>; cpus?: number; memory?: string; timeoutMs?: number; input?: string }
export function inContainer(image: Pick<Image, 'ref' | 'platform'>, work: Work, argv: string[], opts: RunOpts = {}): Ran {
  const name = `deep230-${process.pid}-${containers++}`;
  const args = [
    'run', '--rm', '-i', '--pull', 'never', '--platform', image.platform, '--network', 'none', '--name', name,
    '-v', `${work.dir}:${IN.dir}`, '-w', IN.dir, '-e', `HOME=${IN.home}`,
    ...(opts.openh264 ? ['-v', `${opts.openh264.file}:${opts.openh264.download.to}:ro`] : []),
    ...Object.entries(opts.env ?? {}).flatMap(([k, v]) => ['-e', `${k}=${v}`]),
    ...(opts.cpus ? ['--cpus', String(opts.cpus)] : []), ...(opts.memory ? ['--memory', opts.memory] : []),
    image.ref, ...argv,
  ];
  const ran = run('docker', args, { timeoutMs: opts.timeoutMs ?? RUN_MS, ...(opts.input !== undefined ? { input: opts.input } : {}) });
  if (ran.timedOut) run('docker', ['rm', '-f', name], { timeoutMs: 60_000 });
  return ran;
}

const FACTS_SCRIPT = [
  'echo "#dev"; ls -1 /dev',
  'echo "#commands"; for c in deep deep-show deep-gpu; do echo "$c=$(command -v $c)"; done',
  'echo "#env"; env',
  'echo "#files"; find / -xdev \\( -type f -o -type l \\) -print',
  `echo "#gpl"; find / -xdev -type f \\( -name "ffmpeg*" -o -name "ffprobe*" -o -name "libav*" -o -name "libsw*" -o -name "libpostproc*" \\) -exec grep -l -a -E -e '${GPL_CONFIG_PATTERN}' {} +`,
  `echo "#fetches"; find / -xdev -type f -size -512k ! -path "/usr/share/doc/*" ! -path "/usr/share/man/*" ! -path "/usr/share/info/*" ! -path "/var/lib/dpkg/*" ! -path "/var/lib/apt/*" ! -path "/var/cache/*" -exec grep -I -H -n -E -e '${FETCH_PATTERN}' {} +`,
  'echo "#end"',
].join('\n');
function factsOf(image: Pick<Image, 'ref' | 'platform'>, work: Work): Facts {
  const ran = inContainer(image, work, ['sh', '-c', FACTS_SCRIPT], { timeoutMs: 1_800_000 });
  const sections: Record<string, string[]> = {};
  let at = '';
  for (const line of ran.stdout.split('\n')) {
    if (/^#[a-z]+$/.test(line)) { at = line.slice(1); sections[at] = []; } else if (at && line !== '') sections[at]!.push(line);
  }
  expect('end' in sections, `the suite lists the image with its own sh, ls, env, find and grep (README: What the image holds); the listing of ${image.ref} didn't finish (exit ${ran.status}${ran.timedOut ? ', timed out' : ''}): ${ran.stderr.slice(-800)}`).toBe(true);
  const commands: Record<string, string> = {};
  for (const line of sections['commands'] ?? []) { const [name, path] = line.split('='); if (name && path) commands[name] = path; }
  return {
    dev: sections['dev'] ?? [], commands, env: sections['env'] ?? [], files: sections['files'] ?? [],
    gplConfigured: sections['gpl'] ?? [], fetchLines: sections['fetches'] ?? [],
  };
}

const settled = new Map<string, { value: unknown } | { error: unknown }>();
export async function once<T>(key: string, make: () => T | Promise<T>): Promise<T> {
  const known = settled.get(key);
  if (known) {
    if ('error' in known) throw known.error;
    return known.value as T;
  }
  try {
    const value = await make();
    settled.set(key, { value });
    return value;
  } catch (error) {
    settled.set(key, { error });
    throw error;
  }
}

const images = new Map<string, { image: Image } | { error: unknown }>();
function built(platform: Platform, emulated: boolean, features: string, without: Without | null, work: () => Work): Image {
  const args = [RECIPE, '--platform', platform, ...(features === FULL ? [] : ['--features', features]), ...(without ? ['--without', without] : [])];
  const ran = run(process.execPath, args, { timeoutMs: BUILD_MS });
  const what = `node scripts/headless-image.mjs ${args.slice(1).join(' ')}`;
  let line: JsonValue;
  try { line = JSON.parse(lastLine(ran.stdout)) as JsonValue; } catch { line = null; }
  expect(isObject(line), `${what} prints one JSON line last (exit ${ran.status}${ran.timedOut ? ', timed out' : ''}); stdout: ${ran.stdout.slice(-600)}; stderr: ${ran.stderr.slice(-1200)}`).toBe(true);
  const o = line as JsonObject;
  if (o['state'] === 'BLOCKED') blocked(`${what}: ${str(o['ask'], 'the entry point\'s ask')}`);
  expect(o['state'], `${what} builds the image: ${show(o)}; stderr: ${ran.stderr.slice(-1200)}`).toBe('PASS');
  expect([o['platform'], o['features'], o['without'] ?? null, o['emulated']], `${what} names the platform, the feature set, what it left out and whether the platform is emulated here: ${show(o)}`).toEqual([platform, features, without, emulated]);
  const ref = str(o['image'], `${what}: image`);
  const facts = factsOf({ ref, platform }, work());
  const hardware = [...deviceFindings(facts.dev), ...driverFindings(facts.files)];
  expect(hardware, `the container of ${ref} has no /dev/dri and no GPU driver: ${hardware.slice(0, 6).join(' | ')}`).toEqual([]);
  const listing = listingFindings(facts, without === null && features === FULL ? COMMANDS : ['deep-show']);
  expect(listing, `the listing of ${ref} is the image's: ${listing.join(' | ')}`).toEqual([]);
  return { ref, platform, key: str(o['key'], `${what}: key`), built: o['built'] === true, emulated, features, without, facts };
}
export function needRecipe(): void {
  expect(existsSync(RECIPE), 'the container recipe\'s entry point scripts/headless-image.mjs is missing, so nothing builds the headless Linux image these tests run in (README: The container recipe)').toBe(true);
}
export function image(platform: Platform, leg: Leg, work: () => Work, variant: Variant = {}): Image {
  needRecipe();
  const emulated = emulatedHere(platform);
  if (leg === 'gpu' && emulated) {
    inconclusive(`${platform} runs under emulation on this ${containerRuntime().arch} container runtime, and an emulated run never counts for GPU output, timing or a budget (design: Platforms, CPU architecture), so this leg isn't run here; a ${ARCH[platform]} Linux host with a container runtime decides it`);
  }
  const features = variant.features ?? FULL;
  const without = variant.without ?? null;
  const id = `${platform}|${features}|${without ?? ''}`;
  let known = images.get(id);
  if (!known) {
    try { known = { image: built(platform, emulated, features, without, work) }; } catch (error) { known = { error }; }
    images.set(id, known);
  }
  if ('error' in known) throw known.error;
  return known.image;
}
export function recipeAgain(platform: Platform): JsonObject {
  const ran = run(process.execPath, [RECIPE, '--platform', platform], { timeoutMs: BUILD_MS });
  return obj(JSON.parse(lastLine(ran.stdout)) as JsonValue, 'the entry point\'s line, asked a second time');
}

function answered(ran: Ran, calls: number, what: string): JsonObject[] {
  expect(ran.timedOut, `${what}: the run finished within its timeout`).toBe(false);
  expect(ran.status, `${what}: exits 0; stdout: ${ran.stdout.slice(0, 800)}; stderr: ${ran.stderr.slice(-1500)}`).toBe(0);
  const lines = ran.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line; stdout: ${ran.stdout.slice(0, 800)}`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(out['ok'], `${what}: answers the scenario ok: ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((r, i) => obj(r, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(calls);
  return replies;
}
export function showIn(img: Image, work: Work, calls: JsonObject[], what: string, opts: RunOpts = {}): JsonObject[] {
  const ran = inContainer(img, work, ['deep-show', 'run'], { ...opts, input: `${JSON.stringify(scenario(IN.evidence, calls))}\n` });
  return answered(ran, calls.length, `${what} (deep-show run in the ${img.platform} container)`);
}
export function sealRefusalIn(img: Image, work: Work, what: string): JsonObject {
  const ran = inContainer(img, work, ['deep-show', 'run'], { input: `${JSON.stringify(scenario(IN.evidence, [{ call: 'registry' }]))}\n` });
  expect(ran.status, `${what}: deep-show run refuses to start (exit 2); stdout: ${ran.stdout.slice(0, 1000)}; stderr: ${ran.stderr.slice(-1000)}`).toBe(2);
  const lines = ran.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: the refusal is one line`).toBe(1);
  const line = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the refusal line`);
  expect([line['ok'], line['code']], `${what}: the seal's refusal: ${show(line)}`).toEqual([false, 'seal_refused']);
  return line;
}
export function gpuIn(img: Image, work: Work, calls: JsonObject[], what: string, startup: string[] = [], opts: RunOpts = {}): JsonObject[] {
  const ran = inContainer(img, work, ['deep-gpu', 'run', ...startup], { ...opts, input: `${JSON.stringify({ out: IN.out, calls })}\n` });
  return answered(ran, calls.length, `${what} (deep-gpu run ${startup.join(' ')} in the ${img.platform} container)`);
}
export interface DoctorItem { item: string; code: string; level: string; evidence: string; fix: string }
export function doctorIn(img: Image, work: Work, opts: RunOpts = {}): DoctorItem[] {
  const ran = inContainer(img, work, ['deep', 'doctor', '--json'], opts);
  expect(ran.timedOut, 'deep doctor --json in the container finished within its timeout').toBe(false);
  const items = ran.stdout.split('\n').filter((l) => l.trim() !== '').map((l) => { try { return JSON.parse(l) as JsonValue; } catch { return l; } });
  expect(items.filter((i) => !isObject(i)), `deep doctor --json prints one JSON item per line; stderr: ${ran.stderr.slice(-1200)}`).toEqual([]);
  expect(items.length, `deep doctor --json in the container lists items (exit ${ran.status}); stderr: ${ran.stderr.slice(-1200)}`).toBeGreaterThan(0);
  return items.map((i) => { const o = i as JsonObject; return { item: String(o['item']), code: String(o['code']), level: String(o['level']), evidence: String(o['evidence']), fix: String(o['fix']) }; });
}

const binsDir = (): string => { const d = join(WORK_ROOT, `bins-${process.pid}`); mkdirSync(d, { recursive: true }); return d; };
const natives = new Map<string, string>();
export function nativeBin(name: 'deep-show' | 'deep-gpu'): string {
  const known = natives.get(name);
  if (known) return known;
  const args = ['build', '--locked', '--bin', name, ...(name === 'deep-show' ? ['--no-default-features', '--features', FULL] : [])];
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const ran = run('cargo', args, { timeoutMs: BUILD_MS, env });
  if (ran.status === null) blocked(`cargo could not run, so this Mac's own ${name} isn't built: ${lastLine(ran.stderr)}`);
  expect(ran.status, `cargo ${args.join(' ')} builds this Mac's own ${name}: ${ran.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-3000)}`).toBe(0);
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const to = join(binsDir(), name);
  copyFileSync(join(target, 'debug', name), to);
  natives.set(name, to);
  return to;
}
export function useNativeCleanup(): void {
  afterAll(() => { rmSync(join(WORK_ROOT, `bins-${process.pid}`), { recursive: true, force: true }); natives.clear(); });
}
export function showOnMac(evidence: string, calls: JsonObject[], what: string): JsonObject[] {
  const ran = run(nativeBin('deep-show'), ['run'], { timeoutMs: RUN_MS, input: `${JSON.stringify(scenario(evidence, calls))}\n` });
  return answered(ran, calls.length, `${what} (this Mac's own deep-show run)`);
}
export function gpuOnMac(out: string, calls: JsonObject[], what: string, startup: string[] = []): JsonObject[] {
  const ran = run(nativeBin('deep-gpu'), ['run', ...startup], { timeoutMs: RUN_MS, input: `${JSON.stringify({ out, calls })}\n` });
  return answered(ran, calls.length, `${what} (this Mac's own deep-gpu run ${startup.join(' ')})`);
}
export async function onReferenceMac(what: string): Promise<void> {
  const problem = await referenceMacProblem(false);
  if (problem) inconclusive(`${what} is a run of a reference Mac's own build, and this machine isn't one (${problem}); run this file on a reference Mac`);
}

export const FILM = { frames: 288, samples: 576_000, size: [480, 270] as [number, number], frame: 29_400_000 } as const;
export const H264_AAC: JsonObject = { video: { codec: 'h264' }, audio: { codec: 'aac' } };
export const PNG_SEQ: JsonObject = { video: { codec: 'png_seq' }, audio: { codec: 'pcm' } };
export const exportCall = (ask: JsonObject): JsonObject => ({ call: 'export', doc: DOC.a, ...ask });
export const film = (document: JsonObject): JsonObject => present(DOC.a, document);

function synthVoices(): Record<string, Voice> {
  const out: Record<string, Voice> = {};
  for (const [asset, spec] of Object.entries(FIXTURE.recordings)) {
    const x = new Float32Array(spec.samples);
    spec.words.forEach((w, k) => {
      const n = w.end - w.start;
      const hz = 180 + 35 * (k % 7);
      for (let i = 0; i < n; i++) {
        const edge = Math.min(1, i / 240, (n - 1 - i) / 240);
        x[w.start + i] = spec.gain * 0.5 * edge * (Math.sin((2 * Math.PI * hz * i) / RATE) + 0.5 * Math.sin((4 * Math.PI * hz * i) / RATE)) / 1.5;
      }
    });
    const wav = wavF32(x, RATE);
    const pcm = pcmBytes(x);
    out[asset] = { asset, spec, samples: x, wav, sha: sha256(wav), pcm, pcmSha: sha256(pcm) };
  }
  return out;
}
export function stageFilm(evidence: string): JsonObject {
  const filled: Record<string, { sha: string; record: string }> = {};
  for (const v of Object.values(synthVoices())) filled[v.asset] = { sha: putEvidence(evidence, v.wav), record: putEvidence(evidence, fixtureRecord(v)) };
  return filmDocument(filled, putEvidence(evidence, wavF32(musicBed(), RATE)));
}

const FILMS_DIR = join(REPO, 'tests', 'fixtures', 'films');
const GROUPS = ['strokes and paper', 'camera and transitions', 'a figure with controls', 'physics with sound', 'narration with captions and ducking', 'a claim\'s film built from the record'];
export interface FixtureFilm { name: string; document: JsonObject; assets: string[]; frame: number; rate: [number, number]; size: [number, number] }
export function fixtureFilms(): FixtureFilm[] {
  const names = existsSync(FILMS_DIR) ? readdirSync(FILMS_DIR).sort().filter((n) => n !== 'release-still' && existsSync(join(FILMS_DIR, n, 'film.json'))) : [];
  return names.map((name) => {
    const document = obj(JSON.parse(readFileSync(join(FILMS_DIR, name, 'film.json'), 'utf8')) as JsonValue, `${name}/film.json`);
    const rate = arr(obj(document['transport'], `${name}: transport`)['frame_rate'], `${name}: transport.frame_rate`).map((v) => int(v, `${name}: frame_rate`)) as [number, number];
    const size = arr(document['size'], `${name}: size`).map((v) => int(v, `${name}: size`)) as [number, number];
    const dir = join(FILMS_DIR, name, 'assets');
    const assets = existsSync(dir) ? readdirSync(dir).sort().map((f) => join(dir, f)).filter((f) => statSync(f).isFile()) : [];
    return { name, document, assets, frame: (705_600_000 * rate[1]) / rate[0], rate, size };
  });
}
export function stageFixtureFilm(evidence: string, f: FixtureFilm): JsonObject {
  for (const file of f.assets) putEvidence(evidence, readFileSync(file));
  return f.document;
}
export function sixFilmsOrBlocked(found: readonly FixtureFilm[], judged: string): void {
  if (found.length >= 6) return;
  blocked(`tests/fixtures/films holds ${found.length} of the six fixture films (${found.map((f) => f.name).join(', ') || 'none'}); ${judged}; the films of ${GROUPS.slice(found.length).join(', ')} aren't there (#77 adds them), and a film that isn't there never passes`);
}

export function delivered(reply: JsonObject, what: string): JsonObject {
  expect(reply['outcome'], `${what} is delivered: ${show(reply)}`).toBe('exported');
  return obj(reply['receipt'], `${what}: receipt`);
}
export const hashesOf = (receipt: JsonObject, what: string): string[] => arr(receipt['frame_hashes'], `${what}: receipt.frame_hashes`).map((h, i) => str(h, `${what}: frame_hashes[${i}]`));
export const mentions = (value: JsonValue | undefined, word: string): boolean => new RegExp(`(^|[^a-z0-9])${word}($|[^a-z0-9])`, 'i').test(JSON.stringify(value ?? null));
export function blockedOnce(reply: JsonObject, what: string): JsonObject {
  expect([reply['outcome'], reply['state']], `${what} is BLOCKED: ${show(reply)}`).toEqual(['blocked', 'BLOCKED']);
  expect(reply['frames_drawn'], `${what}: no frame is drawn: ${show(reply)}`).toBe(0);
  const asks = arr(reply['asks'], `${what}: asks`).map((a, i) => obj(a, `${what}: asks[${i}]`));
  expect(asks.length, `${what}: one unblock ask: ${show(reply)}`).toBe(1);
  const ask = asks[0]!;
  expect(ask['kind'], `${what}: the ask is an unblock ask: ${show(ask)}`).toBe('unblock');
  expect(str(ask['about'], `${what}: the ask's about`).trim(), `${what}: the ask says what it is about`).not.toBe('');
  expect(str(ask['ask'], `${what}: the ask's words`).trim(), `${what}: the ask says what to do`).not.toBe('');
  return ask;
}

export interface Download { url: string; bytes: number; sha256: string; to: string }
export interface Fetched { file: string; download: Download; blocked: JsonObject }
export function downloadOf(ask: JsonObject, what: string): Download {
  const d = obj(ask['download'], `${what}: the ask's download`);
  const url = str(d['url'], `${what}: download.url`);
  const bytes = int(d['bytes'], `${what}: download.bytes`);
  const digest = str(d['sha256'], `${what}: download.sha256`);
  const to = str(d['to'], `${what}: download.to`);
  expect(/^https?:\/\/[^\s/]+\/\S+$/.test(url), `${what}: the ask names the download by its URL: ${url}`).toBe(true);
  expect(bytes, `${what}: the ask names the download's size in bytes`).toBeGreaterThan(0);
  expect(digest, `${what}: download.sha256 is 64 lower-case hex digits`).toMatch(/^[0-9a-f]{64}$/);
  expect(isAbsolute(to), `${what}: download.to is an absolute path in the container: ${to}`).toBe(true);
  return { url, bytes, sha256: digest, to };
}
async function fetchOnce(d: Download): Promise<string> {
  const file = join(DOWNLOADS, d.sha256);
  if (!existsSync(file)) {
    const how = `answer the ask yourself: run again with DEEP_230_FETCH_OPENH264=yes, which lets this suite fetch it once, or put the file at target/acceptance-230-downloads/${d.sha256}`;
    if (process.env['DEEP_230_FETCH_OPENH264'] !== 'yes') blocked(`OpenH264 isn't fetched: the download ${d.url} (${d.bytes} bytes) waits on its ask; ${how}`);
    let body: Buffer;
    try {
      const answer = await fetch(d.url, { signal: AbortSignal.timeout(300_000) }); // deadline: a download that stalls must end as BLOCKED
      if (!answer.ok) throw Error(`the server answered ${answer.status}`);
      body = Buffer.from(await answer.arrayBuffer());
    } catch (e) {
      return blocked(`OpenH264 isn't fetched: the download ${d.url} (${d.bytes} bytes) didn't arrive (${(e as Error).message}); ${how}`);
    }
    mkdirSync(DOWNLOADS, { recursive: true });
    writeFileSync(`${file}.part`, body);
    renameSync(`${file}.part`, file);
  }
  const body = readFileSync(file);
  expect(body.length, `the download ${d.url} is the size its ask names`).toBe(d.bytes);
  expect(sha256(body), `the download ${d.url} hashes to the SHA-256 its ask names`).toBe(d.sha256);
  return file;
}
const asked = new Map<Platform, JsonObject>();
export function h264Blocked(img: Image, work: Work): JsonObject {
  const known = asked.get(img.platform);
  if (known) return known;
  const [shown, reply] = showIn(img, work, [film(stageFilm(work.evidence)), exportCall({ out: `${IN.out}/film.mp4`, ...H264_AAC })], 'the H.264 export without OpenH264 fetched');
  expect(shown!['outcome'], `the 12 s fixture film is presented: ${show(shown)}`).toBe('presented');
  asked.set(img.platform, reply!);
  return reply!;
}
export async function openh264(img: Image, work: () => Work): Promise<Fetched> {
  const reply = h264Blocked(img, work());
  const what = 'the H.264 export without OpenH264 fetched';
  const download = downloadOf(blockedOnce(reply, what), what);
  return { file: await fetchOnce(download), download, blocked: reply };
}

export function rgbaOfBgra(bytes: Uint8Array, size: [number, number], what: string): Picture {
  expect(bytes.length, `${what}: a BGRA8 frame of ${size[0]} × ${size[1]}`).toBe(size[0] * size[1] * 4);
  const rgba = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 4) { rgba[i] = bytes[i + 2]!; rgba[i + 1] = bytes[i + 1]!; rgba[i + 2] = bytes[i]!; rgba[i + 3] = bytes[i + 3]!; }
  return { width: size[0], height: size[1], rgba };
}
export function encodePng(p: Picture): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(p.width, 0); head.writeUInt32BE(p.height, 4); head[8] = 8; head[9] = 6;
  const rows = Buffer.alloc((p.width * 4 + 1) * p.height);
  for (let y = 0; y < p.height; y++) Buffer.from(p.rgba.buffer, p.rgba.byteOffset + y * p.width * 4, p.width * 4).copy(rows, y * (p.width * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

export const SHOWN = process.env['DEEP_230_SHOWN'] ? resolve(REPO, process.env['DEEP_230_SHOWN']) : null;
export function keep(name: string, bytes: Uint8Array | string): void {
  if (!SHOWN) return;
  mkdirSync(SHOWN, { recursive: true });
  writeFileSync(join(SHOWN, name), bytes);
}
export const archOf = (platform: Platform): string => platform.split('/')[1]!;

export function loadProblem(): string | null {
  const load = loadavg()[0];
  const cores = availableParallelism();
  if (load === undefined || !Number.isFinite(load)) return 'the machine\'s load can\'t be read';
  return load > cores ? `the one-minute load is ${load.toFixed(1)}, above the ${cores} cores` : null;
}

export const hostPath = (w: Work, inside: string): string => join(w.dir, inside.slice(IN.dir.length + 1));
export interface Suite { parts: Record<string, JsonObject>; result: string; record: JsonObject; file: string; asks: JsonValue[] }
export function suiteOf(reply: JsonObject, read: (path: string) => string, what: string): Suite {
  const parts: Record<string, JsonObject> = {};
  for (const p of arr(reply['parts'], `${what}: parts`)) { const o = obj(p, `${what}: a part`); parts[str(o['part'], `${what}: part`)] = o; }
  const file = read(str(reply['record'], `${what}: record`));
  expect(existsSync(file), `${what}: the suite wrote this GPU's record`).toBe(true);
  return { parts, result: str(reply['result'], `${what}: result`), record: obj(JSON.parse(readFileSync(file, 'utf8')) as JsonValue, `${what}: the record`), file, asks: arr(reply['asks'] ?? [], `${what}: asks`) };
}
export const GPU_SUITE: JsonObject = { call: 'seam_suite', seam: 'gpu' };
export function suiteIn(img: Image, w: Work, what: string, opts: RunOpts = {}, records: string[] = []): Suite {
  const call = records.length ? { ...GPU_SUITE, records } : GPU_SUITE;
  return suiteOf(gpuIn(img, w, [call], what, [], opts)[0]!, (path) => hostPath(w, path), what);
}

const PARITY = join(REPO, 'tests', 'acceptance', '140', 'view', 'fixtures', 'parity', 'gpu');
export const CASES = ['figure-2d', 'scene3d-glow-shadows', 'film-frame'];
export const CASE_3D = 'scene3d-glow-shadows';
export interface Snapshot { record: JsonObject; out: string }
export function snapshotsIn(img: Image, w: Work, opts: RunOpts = {}): Snapshot[] {
  cpSync(PARITY, join(w.dir, 'parity'), { recursive: true });
  const calls = CASES.map((c) => ({ call: 'snapshot', scene: inWork('parity/live-headless.scene'), case: c }));
  return gpuIn(img, w, calls, 'the headless snapshot of each case', ['--headless'], opts).map((r, i) => ({ record: obj(r['record'], `snapshot ${CASES[i]}: record (${show(r)})`), out: w.out }));
}
export const layersOf = (record: JsonObject): JsonObject[] => arr(record['layers'], 'record.layers').map((l) => obj(l, 'a layer'));
export const drawnBits = (s: Snapshot): JsonValue[] => [s.record['evaluated'] ?? null, s.record['items'] ?? null, s.record['gpu'] ?? null, layersOf(s.record).map((l) => l['png'] ?? null)];
