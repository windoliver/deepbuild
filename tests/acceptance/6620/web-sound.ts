import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { expect } from 'vitest';
import { REPO, blocked, sha256, tempFolder } from './helpers.ts';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const FLICKS = 705_600_000;
const RATE = 48_000;
const SECONDS = 1;
const FRAMES = SECONDS * RATE;
const CHANNELS = 2;
const WORKLET_BLOCK = 128;
const SHOW = 'deep-show';
const DOC = '01JB662D000000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { ...YOU, ppid: 3001 }];

let built: string | undefined;
function deepShow(): string {
  if (built) return built;
  const lent = process.env['DEEP_BIN_DIR'];
  if (lent && existsSync(join(lent, SHOW))) return (built = join(lent, SHOW));
  const env = { CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...process.env };
  const ran = spawnSync('cargo', ['build', '--locked', '--bin', SHOW], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (ran.status !== 0) blocked(`${SHOW} doesn't build here: ${(ran.error?.message ?? ran.stderr ?? '').slice(-3000)}`);
  const target = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
  const bin = join(tempFolder('bin'), SHOW);
  copyFileSync(join(target, 'debug', SHOW), bin, constants.COPYFILE_FICLONE);
  return (built = bin);
}

function replies(evidence: string, docs: JsonObject, calls: JsonObject[], what: string): JsonObject[] {
  const scenario = { evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs, calls };
  const ran = spawnSync(deepShow(), ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  const said = `exit ${String(ran.status)}; stdout: ${(ran.stdout ?? '').slice(0, 1500)}; stderr: ${(ran.error?.message ?? ran.stderr ?? '').slice(-1500)}`;
  expect(ran.status, `${what}: deep-show run answers; ${said}`).toBe(0);
  const answer = JSON.parse(ran.stdout) as { ok?: boolean; replies?: JsonObject[] };
  expect(answer.ok === true && answer.replies?.length === calls.length, `${what}: deep-show run answers each call; ${said}`).toBe(true);
  return answer.replies!;
}

const stored = (evidence: string, sha: string): string => join(evidence, sha.slice(0, 2), sha.slice(2));
function putInStore(evidence: string, bytes: Buffer): string {
  const sha = sha256(bytes);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(stored(evidence, sha), bytes);
  return sha;
}

function brightSound(): Buffer {
  const pitches = [[440, 6_300], [660, 9_100]] as const;
  const wav = Buffer.alloc(44 + FRAMES * CHANNELS * 2);
  wav.write('RIFF', 0, 'latin1');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8, 'latin1');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(CHANNELS, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * CHANNELS * 2, 28);
  wav.writeUInt16LE(CHANNELS * 2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'latin1');
  wav.writeUInt32LE(wav.length - 44, 40);
  for (let frame = 0; frame < FRAMES; frame++) {
    pitches.forEach(([low, high], channel) => {
      const turn = (2 * Math.PI * frame) / RATE;
      wav.writeInt16LE(Math.round(32_767 * (0.4 * Math.sin(low * turn) + 0.3 * Math.sin(high * turn))), 44 + 2 * (frame * CHANNELS + channel));
    });
  }
  return wav;
}

type Oversample = 2 | 4;
function pieceOfOneStrip(sound: string, oversample?: Oversample): JsonObject {
  const shaper = { kind: 'shaper', curve: 'tanh', drive: 18, mix: 1, oversample: oversample ?? 4 };
  return {
    format: 1, id: DOC, profile: 'film', title: 'One strip through a bus', description: 'A piece of one sound on one bus, exported to the web.',
    size: [320, 180], camera: 'cam', budget: { class: 'figure' }, transport: { span: `${SECONDS}s`, frame_rate: [30, 1], sample_rate: RATE },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
      dot: { id: 'dot', kind: 'rect@1', name: 'Dot', role: 'part', order: 'a1', params: { box: [0, 60, 12, 12], paint: { fill: { role: 'accent' } } }, at: { pos: [0, 0, 0] } },
    },
    drivers: { walk: { target: 'items/dot/at/pos/0', expr: '10 + 8 * t', vars: { t: 'time' } } },
    strips: { tone: { track: 1, src: { asset: sound }, start: 0, in: 0, out: SECONDS * FLICKS, bus: 'driven' } },
    buses: { driven: { gain: -6, out: 'master', ...(oversample ? { processors: ['drive'] } : {}) } },
    ...(oversample ? { processors: { drive: shaper } } : {}),
    assets: { tone: { sha256: sound, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #6620 acceptance tests at test time.' } } },
  };
}

const samplesOf = (bytes: Uint8Array): Float32Array => new Float32Array(new Uint8Array(bytes).buffer);

function mixedByTheApp(evidence: string, document: JsonObject, what: string): Float32Array {
  const [reply] = replies(evidence, {}, [{ call: 'media_mix', doc: document, segments: [{ from: 0, to: SECONDS * FLICKS, write: true }] }], what);
  const mix = reply!['mix'] as { sample_rate: number; channels: number; segments: { first: number; frames: number; sha256: string; wav: string }[] } | undefined;
  const segment = mix?.segments?.[0];
  expect([mix?.sample_rate, mix?.channels, segment?.first, segment?.frames], `${what}: media_mix answers the whole second: ${JSON.stringify(reply).slice(0, 900)}`).toEqual([RATE, CHANNELS, 0, FRAMES]);
  const pcm = readFileSync(stored(evidence, segment!.wav)).subarray(-FRAMES * CHANNELS * 4);
  expect(sha256(pcm), `${what}: the written samples are those media_mix hashed`).toBe(segment!.sha256);
  const samples = samplesOf(pcm);
  expect(samples.some((sample) => Math.abs(sample) > 0.1), `${what}: the app's mix sounds`).toBe(true);
  return samples;
}

interface Bundle { module: Buffer; plan: Buffer; sounds: [string, Buffer][] }
interface Manifest {
  files: { path: string; sha256: string; inflated?: { sha256: string } }[];
  sound?: { module: string; plan: string; files: string[] };
}
function exportedToTheWeb(evidence: string, document: JsonObject, what: string): Bundle {
  const out = join(tempFolder('bundle'), 'bundle');
  const [shown, exported] = replies(evidence, { [DOC]: { panel: 'main' } }, [
    { call: 'deep show', peer: YOU, doc: DOC, document, include: ['issues'] },
    { call: 'export', doc: DOC, out, video: { codec: 'web' } },
  ], what);
  expect(shown!['outcome'], `${what} is presented: ${JSON.stringify(shown).slice(0, 1500)}`).toBe('presented');
  if (exported!['code'] === 'software_adapter_unavailable') blocked(`the web export draws its fallback page's stills, and no adapter draws here: ${JSON.stringify(exported).slice(0, 600)}`);
  expect(exported!['outcome'], `${what} is exported with codec web: ${JSON.stringify(exported).slice(0, 1500)}`).toBe('exported');
  const page = readFileSync(join(out, 'index.html'), 'utf8');
  const manifest = JSON.parse(/<script type="application\/json" id="deep-bundle">([\s\S]*?)<\/script>/.exec(page)?.[1] ?? 'null') as Manifest | null;
  const sound = manifest?.sound;
  expect(sound, `${what}: the bundle's index page names its sound`).toBeDefined();
  const fileOf = (sha: string): Buffer => {
    const file = manifest!.files.find((listed) => (listed.inflated?.sha256 ?? listed.sha256) === sha);
    expect(file, `${what}: the bundle holds ${sha}`).toBeDefined();
    const kept = readFileSync(join(out, file!.path));
    const bytes = file!.inflated ? gunzipSync(kept) : kept;
    expect(sha256(bytes), `${what}: ${file!.path} holds the bytes it is named for`).toBe(sha);
    return bytes;
  };
  return { module: fileOf(sound!.module), plan: fileOf(sound!.plan), sounds: sound!.files.map((sha) => [sha, fileOf(sha)]) };
}

interface SoundModule {
  memory: WebAssembly.Memory;
  deep_sound_alloc(length: number): number;
  deep_sound_free(at: number, length: number): void;
  deep_sound_held(at: number, length: number): bigint;
  deep_sound_source(nameAt: number, nameLength: number, heldAt: number, heldLength: number): number;
  deep_sound_plan(at: number, length: number): bigint;
  deep_sound_seek(sample: number): void;
  deep_sound_render(frames: number): number;
}
const opened = (module: Buffer): SoundModule => new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(module)), {}).exports as unknown as SoundModule;
function given(sound: SoundModule, bytes: Uint8Array): [number, number] {
  const at = sound.deep_sound_alloc(bytes.length);
  new Uint8Array(sound.memory.buffer, at, bytes.length).set(bytes);
  return [at, bytes.length];
}
function taken(sound: SoundModule, packed: bigint, what: string): Uint8Array {
  const [at, length] = [Number((packed >> 32n) & 0xffffffffn), Number(packed & 0x7fffffffn)];
  const bytes = new Uint8Array(sound.memory.buffer, at, length).slice();
  sound.deep_sound_free(at, length);
  expect(packed & 0x80000000n, `${what}: ${Buffer.from(bytes).toString('utf8').slice(0, 600)}`).toBe(0n);
  return bytes;
}

