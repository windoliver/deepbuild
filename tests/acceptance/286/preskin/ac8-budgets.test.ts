import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { look as plainLook } from '../../419/helpers.ts';
import { WAIT_MINUTES, cleanEnv, mergeBaseGpu } from '../../526/gpu/helpers.ts';
import { walker } from '../../526/gpu/walker.ts';
import {
  AC, BIND_POSITION, ITEM, REPO, TIMEOUT, bindOperator, frameAt, framesOf, inconclusive, materialWith, none, num, onceInPreskin, requireMetal, runGpu, step,
  tilde, useBin, useDir, vertexStepsOf, walkDoc, withOperators, writeAsset, writeJson, type JsonObject,
} from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const VERTICES = 30_000;
const STEPS = 40;
const LIMIT_MS = 0.05;
const OP = 'forty_steps';
const SIZE: [number, number] = [640, 360];
const character = walker({ vertices: VERTICES });

function fortyStepOperator(): JsonObject {
  const steps: JsonObject = {};
  let last = 'bp';
  for (let k = 0; k < STEPS - 2; k++) {
    steps[`s${k}`] = k % 2 ? step('mul@1', { a: last, b: 1.0001 }) : step('add@1', { a: last, b: 0.0001 });
    last = `s${k}`;
  }
  steps['moved'] = step('sub@1', { a: last, b: 'bp' });
  steps['offset'] = step('mul@1', { a: 'moved', b: 0.01 });
  return bindOperator('Forty arithmetic steps on the bind position, written as a small vertex offset before skinning.', { bp: BIND_POSITION }, steps, { vertex_offset: 'offset' }, 0.001);
}

function budgetCall(out: string, withGraph: boolean, frames: number, extra: JsonObject = {}): JsonObject {
  const asset = writeAsset(out, character.glb);
  const plain = walkDoc({ sha: asset.sha, size: SIZE, animation: 'walk' });
  const doc = withGraph ? withOperators(plain, { [OP]: fortyStepOperator(), graph_mat: materialWith(OP) }, { [ITEM]: 'graph_mat' }) : plain;
  return { call: 'view3d', doc: writeJson(out, withGraph ? 'with-graph' : 'without-graph', doc), look: plainLook(), size: SIZE, fps: 60, frames, capture: [], timings: true, assets: { [asset.sha]: asset.path }, ...extra };
}

interface Readings { added: number[]; change: number[]; base: number[]; idle: (number | null)[]; loads: { start: number; end: number }[]; fingerprint: unknown; bad: string | null }
type Verdict = Record<string, unknown>;

describe(`${AC[8]} the bind-space graph's GPU budget`, () => {
  it(`${AC[8]} on the reference Mac, five rounds alternated with the merge base: a walking 30,000-vertex character with a 40-step bind-space graph adds under 0.05 ms of GPU per frame to the merge base's frame without it`, async () => {
    expect({ vertices: character.vertices, steps: Object.keys(((fortyStepOperator()['params'] as JsonObject)['steps']) as JsonObject).length }, 'the fixture').toEqual({ vertices: VERTICES, steps: STEPS });
    requireMetal();
    const out = dir();
    const first = frameAt(framesOf(runGpu(gpu(), out, [budgetCall(out, true, 1, { counts: true })])[0]!, 'one frame with the graph'), 0, 'one frame with the graph');
    none(onceInPreskin(vertexStepsOf(first, 'one frame with the graph'), ITEM, OP, VERTICES, 'one frame with the graph'), 'the graph runs once, in the pre-skin');
    num(first['gpu_ms'], 'one frame with the graph: gpu_ms');
    const base = await mergeBaseGpu();
    const input = writeJson(out, 'measure', { change: gpu(), base: base.bin, out, changeCall: budgetCall(out, true, 130), baseCall: budgetCall(out, false, 130) });
    const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'timed', '--wait', WAIT_MINUTES, '--', process.execPath, join(REPO, 'tests', 'acceptance', '286', 'preskin', 'measure.ts'), input], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL', env: cleanEnv() });
    if (/^INCONCLUSIVE no grant/m.test(r.stdout ?? '')) inconclusive(`no timed grant within ${WAIT_MINUTES} minutes, so nothing was timed`);
    const last = (r.stdout ?? '').trim().split('\n').reverse().find((l) => l.startsWith('{'));
    expect(r.status === 0 && last !== undefined, `measure.ts ran under a timed grant: ${tilde(`${r.stdout ?? ''}\n${r.stderr ?? ''}`).slice(-3000)}`).toBe(true);
    const readings = JSON.parse(last!) as Readings;
    expect(readings.bad, 'every timed run reported its frames\' gpu_ms').toBeNull();
    const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as { judgeLimit: (o: unknown) => Verdict };
    const judged = bench.judgeLimit({ limit: LIMIT_MS, runs: readings.added, fingerprint: readings.fingerprint, loads: readings.loads, idle: readings.idle });
    const said = `the merge base ${base.commit.slice(0, 9)}'s frame without the graph ${readings.base.map((x) => x.toFixed(4)).join(', ')} ms; the change's frame with it ${readings.change.map((x) => x.toFixed(4)).join(', ')} ms; added ${readings.added.map((x) => x.toFixed(4)).join(', ')} ms: ${String(judged['status'])} ${String(judged['reason'] ?? '')}; idle cores ${JSON.stringify(readings.idle)}; loads ${JSON.stringify(readings.loads)}`;
    console.log(`#286 AC8: ${tilde(said)}`);
    if (judged['status'] === 'FAIL') expect.fail(`FAIL: ${tilde(said)}`);
    if (judged['status'] !== 'PASS') inconclusive(tilde(said));
  }, TIMEOUT);
});
