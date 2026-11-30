import { createHash } from 'node:crypto';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonMap = { [key: string]: Json };

export const MIB = 1_048_576;
export const RATE = 48_000;
export const BLOCK_FRAMES = 480;
export const MIX_CHANNELS = 2;
export const SILENCE = 2 ** -20;
export const ACROSS_ARCHITECTURES_DBFS = -96;
export const FORMAT_CODE = 'web.audio_format';
export const UNDECODED_CODE = 'web.audio_undecoded';
export const CAP_CODE = 'web.audio_max';
export const STARVED_GAP_MS = 100;
export const CLOCK_RESOLUTION_MS = 0.2;

export const isMap = (value: Json | undefined): value is JsonMap => typeof value === 'object' && value !== null && !Array.isArray(value);
export const whole = (value: Json | undefined): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
export const brief = (value: Json | undefined, most = 600): string => (JSON.stringify(value) ?? 'undefined').slice(0, most);
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const inMib = (bytes: number): string => `${Number((bytes / MIB).toFixed(3))} MiB`;
const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

export interface Named { name: string; file: string }
export interface Sound extends Named { decoded: readonly number[] }
export interface StoredFile { path: string; sha256: string; bytes: number; inflated: string | null }

export const pcm16Bytes = (frames: number, channels: number): number => frames * channels * 2;

export function storedFiles(receipt: JsonMap): StoredFile[] {
  const files = Array.isArray(receipt['files']) ? receipt['files'].filter(isMap) : [];
  return files.flatMap((entry) => {
    const { path, sha256: hash, bytes, inflated } = entry;
    if (typeof path !== 'string' || typeof hash !== 'string' || !whole(bytes)) return [];
    const named = isMap(inflated) && typeof inflated['sha256'] === 'string' ? inflated['sha256'] : null;
    return [{ path, sha256: hash, bytes, inflated: named }];
  });
}

export const carrierOf = (files: readonly StoredFile[], file: string): StoredFile | null => files.find((entry) => (entry.inflated ?? entry.sha256) === file) ?? null;

export function receiptAudioFailures(receipt: JsonMap, want: readonly Sound[], what: string): string[] {
  const audio = receipt['audio'];
  if (!isMap(audio)) return [`${what}: the receipt has no audio: {files, bytes, decoded_bytes}; it holds ${Object.keys(receipt).join(', ')}`];
  const failures: string[] = [];
  const listed = Array.isArray(audio['files']) ? audio['files'].filter(isMap) : null;
  if (!listed || listed.length !== (audio['files'] as Json[]).length) failures.push(`${what}: the receipt's audio.files is not a list of {file, bytes, decoded_bytes}: ${brief(audio['files'], 300)}`);
  for (const key of ['bytes', 'decoded_bytes']) if (!whole(audio[key])) failures.push(`${what}: the receipt's audio.${key} is not a whole number of bytes: ${brief(audio[key])}`);
  if (!listed) return failures;
  const stored = storedFiles(receipt);
  let bytes = 0;
  let decoded = 0;
  for (const sound of want) {
    const rows = listed.filter((row) => row['file'] === sound.file);
    if (rows.length !== 1) {
      failures.push(`${what}: the receipt's audio.files lists ${sound.name} (${sound.file}) ${plural(rows.length, 'time')}, not once`);
      continue;
    }
    const row = rows[0]!;
    const carrier = carrierOf(stored, sound.file);
    if (!carrier) failures.push(`${what}: no file of the receipt carries ${sound.name} (${sound.file}) by hash`);
    else if (row['bytes'] !== carrier.bytes) failures.push(`${what}: the receipt's audio lists ${sound.name} (${sound.file}) at ${brief(row['bytes'])} bytes; the bundle stores it in ${carrier.bytes} (${carrier.path})`);
    if (!whole(row['decoded_bytes']) || !sound.decoded.includes(row['decoded_bytes'])) failures.push(`${what}: the receipt's audio lists ${sound.name} (${sound.file}) at ${brief(row['decoded_bytes'])} decoded bytes, not ${sound.decoded.join(' or ')} (its frames × channels × the bytes of a sample)`);
    if (whole(row['bytes'])) bytes += row['bytes'];
    if (whole(row['decoded_bytes'])) decoded += row['decoded_bytes'];
  }
  for (const row of listed) if (!want.some((sound) => sound.file === row['file'])) failures.push(`${what}: the receipt's audio.files lists ${brief(row['file'])}, which no strip of the piece names`);
  if (whole(audio['bytes']) && audio['bytes'] !== bytes) failures.push(`${what}: the receipt's audio.bytes is ${audio['bytes']}, and its files' bytes sum to ${bytes}`);
  if (whole(audio['decoded_bytes']) && audio['decoded_bytes'] !== decoded) failures.push(`${what}: the receipt's audio.decoded_bytes is ${audio['decoded_bytes']}, and its files' decoded bytes sum to ${decoded}`);
  return failures;
}

