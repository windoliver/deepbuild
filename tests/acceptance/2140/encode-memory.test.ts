import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, HD, TIMEOUT, blocked, decodedFramesHash, encodeJob, inconclusive, isObject, machine, peakRssBytes, show, useBinary, useTemp, REPO } from './helpers.ts';

const showBin = useBinary('deep-show');
const temp = useTemp('encode');
const LIMIT = 200 * 1000 * 1000;
const BASE = JSON.parse(readFileSync(join(REPO, 'tests', 'acceptance', '2140', 'fixtures', 'base-encode.json'), 'utf8')) as {
  model: string; os: string; build: string; decoded_sha256: string;
};

function encodeUnderTime(dir: string): { reply: Record<string, unknown>; peak: number; out: string } {
  if (process.platform !== 'darwin') blocked(`the encode tool's H.264 encoder is VideoToolbox, macOS only; this is ${process.platform}`);
  const job = encodeJob(dir);
  const input = join(dir, 'job.json');
  writeFileSync(input, `${JSON.stringify(job)}\n`);
  const run = spawnSync('/usr/bin/time', ['-l', showBin(), 'encode-tool', '--caps', '{}'], { cwd: REPO, input: readFileSync(input), encoding: 'utf8', maxBuffer: 1 << 26, timeout: 900_000, killSignal: 'SIGKILL' });
  expect(run.error === undefined, `the encode tool finished (${run.error?.message ?? ''})`).toBe(true);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `the encode tool answers one line; stderr: ${(run.stderr ?? '').slice(-800)}`).toBe(1);
  const env = JSON.parse(lines[0]!) as Record<string, unknown>;
  const reply = (isObject(env['reply'] as never) ? env['reply'] : {}) as Record<string, unknown>;
  expect(isObject(reply['encoder'] as never), `the encode job succeeds: ${show(reply)}`).toBe(true);
  const peak = peakRssBytes(run.stderr ?? '');
  if (peak === null) blocked(`/usr/bin/time -l printed no maximum resident set size: ${(run.stderr ?? '').slice(-400)}`);
  return { reply, peak, out: String(job['out']) };
}

describe(`${AC[3]} the encode job reads one raw frame at a time`, () => {
  it(`${AC[3]} an encode job of 300 I420 frames at 1080p peaks under 200 MB in the encode tool, read by /usr/bin/time -l`, () => {
    const dir = temp();
    const { peak } = encodeUnderTime(dir);
    const frames = HD.count * HD.w * HD.h * 1.5;
    expect(peak, `the encode tool's peak resident set is ${(peak / 1e6).toFixed(1)} MB (the 300 frames are ${(frames / 1e6).toFixed(0)} MB); the limit is 200 MB`).toBeLessThan(LIMIT);
  }, TIMEOUT);

  it(`${AC[3]} the coded file of that job decodes to the frames the base's encode tool gave on the reference machine`, () => {
    const dir = temp();
    const { out } = encodeUnderTime(dir);
    const got = decodedFramesHash(out);
    const here = machine();
    if (here.model !== BASE.model || here.build !== BASE.build) {
      inconclusive(`the base's decoded frames were recorded on ${BASE.model}, macOS ${BASE.os} (${BASE.build}); this is ${here.model}, macOS ${here.os} (${here.build}), whose VideoToolbox may code differently; got ${got}`);
    }
    expect(got, 'the SHA-256 of the coded file\'s 300 decoded I420 frames equals the base\'s').toBe(BASE.decoded_sha256);
  }, TIMEOUT);
});
