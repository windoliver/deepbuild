import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { budgetsShownAt, budgetsText } from '../../../scripts/budget-tasks.mjs';
import {
  CLIP, DOC, ID, REPO, Script, TIMEOUT, arr, atSeconds, cameraOf, clipCamera, criterion, inconclusive, isObject, load, none, num, obj, p95, prebuild, presented, referenceMac, runShow,
  scenario, show, str, timingProblem, useTemp, validateBudgets, type JsonObject,
} from './helpers.ts';
import { CONTROL, handsPiece } from './fixtures.ts';

const CRITERION = "Budgets, on the reference Mac in the local preflight, compared with the merge base: with the camera live at 30 fps a figure-class piece keeps its frame budget at 60 fps, a camera frame's entries reach the piece's next step within 40 ms of capture (p95), the detector's time shows on the meter as its own pass, and a piece with no hands@1 control starts no camera session and gains no work per frame";
const AC = criterion(6, CRITERION);

prebuild('clip');
const temp = useTemp();

const D = DOC(6);
const DETECT = 'hands.detect';
const TASK = { id: 'canvas-hands-camera', targets: { frame_ms: 1000 / 60, capture_to_step_p95_ms: 40, plain_frame_work: 0 } };
const fmt = (ms: number): string => ms.toFixed(3);

interface Frame { t: number; total: number; passes: Record<string, number> }
function meterOf(reply: JsonObject, what: string): Frame[] {
  const m = obj(reply['meter'], `${what}: meter (README: meter)`);
  return arr(m['frames'], `${what}: meter.frames`).filter(isObject).map((f, k) => ({
    t: num(f['t'], `${what}: frame ${k}.t`), total: num(f['total_ns'], `${what}: frame ${k}.total_ns`),
    passes: Object.fromEntries(arr(f['passes'], `${what}: frame ${k}.passes`).filter(isObject).map((p) => [str(p['pass'], 'a pass\'s name'), num(p['ns'], 'a pass\'s ns')])),
  }));
}
interface Live { frames: Frame[]; latencies: number[] }
function liveRun(): Live {
  const evidence = temp();
  const s = new Script();
  const shown = s.present(D, handsPiece(evidence));
  s.press(CONTROL, atSeconds(1));
  const meter = s.call({ call: 'meter', panel: 'p1', frames: 600 }, atSeconds(12));
  const camera = s.camera(atSeconds(12.1), { timings: true });
  const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { camera: clipCamera(CLIP) }), 'the figure-class fixture with the camera live at 30 fps');
  presented(r[shown]!, 'the fixture piece');
  const timings = obj(r[camera]!['timings'], `the camera's timings (${show(r[camera], 400)})`);
  return { frames: meterOf(r[meter]!, 'the live run'), latencies: arr(timings['capture_to_step_ns'], 'timings.capture_to_step_ns').map((v, k) => num(v, `capture_to_step_ns[${k}]`)) };
}
function plainRun(withCamera: boolean): { frames: Frame[]; camera: ReturnType<typeof cameraOf> } {
  const evidence = temp();
  const s = new Script();
  const shown = s.present(D, handsPiece(evidence, { withHands: false }));
  s.click([240, 120], atSeconds(1));
  const meter = s.call({ call: 'meter', panel: 'p1', frames: 600 }, atSeconds(11));
  const camera = s.camera(atSeconds(11.1));
  const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { camera: withCamera ? clipCamera(CLIP) : null }), `a piece with no hands@1 control, ${withCamera ? 'a camera attached' : 'no camera'}`);
  presented(r[shown]!, 'the piece with no hands@1 control');
  return { frames: meterOf(r[meter]!, 'the plain run'), camera: cameraOf(r[camera]!, 'the plain run\'s camera') };
}