function renderedByTheBundle(bundle: Bundle, what: string): Float32Array {
  const [page, worklet] = [opened(bundle.module), opened(bundle.module)];
  for (const [name, file] of bundle.sounds) {
    const held = taken(page, page.deep_sound_held(...given(page, file)), `${what}: the page's module decodes ${name}`);
    expect(worklet.deep_sound_source(...given(worklet, Buffer.from(name, 'latin1')), ...given(worklet, held)), `${what}: the worklet's module takes ${name}`).toBe(1);
  }
  taken(worklet, worklet.deep_sound_plan(...given(worklet, bundle.plan)), `${what}: the worklet's module takes the plan`);
  const samples = new Float32Array(FRAMES * CHANNELS);
  for (let frame = 0; frame < FRAMES; frame += WORKLET_BLOCK) {
    worklet.deep_sound_seek(frame);
    const at = worklet.deep_sound_render(WORKLET_BLOCK);
    samples.set(new Float32Array(worklet.memory.buffer, at, WORKLET_BLOCK * CHANNELS), frame * CHANNELS);
  }
  return samples;
}

export function differencesFromTheApp(oversample?: Oversample): string[] {
  const what = oversample ? `oversample ${oversample}` : 'no shaper';
  const evidence = tempFolder('evidence');
  const document = pieceOfOneStrip(putInStore(evidence, brightSound()), oversample);
  const app = mixedByTheApp(evidence, document, what);
  const web = renderedByTheBundle(exportedToTheWeb(evidence, document, what), what);
  const [appBits, webBits] = [new Uint32Array(app.buffer), new Uint32Array(web.buffer)];
  const differing = [...appBits.keys()].filter((at) => appBits[at] !== webBits[at]);
  const first = differing[0];
  if (first === undefined) return [];
  const place = `sample ${Math.floor(first / CHANNELS)} of the ${first % CHANNELS === 0 ? 'left' : 'right'} channel`;
  return [`${what}: ${place} is the first that differs: the bundle's module renders ${web[first]}, the app's mix holds ${app[first]}; ${differing.length} of ${app.length} differ`];
}
