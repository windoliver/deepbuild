import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { FLICKS, SESSION, present, runScenario, scenario, scratch, snapshotHash, useShow, type JsonObject } from './helpers.ts';

const show = useShow();
const DOC = '01JB2133V00000000000000001';
const SIZE: [number, number] = [64, 48];
const AT_0 = 0;
const AT_2S = 2 * FLICKS;

function clipBytes(): Buffer {
  const path = join(scratch('video'), 'clip.mp4');
  const run = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc2=size=${SIZE[0]}x${SIZE[1]}:rate=30`, '-frames:v', '90', '-c:v', 'libx264', '-bf', '0', '-g', '30', '-pix_fmt', 'yuv420p', '-video_track_timescale', '15360', '-use_editlist', '0', path], { encoding: 'utf8' });
  expect(run.status, `ffmpeg writes the clip: ${run.stderr}`).toBe(0);
  return readFileSync(path);
}

let clip: Buffer = Buffer.alloc(0);

function videoInto(evidence: string): string {
  const bytes = clip;
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function videoDocument(sha: string): JsonObject {
  return {
    format: 1, id: DOC, profile: 'board', title: '#2133 video', description: 'One image@1 video item.', size: SIZE,
    transport: { span: '3s', frame_rate: [30, 1] },
    items: {
      clip: { id: 'clip', kind: 'image@1', name: 'Clip', order: 'a0', params: { asset: sha, box: [0, 0, SIZE[0], SIZE[1]], fit: 'fill', alt: 'A test clip', frames: { start: '0s', in: 0, rate: [1, 1] } } },
    },
    assets: { clip: { sha256: sha, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #2133 acceptance tests.' } } },
  };
}

const evalPixels = (t: number): JsonObject => ({ call: 'eval', doc: DOC, t, pixels: true });
const renderBack = (t: number): JsonObject => ({ call: 'render_back', session: SESSION, doc: DOC, t, rev: 1 });

function freshEvalHash(document: JsonObject, t: number): string {
  const evidence = scratch('evidence');
  videoInto(evidence);
  const [, at] = runScenario(show(), scenario(evidence, [present(DOC, document), evalPixels(t)], [DOC]));
  const shown = ((at!['video'] as JsonObject | undefined)?.['clip'] as JsonObject | undefined)?.['frame'];
  expect(shown, `eval at ${t / FLICKS} s shows clip frame ${(t / FLICKS) * 30}: ${JSON.stringify(at).slice(0, 800)}`).toBe((t / FLICKS) * 30);
  return snapshotHash(at!, `eval at ${t / FLICKS} s`);
}

describe('#2133 render-back draws a video item\'s frame at the time asked', () => {
  let document: JsonObject = {};
  beforeAll(() => {
    clip = clipBytes();
    document = videoDocument(videoInto(scratch('evidence')));
  });

  it('a document shown at 0 s and rendered back at 2 s hashes as a fresh run\'s eval pixels at 2 s, not as the picture at 0 s', () => {
    const evidence = scratch('evidence');
    videoInto(evidence);
    const [, , back] = runScenario(show(), scenario(evidence, [present(DOC, document), evalPixels(AT_0), renderBack(AT_2S)], [DOC]));
    const atTwo = freshEvalHash(document, AT_2S);
    const atZero = freshEvalHash(document, AT_0);
    expect(atTwo, 'the clip shows another picture at 2 s than at 0 s').not.toBe(atZero);
    expect(snapshotHash(back!, 'render_back at 2 s'), `render_back at 2 s; eval at 0 s hashes ${atZero}`).toBe(atTwo);
  });

  it('a document evaluated at 2 s and rendered back at 0 s hashes as a fresh run\'s eval pixels at 0 s', () => {
    const evidence = scratch('evidence');
    videoInto(evidence);
    const [, , back] = runScenario(show(), scenario(evidence, [present(DOC, document), evalPixels(AT_2S), renderBack(AT_0)], [DOC]));
    expect(snapshotHash(back!, 'render_back at 0 s')).toBe(freshEvalHash(document, AT_0));
  });
});
