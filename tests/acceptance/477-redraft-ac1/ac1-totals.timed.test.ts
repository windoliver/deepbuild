import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ID, REPO, RUNS, SHOWPIECE_BYTES, SHOWPIECE_GPU_MS, TIMEOUT, arr, envelopeCommand, envelopeReply, frameTimeOf, inconclusive, judgeTotals, obj, passesNotRun, requireMetal, sceneRow,
  tilde, useDir, useGpu, type JsonObject, type Quiet,
} from './helpers.ts';
import { cleanEnv } from '../526/gpu/helpers.ts';
import { writeJson } from '../476/helpers.ts';

const gpu = useGpu();
const dir = useDir();
const DISPLAYS: Record<string, [number, number]> = { 'Mac15,7': [3456, 2234], 'Mac15,12': [2560, 1664], 'Mac17,10': [3472, 2266], 'Mac18,1': [3024, 1964] };
const WAIT_MINUTES = '60';
interface Bench { fingerprint(): JsonObject; judgeMachine(f: JsonObject): Quiet['machine'] }

describe(`${ID} ray-traced light in the combined envelope`, () => {
  it(`${ID} five 60 s runs at the reference Mac's full screen hold the showpiece class's 10 ms at p95 and 512 MB with rays on beside every other pass`, async () => {
    requireMetal();
    const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
    const mac = bench.fingerprint();
    const size = DISPLAYS[String(mac['model'])];
    if (!size) inconclusive(`${String(mac['model'])} is no reference Mac, so its run is a reading`);
    const out = dir();
    const command = writeJson(out, 'command', { bin: gpu(), ...envelopeCommand(out, { size, seconds: 60, warmup: 60, frames: false, volume: false }) });
    const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'timed', '--wait', WAIT_MINUTES, '--', process.execPath, fileURLToPath(new URL('./under-grant.ts', import.meta.url)), command], {
      cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL', env: cleanEnv(),
    });
    if (/^INCONCLUSIVE no grant/m.test(r.stdout ?? '')) inconclusive(`no timed grant came within ${WAIT_MINUTES} minutes, so nothing was timed`);
    const line = (r.stdout ?? '').split('\n').find((l) => l.startsWith('{"answer"'));
    expect(line, `the envelope ran under a timed grant: ${tilde(`${r.stdout ?? ''}\n${r.stderr ?? ''}`).slice(-3000)}`).toBeDefined();
    const taken = JSON.parse(line!) as { answer: string } & Omit<Quiet, 'machine'>;
    const row = sceneRow(envelopeReply(taken.answer, 'the 60 s envelope'));
    expect(passesNotRun(row)).toEqual([]);
    const time = frameTimeOf(row);
    expect([time['limit_ms'], obj(row['gpu_memory'], 'gpu_memory')['limit_bytes'], arr(time['runs'], 'runs').length], 'the scene is held to the showpiece class over five runs').toEqual([SHOWPIECE_GPU_MS, SHOWPIECE_BYTES, RUNS]);
    const judged = judgeTotals(row, { machine: bench.judgeMachine(mac), idle: taken.idle, others: taken.others });
    console.log(`${ID}: ${judged.status} at ${size.join(' × ')}: ${judged.said}`);
    if (judged.status === 'INCONCLUSIVE') inconclusive(judged.said);
    expect(judged.status, judged.said).toBe('PASS');
  }, TIMEOUT);
});
