import { describe, expect, it } from 'vitest';
import { writeAsset, writeJson } from '../../526/gpu/helpers.ts';
import {
  AC, HD, SHOWPIECE_BYTES, SHOWPIECE_GPU_MS, TIMEOUT, answered, arr, envelopeLook, generatedHeads, headDoc, inconclusive, num, obj, payload,
  requireMetal, requireReferenceMac, runGpu, shown, str, sub, tilde, timedRounds, useDir, useGpu, type JsonObject,
} from './helpers.ts';

const ID = AC[4];
const gpu = useGpu();
const dir = useDir();
const SECONDS = 60;
const SUBSURFACE_PASSES = ['scene3d.subsurface_share', 'scene3d.subsurface_spread'];

interface Scene { scene: string; assets: Record<string, string> }
function sceneOf(out: string, pixels: [number, number]): Scene {
  const { hair } = generatedHeads();
  const a = writeAsset(out, hair.glb);
  const doc = payload(headDoc({ sha: hair.sha, size: pixels, view: 'head', subsurface: true, strands: true, clip: 'turn', seconds: SECONDS }));
  return { scene: writeJson(out, 'scene', doc), assets: { [a.sha]: a.path } };
}

const envelopeCall = (s: Scene, store: string, pixels: [number, number], seconds: number, warmup?: number): JsonObject => ({
  call: 'envelope', look: envelopeLook(), writer: 'agent:thread-alpha', store, scene: s.scene, assets: s.assets, render: { seconds, pixels }, ...(warmup === undefined ? {} : { warmup }),
});

function sceneRow(reply: JsonObject, what: string): JsonObject {
  answered(reply, what);
  const row = arr(reply['fixtures'], `${what}: fixtures`).map((f, i) => obj(f, `${what}: fixtures[${i}]`)).find((f) => f['fixture'] === 'scene');
  expect(row, `${what} reports the scene: ${tilde(shown(reply))}`).toBeDefined();
  return row!;
}

function missingPasses(row: JsonObject, what: string): string[] {
  const time = obj(row['frame_time'], `${what}: the scene's frame_time`);
  const names = arr(time['passes'], `${what}: frame_time.passes`).map((p, i) => str(obj(p, `${what}: passes[${i}]`)['name'], `${what}: passes[${i}].name`));
  const missing = ['preskin', ...SUBSURFACE_PASSES].filter((n) => !names.includes(n));
  if (!names.some((n) => n.startsWith('scene3d.strands'))) missing.push('scene3d.strands…');
  return missing.map((n) => `${n} (the scene's frames ran ${names.join(', ') || 'no pass'})`);
}

describe(`${ID} the combined envelope with a subsurface face and 50,000 strands`, () => {
  it(`${ID} in the combined envelope the scene with a subsurface face and 50,000 hair strands runs the pre-skin, subsurface and strand passes beside every other pass, and on the reference Mac it holds the envelope's frame time and GPU memory, where planted strands_drawn_16_times fails its frame time`, async () => {
    requireMetal();
    const out = dir();
    const s = sceneOf(out, HD);
    const [short] = runGpu(gpu(), sub(out, 'short'), [envelopeCall(s, sub(out, 'short-store'), HD, 1, 10)]);
    expect(missingPasses(sceneRow(short!, 'a 1 s envelope'), 'a 1 s envelope'), 'the envelope\'s scene runs the head\'s pre-skin, its subsurface and its strands').toEqual([]);

    const screen = await requireReferenceMac('the combined envelope');
    const full = sceneOf(sub(out, 'full'), screen);
    const t = timedRounds(out, 1, false, [
      { name: 'change', bin: gpu(), out: sub(out, 'change'), calls: [envelopeCall(full, sub(out, 'store'), screen, SECONDS)] },
      { name: 'strands_drawn_16_times', bin: gpu(), planted: 'strands_drawn_16_times', out: sub(out, 'planted'), calls: [envelopeCall(full, sub(out, 'planted-store'), screen, SECONDS)] },
    ]);
    const rowOf = (side: string): JsonObject => {
      const taken = t.rounds[0]![side]!;
      expect(taken.bad, `${side}: the envelope ran`).toBeNull();
      return sceneRow(obj(taken.replies![0], `${side}: the envelope`), `${side}: the envelope`);
    };
    const [real, twin] = [rowOf('change'), rowOf('strands_drawn_16_times')];
    expect(missingPasses(real, 'the 60 s envelope'), 'the timed scene runs the head\'s pre-skin, its subsurface and its strands').toEqual([]);
    const time = obj(real['frame_time'], 'the scene: frame_time'); const memory = obj(real['gpu_memory'], 'the scene: gpu_memory');
    const twinTime = obj(twin['frame_time'], 'planted: frame_time');
    expect(num(time['limit_ms'], 'frame_time.limit_ms'), 'the scene is held to the showpiece class\'s 10 ms').toBe(SHOWPIECE_GPU_MS);
    expect(num(memory['limit_bytes'], 'gpu_memory.limit_bytes'), 'and to its 512 MB').toBe(SHOWPIECE_BYTES);
    const runs = (x: JsonObject): string => arr(x['runs'], 'runs').map((r) => shown(r, 120)).join(', ');
    const said = `at ${screen.join(' × ')}: frame time ${String(time['verdict'])} (${runs(time)}); GPU memory ${String(memory['verdict'])} (peak ${shown(memory['peak_bytes'])} B); planted strands_drawn_16_times frame time ${String(twinTime['verdict'])} (${runs(twinTime)})`;
    console.log(`${ID}: ${said}`);
    expect([time['verdict'], memory['verdict']], `the scene holds the envelope's frame time and GPU memory: ${said}`).not.toContain('FAIL');
    expect(twinTime['verdict'], `the envelope fails a strand pass that costs 16 times as much: ${said}`).not.toBe('PASS');
    if ([time['verdict'], memory['verdict']].some((v) => v !== 'PASS') || twinTime['verdict'] !== 'FAIL') inconclusive(said);
  }, TIMEOUT * 2);
});
