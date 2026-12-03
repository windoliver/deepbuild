import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, audioPackets, ffmpegAudioSampleCount, ffmpegDecodeErrors, inconclusive, isObject, overwritePacket, sha256, show, tone, useBinary,
  useTemp, workerJobs, type JsonObject,
} from './helpers.ts';

const showBin = useBinary('deep-show');
const temp = useTemp('aac');
const SEEDS = [1, 2, 3, 4, 5];
const NAMES_THE_FAILURE = /AudioConverter\w*: -?\d+|status -?\d+|packet (9|10)\b/;

const FATE_AAC = [
  { sample: 'mov/aac-2048-priming.mov', sha256: 'b163ddd5ea05b0986fe01723308bd296077f0548ad6b29db676d23ea8f4e4b35' },
  { sample: 'h264/twofields_packet.mp4', sha256: '96033a51958f07033a3742ba63b05931ac61f125433d863df8431a846a764843' },
];
function fateCache(): string {
  const env = process.env['DEEP_FATE_SAMPLES'];
  if (env) return env;
  return process.platform === 'darwin' ? join(homedir(), 'Library', 'Caches', 'deepbuild', 'fate-suite') : join(homedir(), '.cache', 'deepbuild', 'fate-suite');
}

function failureText(reply: JsonObject): string {
  const refused = isObject(reply['refused']) ? reply['refused'] : null;
  return String(refused?.['why'] ?? reply['error'] ?? '');
}
function decodedAudioSamples(reply: JsonObject): number | null {
  const decoded = isObject(reply['decoded']) ? reply['decoded'] : null;
  const streams = Array.isArray(decoded?.['streams']) ? (decoded['streams'] as JsonObject[]) : [];
  const audio = streams.find((s) => s['type'] === 'audio');
  return typeof audio?.['samples'] === 'number' ? audio['samples'] : null;
}

describe(`${AC[2]} an AAC decode that fails on a packet is an error, never a short success`, () => {
  it(`${AC[2]} an AAC stream of 20 packets whose packet 10 is seeded random bytes (seeds 1 to 5, each rejected by FFmpeg's decoder) is answered with an error naming the failure, never decoded`, () => {
    const dir = temp();
    const good = join(dir, 'tone-20-packets.m4a');
    tone(good, 19 * 1024);
    expect(audioPackets(good).length, 'fixture: the AAC stream has 20 packets').toBe(20);
    const jobs: JsonObject[] = [];
    for (const seed of SEEDS) {
      const bad = join(dir, `packet-10-random-${seed}.m4a`);
      overwritePacket(good, bad, 9, seed);
      expect(ffmpegDecodeErrors(bad), `fixture seed ${seed}: FFmpeg's own decoder rejects the replaced packet`).toMatch(/Invalid data|not allocated|exhausted|error/i);
      jobs.push({ op: 'decode', path: bad, out: join(dir, `out-${seed}`) });
    }
    const run = workerJobs(showBin(), 'decode-worker', '{}', jobs);
    expect(run.replies.length, `one reply per decode: ${show(run.replies)}`).toBe(SEEDS.length);
    const failures = SEEDS.flatMap((seed, i) => {
      const reply = run.replies[i]!;
      const samples = decodedAudioSamples(reply);
      if (samples !== null) return [`seed ${seed}: a success with ${samples} samples of 19,456 (${show(reply).slice(0, 300)})`];
      const why = failureText(reply);
      if (!NAMES_THE_FAILURE.test(why)) return [`seed ${seed}: an error that names no status or failing packet: ${show(reply).slice(0, 300)}`];
      return [];
    });
    expect(failures, failures.join(' | ')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} every AAC sample of acceptance 498's decode suite still decodes: its 11 s M4A recipe and FATE's aac-2048-priming.mov and twofields_packet.mp4, each to at least 95% of FFmpeg's sample count`, () => {
    const dir = temp();
    const m4a = join(dir, 'tone-11s.m4a');
    tone(m4a, 0, 11);
    const files = [m4a];
    const missing: string[] = [];
    for (const f of FATE_AAC) {
      const p = join(fateCache(), f.sample);
      if (existsSync(p) && sha256(readFileSync(p)) === f.sha256) files.push(p);
      else missing.push(f.sample);
    }
    const run = workerJobs(showBin(), 'decode-worker', '{}', files.map((path, i) => ({ op: 'decode', path, out: join(dir, `out-${i}`), video_frames: 0 })));
    expect(run.replies.length, `one reply per decode: ${show(run.replies)}`).toBe(files.length);
    const failures = files.flatMap((path, i) => {
      const reply = run.replies[i]!;
      const samples = decodedAudioSamples(reply);
      const want = ffmpegAudioSampleCount(path);
      const name = path === m4a ? 'the 11 s M4A' : path.slice(fateCache().length + 1);
      if (samples === null) return [`${name}: not decoded: ${show(reply).slice(0, 300)}`];
      if (samples < 0.95 * want) return [`${name}: ${samples} samples, FFmpeg decodes ${want}`];
      return [];
    });
    expect(failures, failures.join(' | ')).toEqual([]);
    if (missing.length) inconclusive(`the FATE samples ${missing.join(', ')} are not in ${fateCache().replace(homedir(), '~')} at their pinned SHA-256; run acceptance 498's fate.test.ts once to fetch them`);
  }, TIMEOUT);
});