const refusedEntries = (reply: JsonMap): JsonMap[] => (Array.isArray(reply['refused']) ? reply['refused'].filter(isMap) : []);

function notRefused(reply: JsonMap, what: string): string | null {
  if (reply['outcome'] === 'refused') return null;
  if (reply['outcome'] !== 'exported') return `${what}: the export answers ${brief(reply, 500)}, not a refusal`;
  const receipt = isMap(reply['receipt']) ? reply['receipt'] : {};
  return `${what}: the export is delivered, not refused; its receipt lists audio ${brief(receipt['audio'], 400)} in ${brief(receipt['bytes'])} bytes`;
}

export function formatRefusalFailures(reply: JsonMap, sound: Named, what: string): string[] {
  const delivered = notRefused(reply, `${what}: the file ${sound.name} (${sound.file})`);
  if (delivered) return [delivered];
  const entry = refusedEntries(reply).find((row) => row['code'] === FORMAT_CODE && row['file'] === sound.file);
  if (!entry) return [`${what}: no refusal ${FORMAT_CODE} names the file ${sound.name} (${sound.file}): ${brief(reply['refused'] ?? reply, 800)}`];
  const fix = entry['fix'];
  return typeof fix === 'string' && fix.includes('FLAC') ? [] : [`${what}: the refusal of the file ${sound.name} (${sound.file}) gives no fix that names FLAC: its fix is ${brief(fix)}`];
}

export function unnamedFailures(reply: JsonMap, sound: Named, what: string): string[] {
  return refusedEntries(reply).some((row) => row['file'] === sound.file) ? [`${what}: a refusal names the file ${sound.name} (${sound.file}), which ships as it is: ${brief(reply['refused'], 800)}`] : [];
}

export function undecodedRefusalFailures(reply: JsonMap, sound: Named, what: string): string[] {
  const delivered = notRefused(reply, what);
  if (delivered) return [delivered];
  const entry = refusedEntries(reply).find((row) => row['code'] === UNDECODED_CODE && row['file'] === sound.file);
  return entry ? [] : [`${what}: no refusal ${UNDECODED_CODE} names the file ${sound.name} (${sound.file}): ${brief(reply['refused'] ?? reply, 800)}`];
}

export interface Largest extends Named { decoded: number }

export function capRefusalFailures(reply: JsonMap, want: { largest: readonly Largest[]; total: number }, what: string): string[] {
  const delivered = notRefused(reply, what);
  if (delivered) return [delivered];
  const entry = refusedEntries(reply).find((row) => row['code'] === CAP_CODE);
  if (!entry) return [`${what}: no refusal ${CAP_CODE}: ${brief(reply['refused'] ?? reply, 800)}`];
  const failures: string[] = [];
  if (entry['decoded_bytes'] !== want.total) failures.push(`${what}: the refusal names ${brief(entry['decoded_bytes'])} decoded bytes, not ${want.total} (${inMib(want.total)})`);
  const largest = Array.isArray(entry['largest']) ? entry['largest'].filter(isMap) : null;
  if (!largest || largest.length !== want.largest.length || largest.length !== (entry['largest'] as Json[]).length) {
    failures.push(`${what}: the refusal's largest is not its ${want.largest.length} largest files, each {file, decoded_bytes}, the largest first: ${brief(entry['largest'], 500)}`);
    return failures;
  }
  want.largest.forEach((file, place) => {
    const got = largest[place]!;
    if (got['file'] !== file.file || got['decoded_bytes'] !== file.decoded) failures.push(`${what}: the refusal's largest[${place}] is ${brief(got, 200)}, not ${file.name} (${file.file}) at ${file.decoded} decoded bytes (${inMib(file.decoded)})`);
  });
  return failures;
}

