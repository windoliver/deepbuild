import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { look as plainLook } from '../../419/helpers.ts';
import {
  AC, REPO, TIMEOUT, WAIT_MINUTES, cleanEnv, frameAt, framesOf, inconclusive, mergeBaseGpu, none, num, obj, requireMetal, runGpu, tilde, useBin, useDir,
  walkDoc, writeAsset, writeJson, type JsonObject,
} from './helpers.ts';
import { walker } from './walker.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const BONES = 100;
const VERTICES = 50_000;
const SIZE: [number, number] = [1280, 720];
const character = walker({ vertices: VERTICES, bones: BONES });

function budgetCall(out: string, frames: number): JsonObject {
  const asset = writeAsset(out, character.glb);
  const doc = writeJson(out, 'budget', walkDoc({ sha: asset.sha, size: SIZE, animation: 'walk' }));
  return { call: 'view3d', doc, look: plainLook(), size: SIZE, fps: 60, frames, capture: [], timings: true, assets: { [asset.sha]: asset.path } };
}

interface Readings { change: { cpu_us: number[]; gpu_ms: number[] }; base: (number | string)[]; idle: (number | null)[]; loads: { start: number; end: number }[]; fingerprint: unknown; bad: string | null }
type Verdict = Record<string, unknown>;

describe(`${AC[14]} the skinned character's budgets`, () => {
  it(`${AC[14]} the palette uploads 48 B per bone: 4,800 B a frame for the 100-bone character`, () => {
    requireMetal();
    const out = dir();
    expect(character.bones.length, 'the character has 100 bones').toBe(BONES);
    const frames = framesOf(runGpu(gpu(), out, [budgetCall(out, 10)])[0]!, 'the 100-bone walk');
    const failures: string[] = [];
    for (let n = 0; n < 10; n++) {
      const bytes = num(obj(frameAt(frames, n, 'the 100-bone walk')['skinning'], `frame ${n}: skinning`)['palette_bytes'], `frame ${n}: skinning.palette_bytes`);
      if (bytes !== 48 * BONES) failures.push(`frame ${n}: ${bytes} B of palette uploaded, ${48 * BONES} wanted`);
    }
    none(failures, 'the palette uploads');
  }, TIMEOUT);

  it(`${AC[14]} on the reference Mac, five runs alternated with the merge base: evaluating the 100-bone character's bones takes under 30 µs of CPU a frame, and skinning its 50,000 vertices under 0.1 ms of GPU`, async () => {
    requireMetal();
    const out = dir();
    const first = frameAt(framesOf(runGpu(gpu(), out, [budgetCall(out, 1)])[0]!, 'one frame of the 100-bone walk'), 0, 'one frame');
    const skinning = obj(first['skinning'], 'one frame: skinning');
    num(skinning['cpu_us'], 'one frame: skinning.cpu_us'); num(skinning['gpu_ms'], 'one frame: skinning.gpu_ms');
    const base = await mergeBaseGpu();
    const input = writeJson(out, 'measure', { change: gpu(), base: base.bin, out, call: budgetCall(out, 130) });
    const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'timed', '--wait', WAIT_MINUTES, '--', process.execPath, join(REPO, 'tests', 'acceptance', '526', 'gpu', 'measure.ts'), input], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL', env: cleanEnv() });
    if (/^INCONCLUSIVE no grant/m.test(r.stdout ?? '')) inconclusive(`no timed grant within ${WAIT_MINUTES} minutes, so nothing was timed`);
    const last = (r.stdout ?? '').trim().split('\n').reverse().find((l) => l.startsWith('{'));
    expect(r.status === 0 && last !== undefined, `measure.ts ran under a timed grant: ${tilde(`${r.stdout ?? ''}\n${r.stderr ?? ''}`).slice(-3000)}`).toBe(true);
    const readings = JSON.parse(last!) as Readings;
    expect(readings.bad, 'every timed run reported its frames\' skinning').toBeNull();
    const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as { judgeLimit: (o: unknown) => Verdict };
    const judged = (limit: number, runs: number[]): Verdict => bench.judgeLimit({ limit, runs, fingerprint: readings.fingerprint, loads: readings.loads, idle: readings.idle });
    const cpu = judged(30, readings.change.cpu_us); const gpuTime = judged(0.1, readings.change.gpu_ms);
    const said = `the merge base ${base.commit.slice(0, 9)} frame gpu_ms by round ${JSON.stringify(readings.base)}; the change's bones ${readings.change.cpu_us.join(', ')} µs: ${String(cpu['status'])} ${String(cpu['reason'] ?? '')}; its pre-skin ${readings.change.gpu_ms.join(', ')} ms: ${String(gpuTime['status'])} ${String(gpuTime['reason'] ?? '')}; idle cores ${JSON.stringify(readings.idle)}`;
    console.log(`#526 AC14: ${tilde(said)}`);
    const failed = [cpu, gpuTime].filter((v) => v['status'] === 'FAIL');
    if (failed.length) expect.fail(`FAIL: ${tilde(said)}`);
    if ([cpu, gpuTime].some((v) => v['status'] !== 'PASS')) inconclusive(tilde(said));
  }, TIMEOUT);
});

