import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLIPS, TIMEOUT, decodeCall, decodedOf, framesOf, keptProxies, platformName, proxyCall, refusalOf, runShow, shown, sizeOf, useDeepShow, useTemp } from './helpers.ts';

const show = useDeepShow();
const temp = useTemp();

describe('#5704.282b7309 a proxy that lacks a frame of its plan is refused', () => {
  it('#5704.282b7309 a proxy of the H.264 clip whose size changes midway is refused, naming the first sample that did not decode, and nothing is kept', (ctx) => {
    if (process.platform !== 'darwin') return ctx.skip(`INCONCLUSIVE: the issue reads this clip through the Apple system decoder on macOS, where a sample of it doesn't decode; ${platformName()} decodes H.264 through another decoder; this is not a pass`);
    const source = framesOf(CLIPS.h264, 'the H.264 clip');
    expect(source.length, 'the H.264 clip holds 58 frames').toBe(58);
    expect([...new Set(source.map(sizeOf))], 'the H.264 clip changes size midway').toEqual(['320×240', '160×120']);
    const bin = show();
    const dir = temp();
    const [decodeReply] = runShow(bin, join(dir, 'decode-evidence'), [decodeCall(CLIPS.h264, join(dir, 'decoded'))], 'media_decode of the H.264 clip');
    const decoded = decodedOf(decodeReply!, join(dir, 'decoded'), 'media_decode of the H.264 clip');
    const named = /\bsample (\d+)\b/.exec(shown(decoded.refused, 4000));
    if (!decoded.refused || !named) return ctx.skip(`INCONCLUSIVE: on ${platformName()} media_decode names no sample of the H.264 clip that didn't decode (${shown(decodeReply)}), so this clip lacks no frame here; this is not a pass`);
    const sample = named[1]!;
    const evidence = join(dir, 'evidence');
    const [reply] = runShow(bin, evidence, [proxyCall(CLIPS.h264)], 'media_proxy of the H.264 clip');
    const refused = refusalOf(reply!, 'media_proxy of the H.264 clip');
    expect(refused, `media_proxy of the H.264 clip is refused, as media_decode refuses it naming sample ${sample}; got ${shown(reply)}`).not.toBeNull();
    expect(refused!['code'], `media_proxy's refusal has media_decode's code for the same clip (${shown(decoded.refused)})`).toBe(decoded.refused['code']);
    expect(shown(refused, 4000), `media_proxy's refusal names the first sample that didn't decode, sample ${sample}`).toMatch(new RegExp(`\\bsample ${sample}\\b`));
    expect(reply!['proxy'], 'a refused proxy names no proxy').toBeUndefined();
    expect(keptProxies(evidence), 'nothing is kept in the evidence store for a refused proxy').toEqual([]);
  }, TIMEOUT);
});
