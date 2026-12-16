import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLIPS, TIMEOUT, decodeCall, decodedOf, framesOf, i420Bytes, keptFile, keptProxies, lumaOf, obj, platformName, proxyCall, refusalOf, runShow, shown, sizeOf, useDeepShow,
  useTemp,
} from './helpers.ts';

const show = useDeepShow();
const temp = useTemp();

function wholeOrRefused(skip: (note?: string) => never, clip: string, sizes: string[], what: string): void {
  const source = framesOf(clip, what);
  expect(source.length, `${what} holds 24 frames`).toBe(24);
  expect([...new Set(source.map(sizeOf))], `${what} changes size at its 13th frame`).toEqual(sizes);
  const bin = show();
  const dir = temp();
  const [decodeReply] = runShow(bin, join(dir, 'decode-evidence'), [decodeCall(clip, join(dir, 'decoded'))], `media_decode of ${what}`);
  const decoded = decodedOf(decodeReply!, join(dir, 'decoded'), `media_decode of ${what}`);
  const whole = !decoded.refused && decoded.bytes.length === source.length && source.every((f, k) => decoded.bytes[k] === i420Bytes(f.width, f.height));
  if (!whole) skip(`INCONCLUSIVE: on ${platformName()} media_decode doesn't decode ${what} at both sizes (${shown(decoded.refused ?? decoded.bytes, 600)}), so it is no clip criterion 2 reads here; this is not a pass`);
  const evidence = join(dir, 'evidence');
  const [reply] = runShow(bin, evidence, [proxyCall(clip)], `media_proxy of ${what}`);
  const refused = refusalOf(reply!, `media_proxy of ${what}`);
  if (refused) {
    expect(shown(refused, 4000), `media_proxy of ${what} is refused, so its refusal names the size change`).toMatch(/size/i);
    expect(reply!['proxy'], 'a refused proxy names no proxy').toBeUndefined();
    expect(keptProxies(evidence), 'nothing is kept in the evidence store for a refused proxy').toEqual([]);
    return;
  }
  const proxy = obj(reply!['proxy'], `media_proxy of ${what}: a proxy, or a refusal naming the size change`);
  const sha = proxy['sha256'];
  expect(typeof sha === 'string' && existsSync(keptFile(evidence, sha)), `media_proxy of ${what}: proxy.sha256 names a file kept in the evidence store, got ${shown(proxy)}`).toBe(true);
  const file = keptFile(evidence, sha as string);
  const frames = framesOf(file, `the proxy of ${what}`);
  expect(frames.length, `the proxy of ${what} holds every one of its source's ${source.length} frames`).toBe(source.length);
  expect(new Set(frames.map(sizeOf)).size, `the proxy of ${what} is whole at one size, got ${[...new Set(frames.map(sizeOf))].join(', ')}`).toBe(1);
  const late = frames.flatMap((f, k) => (Math.abs(f.at - source[k]!.at) <= 0.001 ? [] : [`proxy frame ${k} at ${f.at.toFixed(6)} s, its source frame at ${source[k]!.at.toFixed(6)} s`]));
  expect(late, `every frame of the proxy of ${what} is at its source time`).toEqual([]);
  const want = lumaOf(clip, what);
  const got = lumaOf(file, `the proxy of ${what}`);
  expect(got.length, `ffmpeg reads ${source.length} pictures of the proxy of ${what}`).toBe(source.length);
  const nearest = (m: number): number => want.reduce((best, v, j) => (Math.abs(v - m) < Math.abs(want[best]! - m) ? j : best), 0);
  const wrong = got.flatMap((m, k) => (nearest(m) === k ? [] : [`proxy frame ${k} (mean Y ${m.toFixed(1)}) shows source frame ${nearest(m)} (mean Y ${want[nearest(m)]!.toFixed(1)}), not ${k} (mean Y ${want[k]!.toFixed(1)})`]));
  expect(wrong, `every frame of the proxy of ${what} shows its own source frame, none cut at another frame's size`).toEqual([]);
}

describe('#5704.40fa1e01 a clip that decodes at both sizes gets a whole proxy or a refusal naming the size change', () => {
  it('#5704.40fa1e01 the AV1 clip at 320 × 240 then 160 × 90 gets a proxy with every frame at its source time, or a refusal naming the size change', (ctx) => {
    wholeOrRefused(ctx.skip, CLIPS.av1Shrinks, ['320×240', '160×90'], 'the AV1 clip at 320 × 240 then 160 × 90');
  }, TIMEOUT);
  it('#5704.40fa1e01 the AV1 clip at 160 × 90 then 320 × 240 gets a proxy with every frame at its source time, or a refusal naming the size change', (ctx) => {
    wholeOrRefused(ctx.skip, CLIPS.av1Grows, ['160×90', '320×240'], 'the AV1 clip at 160 × 90 then 320 × 240');
  }, TIMEOUT);
});
