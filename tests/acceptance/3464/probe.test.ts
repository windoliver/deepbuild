import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TIMEOUT, decodeCall, decodedFrames, fixture, importCall, isObject, journey, mp4, names, oversizeTrackEntry, reference, refusalOf, replies,
  sha256, timeProblem, useBinary, useTemp, videoStreamOf, vp8, type JsonObject,
} from './helpers.ts';

const showBin = useBinary('deep-show');
const temp = useTemp('3464-probe');
const PLATFORM_LACKS_VP9 = 'platform_lacks_vp9';

function mp4VideoFields(bin: string, dir: string): string[] {
  const [reply] = replies(bin, join(dir, 'evidence-mp4'), [importCall(mp4(dir))], 'probing an H.264 MP4 for the fields of its video stream');
  return Object.keys(videoStreamOf(reply!, 'probing an H.264 MP4')).sort();
}

function journeyStreamProblems(stream: JsonObject, fields: string[], name: string): string[] {
  const ref = reference(journey());
  const problems: string[] = [];
  const missing = fields.filter((f) => !(f in stream));
  if (missing.length) problems.push(`${name}: the video stream lacks ${missing.join(', ')}, which an MP4's video stream has`);
  if (stream['codec'] !== 'vp9') problems.push(`${name}: codec is ${JSON.stringify(stream['codec'])}, not "vp9"`);
  if (JSON.stringify(stream['size']) !== JSON.stringify(ref.size)) problems.push(`${name}: size is ${JSON.stringify(stream['size'])}, FFmpeg reads ${JSON.stringify(ref.size)}`);
  const times = timeProblem(stream, ref, name);
  if (times) problems.push(times);
  return problems;
}

describe('#3464 the decode worker probes a WebM video track and refuses what it cannot read by name', () => {
  it('#3464.e7bae42f the journey driver\'s WebM, kept by hash, probes as one vp9 video stream whose size, frame count and frame times equal FFmpeg\'s demuxer', () => {
    const bin = showBin();
    const dir = temp();
    const fields = mp4VideoFields(bin, dir);
    const [reply] = replies(bin, join(dir, 'evidence'), [importCall(journey())], 'probing the journey WebM');
    const stream = videoStreamOf(reply!, 'probing the journey WebM');
    expect(journeyStreamProblems(stream, fields, 'the journey WebM'), 'the probe equals FFmpeg\'s reading of the file').toEqual([]);
  }, TIMEOUT);

  it('#3464.31e611d3 a VP8 WebM is refused naming vp8, a TrackEntry whose size runs past the file is refused naming it, and an Opus WebM gives the merge base\'s reply byte for byte', () => {
    const bin = showBin();
    const dir = temp();
    const [v8, past] = replies(bin, join(dir, 'evidence'), [importCall(vp8(dir)), importCall(oversizeTrackEntry(dir))], 'probing a VP8 WebM and a WebM whose TrackEntry runs past its end');
    const r8 = refusalOf(v8!);
    expect(r8 !== null && r8['code'] !== 'unreadable' && names(r8, (s) => s === 'vp8'), `the VP8 WebM is refused naming vp8, in place of unreadable; the reply is ${JSON.stringify(v8)}`).toBe(true);
    const rp = refusalOf(past!);
    expect(rp !== null && names(rp, (s) => /trackentry/i.test(s) || /^(0x)?ae$/i.test(s)), `the WebM whose TrackEntry size runs past its end is refused naming the TrackEntry; the reply is ${JSON.stringify(past)}`).toBe(true);
    const golden = JSON.parse(readFileSync(fixture('opus-reply.json'), 'utf8')) as JsonObject;
    const out = join(dir, 'opus');
    const [probe, decode] = replies(bin, join(dir, 'evidence-opus'), [importCall(fixture('opus.webm')), decodeCall(fixture('opus.webm'), out)], 'probing and decoding the Opus WebM');
    const decoded = isObject(decode!['decoded']) ? { ...decode!['decoded'], worker: null } : decode;
    const streams = isObject(decoded) && Array.isArray(decoded['streams']) ? decoded['streams'].filter(isObject) : [];
    const pcm = streams.length === 1 && typeof streams[0]!['file'] === 'string' ? sha256(readFileSync(join(out, streams[0]!['file']))) : null;
    expect({ asset: JSON.stringify(probe!['asset']), decoded: JSON.stringify(decoded), pcm }, 'the Opus WebM\'s probe, decode and samples are the merge base\'s').toEqual(golden);
  }, TIMEOUT);

  it('#3464.f47eca77 a worker started as if the platform had no VP9 decoder answers the probe and refuses a decode naming vp9, which the decode criteria read as BLOCKED', () => {
    const bin = showBin();
    const dir = temp();
    const fields = mp4VideoFields(bin, dir);
    const [probe, decode] = replies(bin, join(dir, 'evidence'), [importCall(journey()), decodeCall(journey(), join(dir, 'out'), [0])], 'the journey WebM on a worker without VP9', PLATFORM_LACKS_VP9);
    expect(journeyStreamProblems(videoStreamOf(probe!, 'probing on a worker without VP9'), fields, 'the journey WebM on a worker without VP9'), 'the probe still answers').toEqual([]);
    const refused = refusalOf(decode!);
    expect(refused !== null && names(refused, (s) => s === 'vp9'), `the decode is refused naming vp9; the reply is ${JSON.stringify(decode)}`).toBe(true);
    expect(() => decodedFrames(decode!, 'a decode on a worker without VP9'), 'the decode criteria read this refusal as BLOCKED').toThrow(/^BLOCKED: .*refuses VP9/);
  }, TIMEOUT);
});