export function namesFailures(reply: JsonMap, word: string, what: string): string[] {
  if (reply['outcome'] !== 'refused') return [`${what}: the export answers ${brief(reply['outcome'])}, not a refusal: ${brief(reply, 400)}`];
  return brief(reply, 100_000).includes(word) ? [] : [`${what}: the refusal doesn't name ${word}: ${brief(reply, 800)}`];
}

export interface Difference { sample: number; frame: number; channel: number; left: number | null; right: number | null }

export function firstDifference(left: Uint8Array, right: Uint8Array, channels: number): Difference | null {
  const a = Buffer.from(left.buffer, left.byteOffset, left.byteLength);
  const b = Buffer.from(right.buffer, right.byteOffset, right.byteLength);
  if (a.length === b.length && a.equals(b)) return null;
  const common = Math.min(a.length, b.length) >> 2;
  let sample = 0;
  while (sample < common && a.readUInt32LE(4 * sample) === b.readUInt32LE(4 * sample)) sample++;
  const at = (bytes: Buffer): number | null => (4 * sample + 4 <= bytes.length ? bytes.readFloatLE(4 * sample) : null);
  return { sample, frame: Math.floor(sample / channels), channel: sample % channels, left: at(a), right: at(b) };
}

export function pcmFailures(sound: Named, worker: Uint8Array, player: Uint8Array, channels: number, what: string): string[] {
  const difference = firstDifference(player, worker, channels);
  if (!difference) return [];
  const shown = (value: number | null): string => (value === null ? 'missing' : String(value));
  return [`${what}: the file ${sound.name} (${sound.file}) differs first at sample ${difference.sample} (frame ${difference.frame}, channel ${difference.channel}): ${shown(difference.left)} as the player decodes it, ${shown(difference.right)} as the decode worker does; the player's ${player.byteLength >> 2} samples hash to ${sha256(player)}, the worker's ${worker.byteLength >> 2} to ${sha256(worker)}`];
}

export function floats(bytes: Uint8Array): Float32Array {
  const out = new Float32Array(bytes.byteLength >> 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < out.length; i++) out[i] = view.getFloat32(4 * i, true);
  return out;
}

export function loudest(samples: Float32Array): number {
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  return peak;
}

export function peakDbfs(a: Float32Array, b: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < a.length && i < b.length; i++) peak = Math.max(peak, Math.abs(a[i]! - b[i]!));
  return peak === 0 ? Number.NEGATIVE_INFINITY : 20 * Math.log10(peak);
}

export const dbfs = (peak: number): string => (peak === Number.NEGATIVE_INFINITY ? 'no difference (equal sample for sample)' : `${peak.toFixed(2)} dBFS`);

export interface Measured { peak: number | null; failures: string[] }

export function measuredMix(app: Uint8Array, player: Uint8Array | null, what: string): Measured {
  if (!player) return { peak: null, failures: [`${what}: the player holds no mix of the span (probe({mix}) answers null), so nothing of it reached the output`] };
  if (player.byteLength !== app.byteLength) return { peak: null, failures: [`${what}: the player's mix of the span is ${player.byteLength} bytes, the app's ${app.byteLength}`] };
  const [heard, wanted] = [floats(player), floats(app)];
  if (loudest(wanted) <= SILENCE) return { peak: null, failures: [`${what}: the app's own mix of the span is silence, so the span proves nothing`] };
  if (loudest(heard) <= SILENCE) return { peak: null, failures: [`${what}: the player's mix of the span is silence (its loudest sample is ${loudest(heard)}), where the app's reaches ${loudest(wanted)}`] };
  return { peak: peakDbfs(heard, wanted), failures: [] };
}

export const acrossArchitectures = (peak: number): boolean => peak <= ACROSS_ARCHITECTURES_DBFS;

const blockBytes = (channels: number): number => BLOCK_FRAMES * channels * 4;

