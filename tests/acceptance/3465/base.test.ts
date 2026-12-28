import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FRAMES, TIMEOUT, baseBinary, brief, decodeFrames, fixtures, frameMiddle, isObject, liveFrames, mediaScenario, runShow, useBinary, useTemp, videoStreamOf, workerFrames, type JsonObject, type JsonValue } from './helpers.ts';

const deepShow = useBinary('deep-show');
const deepCanvasRender = useBinary('deep-canvas-render');
const temp = useTemp('3465-base');
const ALL = Array.from({ length: FRAMES }, (_, k) => k);
const LIVE = [0, 1, 17, 29];

function probeOf(bin: string, dir: string, path: string, tag: string): JsonObject {
  const [reply] = runShow(bin, mediaScenario(join(dir, `evidence-probe-${tag}`), [{ call: 'media_import', path }]), `the ${tag} probe of the 8-bit BT.709 fixture`);
  expect('refused' in reply!, `the ${tag} probe of the 8-bit BT.709 fixture is admitted: ${brief(reply)}`).toBe(false);
  return reply!['asset'] as JsonObject;
}

function withoutVideoDepth(asset: JsonObject): JsonValue {
  const copy = JSON.parse(JSON.stringify(asset)) as JsonObject;
  const probe = copy['probe'];
  const streams = isObject(probe) && Array.isArray(probe['streams']) ? probe['streams'] : [];
  for (const s of streams) if (isObject(s) && s['type'] === 'video') delete s['depth'];
  return copy;
}

function differences(a: JsonValue, b: JsonValue, at: string): string[] {
  if (isObject(a) && isObject(b)) return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => differences(a[k] ?? null, b[k] ?? null, `${at}.${k}`));
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) return a.flatMap((x, i) => differences(x, b[i]!, `${at}[${i}]`));
  return JSON.stringify(a) === JSON.stringify(b) ? [] : [`\`${at}\` is ${brief(a, 200)} here and ${brief(b, 200)} on the merge base`];
}

function workerBytes(bin: string, dir: string, path: string, tag: string): { bytes: Buffer[]; planes: JsonValue[] } {
  const out = join(dir, `frames-${tag}`);
  const [reply] = runShow(bin, mediaScenario(join(dir, `evidence-frames-${tag}`), [decodeFrames(path, out, ALL)]), `the ${tag} worker decode of the 8-bit BT.709 fixture`);
  const frames = workerFrames(reply!, out);
  if (typeof frames === 'string') expect.fail(`the ${tag} worker decode of the 8-bit BT.709 fixture: ${frames}`);
  return { bytes: frames.map((f) => f.bytes), planes: frames.map((f) => f.planes ?? null) };
}

describe('criterion 5: an 8-bit BT.709 recording is as it was on the merge base', () => {
  it('the 8-bit BT.709 fixture\'s probe differs from the merge base\'s only by the video stream\'s new depth, 8', () => {
    const dir = temp();
    const fx = fixtures(dir);
    const now = probeOf(deepShow(), dir, fx.bt709_8, 'current');
    const base = probeOf(baseBinary('deep-show'), dir, fx.bt709_8, 'merge base');
    const stream = videoStreamOf({ asset: now });
    const failures: string[] = [];
    if (typeof stream === 'string') failures.push(`the current probe: ${stream}`);
    else if (stream['depth'] !== 8) failures.push(`the current probe's video stream's \`depth\` is ${brief(stream['depth'])}, not 8`);
    failures.push(...differences(withoutVideoDepth(now), base, 'asset'));
    expect(failures, failures.join(' | ')).toEqual([]);
  }, TIMEOUT);

  it('the 8-bit BT.709 fixture\'s frames are byte-equal to the merge base\'s on the worker path, and its live frames name the same planes', () => {
    const dir = temp();
    const fx = fixtures(dir);
    const now = workerBytes(deepShow(), dir, fx.bt709_8, 'current');
    const base = workerBytes(baseBinary('deep-show'), dir, fx.bt709_8, 'merge base');
    const failures: string[] = [];
    if (now.bytes.length !== FRAMES || base.bytes.length !== FRAMES) failures.push(`the worker decodes ${now.bytes.length} frames here and ${base.bytes.length} on the merge base, not ${FRAMES}`);
    ALL.forEach((k) => {
      if (now.bytes[k] && base.bytes[k] && !now.bytes[k]!.equals(base.bytes[k]!)) failures.push(`the worker path's frame ${k} differs from the merge base's`);
      if (JSON.stringify(now.planes[k]) !== JSON.stringify(base.planes[k])) failures.push(`the worker path's frame ${k} \`planes\` is ${brief(now.planes[k])} here and ${brief(base.planes[k])} on the merge base`);
    });
    const times = LIVE.map(frameMiddle);
    const liveNow = liveFrames(deepCanvasRender(), fx.bt709_8, join(dir, 'store-current'), times, 'the live path, current');
    const liveBase = liveFrames(baseBinary('deep-canvas-render'), fx.bt709_8, join(dir, 'store-base'), times, 'the live path, merge base');
    LIVE.forEach((k, i) => {
      const a = liveNow.planes[i] ?? null;
      const b = liveBase.planes[i] ?? null;
      if (a === null || b === null || a !== b) failures.push(`the live path's frame ${k} \`planes\` is ${brief(a)} here and ${brief(b)} on the merge base`);
    });
    expect(failures, failures.join(' | ')).toEqual([]);
  }, TIMEOUT);
});
