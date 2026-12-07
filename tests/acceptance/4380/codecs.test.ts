import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, LINUX_FIXTURES, LINUX_OUT, REPO, av1Fixture, blocked, buildTool, decodedVideo, decoderName, ffmpegFailures, linuxCodecTool, linuxJobs,
  linuxLinkedLibraries, ptsFailures, useTemp, type JsonObject,
} from './helpers.ts';

const temp = useTemp();
const fx = av1Fixture();
const LINUX_DECODERS = /va-?api|vulkan video|rav1d/i;
const WINDOWS_DECODERS = /media foundation|rav1d/i;
const decodeJobs = (path: string, out: string): JsonObject[] => [{ op: 'probe', path }, { op: 'decode', path, out }];
const encodeJob = (frames: string[], out: string): JsonObject => ({ op: 'encode', frames, pts: fx.pts, timescale: fx.timescale, size: fx.size, out });

describe(`${AC[3]} Linux and Windows decode and encode through the platform's codec or rav1d, with exact times and no FFmpeg`, () => {
  it(`${AC[3]} Linux: an AV1 MP4 decodes in the decode worker through VA-API, Vulkan Video or rav1d, every frame at its exact rational time; the planted probe_rounds_to_flicks fails on the same file`, () => {
    linuxCodecTool();
    const path = `${LINUX_FIXTURES}/av1-64.mp4`;
    const { replies } = linuxJobs(decodeJobs(path, `${LINUX_OUT}/decode`));
    const [probe, decoded] = replies as [JsonObject, JsonObject];
    console.log(`${AC[3]} Linux: decoder ${decoderName(probe)}; decode ${JSON.stringify(decoded).slice(0, 600)}`);
    const failures = ptsFailures(decodedVideo(decoded)?.['frames'] as JsonObject[] | undefined, fx.timescale, fx.pts, 'Linux decode');
    if (!LINUX_DECODERS.test(decoderName(probe))) failures.push(`the Linux decode worker's decoder is ${decoderName(probe)}, not VA-API, Vulkan Video or rav1d`);
    expect(failures, 'the Linux decode is exact').toEqual([]);
    const planted = linuxJobs(decodeJobs(path, `${LINUX_OUT}/planted`), 'probe_rounds_to_flicks').replies[1]!;
    const wrong = ptsFailures(decodedVideo(planted)?.['frames'] as JsonObject[] | undefined, fx.timescale, fx.pts, 'planted probe_rounds_to_flicks');
    console.log(`${AC[3]} Linux planted probe_rounds_to_flicks: ${JSON.stringify(wrong)}`);
    expect(wrong.join('\n'), 'the planted probe that rounds times to flicks fails').toMatch(/is presented at/);
  }, 3_600_000);

  it(`${AC[3]} Linux: the decoded frames encode through the platform's encoder and decode back with the same exact times`, () => {
    linuxCodecTool();
    const path = `${LINUX_FIXTURES}/av1-64.mp4`;
    const frames = fx.pts.map((_, k) => `${LINUX_OUT}/source/0-${k}.yuv`);
    const out = `${LINUX_OUT}/encoded.mp4`;
    const { replies, devices } = linuxJobs([{ op: 'decode', path, out: `${LINUX_OUT}/source` }, encodeJob(frames, out), ...decodeJobs(out, `${LINUX_OUT}/again`)]);
    const [source, encoded, probe, again] = replies as [JsonObject, JsonObject, JsonObject, JsonObject];
    console.log(`${AC[3]} Linux encode: ${JSON.stringify(encoded).slice(0, 600)}; render devices: ${devices || 'none'}`);
    expect(ptsFailures(decodedVideo(source)?.['frames'] as JsonObject[] | undefined, fx.timescale, fx.pts, 'Linux decode of the source'), 'the source decodes first').toEqual([]);
    if (encoded['error'] !== undefined && devices === '') blocked(`the Linux encode answered ${JSON.stringify(encoded['error'])} in a container with no /dev/dri render node; a VA-API encode needs a Linux host with a GPU's render node passed in`);
    expect(encoded['error'], 'the Linux encode succeeds').toBeUndefined();
    const failures = ptsFailures(decodedVideo(again)?.['frames'] as JsonObject[] | undefined, fx.timescale, fx.pts, 'the Linux encode decoded back');
    if (!LINUX_DECODERS.test(decoderName(probe))) failures.push(`the encoded file decodes through ${decoderName(probe)}, not VA-API, Vulkan Video or rav1d`);
    expect(failures).toEqual([]);
  }, 3_600_000);

  it(`${AC[3]} Windows: the same AV1 MP4 decodes and its frames encode through Media Foundation or rav1d with exact times`, () => {
    if (process.platform !== 'win32') blocked('no Windows machine is reachable from here: the Media Foundation decode and encode smoke check runs only on a Windows host');
    const bin = buildTool({ name: 'codec', bins: ['codec'], deps: [`deep-codecs = { path = "${join(REPO, 'crates', 'deep-codecs').replace(/\\/g, '/')}" }`, 'serde_json = "1"'] });
    const out = temp();
    const frames = fx.pts.map((_, k) => join(out, 'source', `0-${k}.yuv`));
    const jobs = [...decodeJobs(fx.file, join(out, 'source')), encodeJob(frames, join(out, 'encoded.mp4')), ...decodeJobs(join(out, 'encoded.mp4'), join(out, 'again'))];
    const r = spawnSync(bin, [], { input: `${jobs.map((j) => JSON.stringify(j)).join('\n')}\n`, encoding: 'utf8' });
    const replies = r.stdout.trim().split('\n').map((l) => JSON.parse(l) as JsonObject);
    const failures = [
      ...ptsFailures(decodedVideo(replies[1]!)?.['frames'] as JsonObject[] | undefined, fx.timescale, fx.pts, 'Windows decode'),
      ...(replies[2]!['error'] !== undefined ? [`the Windows encode answered ${JSON.stringify(replies[2]!['error'])}`] : []),
      ...ptsFailures(decodedVideo(replies[4]!)?.['frames'] as JsonObject[] | undefined, fx.timescale, fx.pts, 'the Windows encode decoded back'),
    ];
    if (!WINDOWS_DECODERS.test(decoderName(replies[0]!))) failures.push(`the Windows decoder is ${decoderName(replies[0]!)}, not Media Foundation or rav1d`);
    expect(failures).toEqual([]);
  }, 3_600_000);

  it(`${AC[3]} no FFmpeg: Cargo.lock holds no FFmpeg binding and the Linux decode worker links no libav library`, () => {
    const failures = ffmpegFailures(readFileSync(join(REPO, 'Cargo.lock'), 'utf8'));
    linuxCodecTool();
    const libs = linuxLinkedLibraries();
    console.log(`${AC[3]} Linux codec tool links: ${libs.trim().split('\n').map((l) => l.trim().split(' ')[0]).join(', ')}`);
    for (const l of libs.split('\n').filter((x) => /libav|libsw(scale|resample)|libpostproc/.test(x))) failures.push(`the Linux build links ${l.trim()}`);
    expect(failures).toEqual([]);
  }, 3_600_000);
});
