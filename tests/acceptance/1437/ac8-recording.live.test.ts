import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, REPO, TIMEOUT, decodePng, litFixture, live, notBlank, requireLive, useBuild } from './helpers.ts';

const bin = useBuild('app');
const EVIDENCE = join(REPO, 'docs', 'evidence', '1437');

describe(`AC8 ${AC[8]} the check run's stills and recording of the lit fixture`, () => {
  it(`AC8 ${AC[8]} the check run records the lit fixture as the pointer's lamp sweeps it and takes three stills, written to docs/evidence/1437 for the PR`, () => {
    requireLive('the recording run');
    const fx = litFixture();
    const { report, dir } = live(bin(), fx, ['--record', '{dir}']);
    try {
      expect(report['mode'], 'the record report').toBe('record');
      const scale = report['scale'] as number;
      const recording = readFileSync(report['recording'] as string);
      expect(recording.toString('latin1', 4, 8), 'the recording is an MP4 file').toBe('ftyp');
      expect(report['frames'] as number, 'the recording holds the 4 s sweep at 30 frames a second or more').toBeGreaterThanOrEqual(120);
      const stills = (report['stills'] as string[]).map((p) => readFileSync(p));
      expect(stills.length, 'three stills').toBe(3);
      mkdirSync(EVIDENCE, { recursive: true });
      const files: [string, Buffer][] = [['lit-recording.mp4', recording], ...stills.map((s, i): [string, Buffer] => [`lit-still-${i}.png`, s])];
      stills.forEach((s, i) => {
        const png = decodePng(s);
        expect([png.width, png.height], `still ${i} is the window in device px`).toEqual([640 * scale, 400 * scale]);
        notBlank(png, `still ${i}`);
      });
      for (const [name, bytes] of files) {
        writeFileSync(join(EVIDENCE, name), bytes);
        console.log(`AC8 ${AC[8]}: ${join('docs', 'evidence', '1437', name)}  ${createHash('sha256').update(bytes).digest('hex')}`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