export function blockHashes(pcm: Uint8Array, channels = MIX_CHANNELS): string[] {
  const size = blockBytes(channels);
  const out: string[] = [];
  for (let at = 0; at + size <= pcm.byteLength; at += size) out.push(sha256(pcm.subarray(at, at + size)));
  return out;
}

export function blockFailures(loaded: Uint8Array | null, unloaded: Uint8Array | null, first: number, frames: number, what: string): string[] {
  const bytes = frames * MIX_CHANNELS * 4;
  if (!unloaded || unloaded.byteLength !== bytes) return [`${what}: the player holds ${unloaded ? `${unloaded.byteLength} bytes` : 'no mix'} of the span played without the load, not its ${frames} frames`];
  if (!loaded || loaded.byteLength !== bytes) return [`${what}: the player holds ${loaded ? `${loaded.byteLength} bytes` : 'no mix'} of the span played under the load, not its ${frames} frames`];
  const size = blockBytes(MIX_CHANNELS);
  const failures: string[] = [];
  const [under, without] = [blockHashes(loaded), blockHashes(unloaded)];
  const silent = without.findIndex((_, block) => loudest(floats(unloaded.subarray(block * size, (block + 1) * size))) <= SILENCE);
  if (silent >= 0) failures.push(`${what}: without the load, the 10 ms block ${silent} (frames ${first + silent * BLOCK_FRAMES} to ${first + (silent + 1) * BLOCK_FRAMES}) is silence, where every stem sounds`);
  const block = under.findIndex((hash, at) => hash !== without[at]);
  if (block >= 0) {
    const difference = firstDifference(loaded.subarray(block * size, (block + 1) * size), unloaded.subarray(block * size, (block + 1) * size), MIX_CHANNELS)!;
    failures.push(`${what}: the 10 ms block ${block} (frames ${first + block * BLOCK_FRAMES} to ${first + (block + 1) * BLOCK_FRAMES}) hashes to ${under[block]} under the load and ${without[block]} without it; its frame ${first + block * BLOCK_FRAMES + difference.frame}, channel ${difference.channel}, is ${String(difference.left)} against ${String(difference.right)}; ${under.filter((hash, at) => hash !== without[at]).length} of ${under.length} blocks differ`);
  }
  return failures;
}

export function underrunsOf(probe: Json | undefined): number | string {
  const audio = isMap(probe) ? probe['audio'] : undefined;
  if (!isMap(audio)) return `probe() answers no audio: {sample_rate, files, underruns}; it holds ${isMap(probe) ? Object.keys(probe).join(', ') : brief(probe)}`;
  return whole(audio['underruns']) ? audio['underruns'] : `probe().audio.underruns is not a whole number: ${brief(audio['underruns'])}`;
}

export function underrunFailures(before: number | string, after: number | string, what: string): string[] {
  if (typeof before === 'string') return [`${what}: ${before}`];
  if (typeof after === 'string') return [`${what}: ${after}`];
  const count = after - before;
  return count === 0 ? [] : [`${what}: the player counts ${plural(count, 'underrun')}, not 0 (${before} before, ${after} after)`];
}

export interface PlayerFile extends Named { sample_rate: number; channels: number; frames: number }

export function playerFilesFailures(probe: Json | undefined, want: readonly PlayerFile[], what: string): string[] {
  const audio = isMap(probe) ? probe['audio'] : undefined;
  if (!isMap(audio)) return [`${what}: probe() answers no audio: {sample_rate, files, underruns}; it holds ${isMap(probe) ? Object.keys(probe).join(', ') : brief(probe)}`];
  const failures: string[] = [];
  if (audio['sample_rate'] !== RATE) failures.push(`${what}: probe().audio.sample_rate is ${brief(audio['sample_rate'])}, not ${RATE}`);
  const files = audio['files'];
  if (!isMap(files)) return [...failures, `${what}: probe().audio.files is not {<file SHA-256>: {sample_rate, channels, frames}}: ${brief(files, 300)}`];
  for (const sound of want) {
    const held = files[sound.file];
    if (!isMap(held)) {
      failures.push(`${what}: probe().audio.files holds no ${sound.name} (${sound.file}): the player hasn't decoded it`);
      continue;
    }
    for (const key of ['sample_rate', 'channels', 'frames'] as const) if (held[key] !== sound[key]) failures.push(`${what}: the player decoded ${sound.name} (${sound.file}) to ${key} ${brief(held[key])}, the decode worker to ${sound[key]}`);
  }
  for (const file of Object.keys(files)) if (!want.some((sound) => sound.file === file)) failures.push(`${what}: probe().audio.files holds ${file}, which no strip of the piece names`);
  return failures;
}