describe(`${AC} the camera's budgets`, () => {
  it(`${AC} the detector's time shows on the meter as its own pass, and a piece with no hands@1 control starts no camera session and gains no work per frame`, () => {
    const failures: string[] = [];
    const live = liveRun();
    const detecting = live.frames.filter((f) => (f.passes[DETECT] ?? 0) > 0);
    if (detecting.length === 0) failures.push(`with the camera live, no frame of the meter shows the pass ${DETECT}: ${show(live.frames.slice(0, 2), 600)}`);
    const plain = plainRun(true);
    const bare = plainRun(false);
    if (plain.camera.state !== 'stopped' || plain.camera.transcript.length || plain.camera.indicator.system !== false || plain.camera.indicator.app !== false) failures.push(`a piece with no hands@1 control, pressed, has the camera session ${plain.camera.state} with transcript ${show(plain.camera.transcript)} and indicator ${show(plain.camera.indicator)}, want none started`);
    const named = (frames: Frame[]): string[] => [...new Set(frames.flatMap((f) => Object.keys(f.passes)))].sort();
    if (plain.frames.length === 0) failures.push('the plain piece\'s meter holds no frame');
    if (JSON.stringify(named(plain.frames)) !== JSON.stringify(named(bare.frames))) failures.push(`a piece with no hands@1 control runs the passes ${named(plain.frames).join(', ')} with a camera attached and ${named(bare.frames).join(', ')} with none: it gains work per frame`);
    if (plain.frames.some((f) => DETECT in f.passes)) failures.push(`a piece with no hands@1 control runs the pass ${DETECT}`);
    none(failures, 'the meter\'s passes');
  }, TIMEOUT);

  it(`${AC} with the camera live at 30 fps a figure-class piece keeps its frame budget at 60 fps and a camera frame's entries reach the piece's next step within 40 ms of capture (p95), recorded against the merge base on the reference Mac`, async () => {
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as JsonObject;
    const task = arr(current['tasks'], 'budgets.json: tasks').filter(isObject).find((t) => t['id'] === TASK.id);
    expect(task, `benchmarks/budgets.json has the task ${TASK.id}`).toBeDefined();
    expect(task!['targets'], `${TASK.id} holds this criterion's targets`).toEqual(TASK.targets);
    expect(task!['criteria'], `${TASK.id} names this criterion`).toContain(ID[6]);
    expect(String(task!['initialReason']), `${TASK.id} says why, naming #1186`).toMatch(/#1186\b/);
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
    const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', env });
    expect(mergeBase.status, `git merge-base HEAD origin/main: ${mergeBase.stderr}`).toBe(0);
    const base = budgetsShownAt(REPO, mergeBase.stdout.trim());
    expect(base.status, `the merge base's benchmarks/budgets.json: ${base.stderr}`).toBe(0);
    await expect(validateBudgets(current, JSON.parse(base.stdout) as JsonObject), 'the lane\'s validator accepts budgets.json against the merge base\'s').resolves.toBeUndefined();
    const before = load();
    const live = liveRun();
    const after = load();
    expect(live.latencies.length, 'the camera\'s timings hold one capture-to-step time per entry').toBeGreaterThan(0);
    const frame = p95(live.frames.map((f) => f.total)) / 1e6;
    const latency = p95(live.latencies) / 1e6;
    const said = `one reading at load ${before.toFixed(2)} to ${after.toFixed(2)}: frames at p95 ${fmt(frame)} ms (limit ${fmt(TASK.targets.frame_ms)} ms) over ${live.frames.length} frames; a camera frame's entries in place for the next step at p95 ${fmt(latency)} ms after capture (limit ${TASK.targets.capture_to_step_p95_ms} ms) over ${live.latencies.length} entries`;
    console.log(`${ID[6]}: ${said}`);
    const elsewhere = referenceMac();
    if (elsewhere) inconclusive(`${said}; ${elsewhere}`);
    const busy = await timingProblem();
    if (busy) inconclusive(`${said}; the machine isn't at rest: ${busy}`);
    none([
      ...(frame <= TASK.targets.frame_ms ? [] : [`the figure-class piece's frames with the camera live at p95 against ${fmt(TASK.targets.frame_ms)} ms: ${fmt(frame)} ms, FAIL`]),
      ...(latency <= TASK.targets.capture_to_step_p95_ms ? [] : [`a camera frame's entries reaching the next step at p95 against 40 ms: ${fmt(latency)} ms, FAIL`]),
    ], 'the budgets on the reference Mac');
  }, TIMEOUT);
});
