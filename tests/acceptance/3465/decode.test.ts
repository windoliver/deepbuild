import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, brief, decodeFrames, ffmpegFrame0As8Bit, fixtures, frameMiddle, liveFrames, mediaScenario, namesDepth, namesPlane, planesOffByMoreThanOne, runShow, sha256, useBinary, useTemp, workerFrames, type JsonObject } from './helpers.ts';

const deepShow = useBinary('deep-show');
const deepCanvasRender = useBinary('deep-canvas-render');
const temp = useTemp('3465-decode');
const PLANTED = 'reads_16bit_planes_as_8bit';

type Outcome = { kind: 'decoded'; failures: string[]; planes: string | null } | { kind: 'refused'; failures: string[] };

function workerPath(bin: string, dir: string, path: string, want: Buffer, planted?: string): Outcome {
  const out = join(dir, `worker-${planted ?? 'shipped'}`);
  const [probe, decode] = runShow(bin, mediaScenario(join(dir, `evidence-${planted ?? 'shipped'}`), [{ call: 'media_import', path }, decodeFrames(path, out, [0])], planted), `the worker path's decode of frame 0${planted ? ` (planted ${planted})` : ''}`) as [JsonObject, JsonObject];
  const where = 'the `media_decode` worker path';
  if ('refused' in probe) return namesDepth(probe['refused']) ? { kind: 'refused', failures: [] } : { kind: 'refused', failures: [`${where}: the probe is refused without naming \`depth\`: ${brief(probe['refused'])}`] };
  if ('refused' in decode || 'error' in decode) {
    const why = decode['refused'] ?? decode['error'];
    return namesDepth(why) ? { kind: 'refused', failures: [] } : { kind: 'refused', failures: [`${where}: frame 0 is neither decoded nor refused naming \`depth\`: ${brief(why)}`] };
  }
  const frames = workerFrames(decode, out);
  if (typeof frames === 'string' || frames.length !== 1) return { kind: 'decoded', planes: null, failures: [`${where}: frame 0 didn't decode: ${typeof frames === 'string' ? frames : `${frames.length} frames`}`] };
  const f = frames[0]!;
  const failures = planesOffByMoreThanOne(f.bytes, want, where);
  if (f.planes !== sha256(f.bytes)) failures.push(`${where}: frame 0's \`planes\` ${brief(f.planes)} is not the SHA-256 of its file's planes ${sha256(f.bytes)}`);
  return { kind: 'decoded', planes: sha256(f.bytes), failures };
}

function livePath(bin: string, dir: string, path: string, want: Buffer, worker: string | null): Outcome {
  const live = liveFrames(bin, path, join(dir, 'store'), [frameMiddle(0)], 'the live path, frame 0');
  const where = 'the live path (`deep-canvas-render session`)';
  const got = live.planes[0] ?? null;
  if (got === null) return namesDepth(live.answer) ? { kind: 'refused', failures: [] } : { kind: 'refused', failures: [`${where}: frame 0 is neither shown nor refused naming \`depth\`: ${brief(live.answer)}`] };
  const accepted = [sha256(want), ...(worker === null ? [] : [worker])];
  return { kind: 'decoded', planes: got, failures: accepted.includes(got) ? [] : [`${where}: frame 0's \`planes\` ${got} are neither FFmpeg's decode reduced to 8 bits (${accepted[0]}) nor the worker path's frame 0, which is held to ±1 of it${worker === null ? ' (the worker path gave none)' : ` (${worker})`}`] };
}

describe('criterion 4: a 10-bit BT.709 recording decodes to FFmpeg\'s planes reduced to 8 bits, or is refused naming depth', () => {
  it('frame 0 of the 10-bit BT.709 fixture is within ±1 of FFmpeg\'s decode reduced to 8 bits on the worker path and on the live path, or both paths refuse it naming depth', () => {
    const dir = temp();
    const fx = fixtures(dir);
    const want = ffmpegFrame0As8Bit(fx.bt709_10);
    const worker = workerPath(deepShow(), dir, fx.bt709_10, want);
    const live = livePath(deepCanvasRender(), dir, fx.bt709_10, want, worker.kind === 'decoded' ? worker.planes : null);
    const failures = [...worker.failures, ...live.failures];
    if (worker.kind !== live.kind) failures.push(`the two paths follow different rules: the worker path ${worker.kind === 'decoded' ? 'decodes' : 'refuses'} the file and the live path ${live.kind === 'decoded' ? 'decodes' : 'refuses'} it`);
    expect(failures, failures.join(' | ')).toEqual([]);
  }, TIMEOUT);

  it(`the planted ${PLANTED} decodes the 10-bit BT.709 fixture's frame 0 and the same judgment fails naming a plane`, () => {
    const dir = temp();
    const fx = fixtures(dir);
    const want = ffmpegFrame0As8Bit(fx.bt709_10);
    const planted = workerPath(deepShow(), dir, fx.bt709_10, want, PLANTED);
    expect(planted.kind, `the planted decoder must decode frame 0, not refuse it; failures: ${planted.failures.join(' | ')}`).toBe('decoded');
    expect(planted.failures.some(namesPlane), `the planted decoder's frame 0 must fail the judgment naming a plane; failures: ${planted.failures.join(' | ') || 'none'}`).toBe(true);
  }, TIMEOUT);
});