export function decodedInWorker(workers: Json | undefined, file: string, show: number): boolean {
  const list = Array.isArray(workers) ? workers.filter(isMap) : [];
  return list.some((worker) => worker['role'] === 'decode_worker' && whole(worker['pid']) && worker['pid'] > 0 && worker['pid'] !== show
    && Array.isArray(worker['jobs']) && worker['jobs'].filter(isMap).some((job) => job['op'] === 'decode' && job['file'] === file));
}

export function workerDecodeFailures(workers: Json | undefined, sounds: readonly Named[], show: number, what: string): string[] {
  return sounds.filter((sound) => !decodedInWorker(workers, sound.file, show)).map((sound) => `${what}: no decode worker of the run decoded ${sound.name} (${sound.file}): ${brief(workers, 500)}`);
}

export interface Settled { player: boolean; ready: boolean; notices: string[] }

export function stoppedFailures(state: Settled, sound: Named, path: string | null, what: string): string[] {
  const failures: string[] = [];
  if (state.ready) failures.push(`${what}: the player is ready, with ${sound.name} (${sound.file}) in its bundle`);
  const names = (text: string): boolean => text.includes(sound.file) || (path !== null && text.includes(path));
  if (!state.notices.some(names)) failures.push(`${what}: no notice names the file ${sound.name} (${sound.file}${path === null ? '' : `, ${path} in the bundle`}); the page shows ${brief(state.notices, 500)}`);
  return failures;
}

export interface Clock { ready: boolean; paused: boolean; currentTime: number }

export function atStartFailures(clock: Clock, what: string): string[] {
  const failures: string[] = [];
  if (clock.currentTime !== 0) failures.push(`${what}: the clock reads ${clock.currentTime} s, not the start`);
  if (clock.paused !== true) failures.push(`${what}: the player is playing (paused is ${String(clock.paused)})`);
  return failures;
}

export type Frame = readonly [start: number, end: number];

export function holdFailures(frames: readonly Frame[], hold: number, span: number, what: string): string[] {
  if (frames.length < 2) return [`${what}: the page drew ${plural(frames.length, 'frame')} while the piece played, so no frame was held`];
  const failures: string[] = [];
  const short = frames.filter(([start, end]) => end - start < hold - CLOCK_RESOLUTION_MS);
  if (short.length) failures.push(`${what}: ${plural(short.length, 'frame')} of ${frames.length} took under ${hold} ms; the shortest ${Math.min(...short.map(([start, end]) => end - start)).toFixed(2)} ms`);
  const covered = frames[frames.length - 1]![1] - frames[0]![0];
  if (covered < span) failures.push(`${what}: the held frames cover ${covered.toFixed(0)} ms, not the ${span} ms of the span`);
  return failures;
}

export function longestGap(frames: readonly Frame[]): number {
  let longest = 0;
  for (let i = 1; i < frames.length; i++) longest = Math.max(longest, frames[i]![0] - frames[i - 1]![1]);
  return longest;
}

export const starved = (frames: readonly Frame[]): boolean => frames.length < 2 || longestGap(frames) > STARVED_GAP_MS;

export function ratioFailures(stored: number, decoded: number, sound: Named, what: string): string[] {
  return stored * 10 < decoded ? [] : [`${what}: the file ${sound.name} (${sound.file}) takes ${stored} bytes in the bundle, ${((100 * stored) / decoded).toFixed(1)}% of its ${decoded} decoded bytes (16-bit), not under 10%`];
}

export function sampledSpans(seed: number, count: number, piece: number, astride: readonly number[] = []): number[] {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
  const slots = Math.floor((piece - 1.5) * 2) + 1;
  const drawn = new Set<number>(astride.map((moment) => moment - 0.5));
  while (drawn.size < Math.min(count, slots)) drawn.add((next() % slots) / 2);
  return [...drawn].sort((a, b) => a - b);
}
