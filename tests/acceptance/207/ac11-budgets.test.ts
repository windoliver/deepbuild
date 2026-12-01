import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BUILD_TIMEOUT, DOC, ID, REPO, STEP, Script, TIMEOUT, arr, atSeconds, atStep, binOf, criterion, fmt, inconclusive, isObject, judgeLimit, load, none, num, obj, p99, prebuild,
  presented, runInput, runShowWith, scenario, show, timingProblem, useTemp, validateBudgets, type JsonObject,
} from './helpers.ts';
import { MIDI_WRITES, PLUGIN, TILT, deviceControl, fallbackSlider, manifestFor, midiProgram, piece, tiltBytes, tiltDeclaration } from './fixtures.ts';

const CRITERION = "Budgets, on the reference Mac in the local preflight, compared with the merge base: an input from a backend reaches the piece's next step within one frame at 60 fps, a bridge's entry within 2 ms of arrival (p99), and a piece with no device control gains no work per frame";
const AC = criterion(11, CRITERION);

prebuild('deep-show', 'deep-input');
const temp = useTemp();

const TASK = { id: 'canvas-device-input', targets: { backend_step_ms: 1000 / 60, bridge_p99_ms: 2, plain_frame_work: 0 } };
const D = DOC(11);
const SECONDS = 10;
const plainDoc = (): JsonObject => piece(temp(), { title: 'plain', controls: { level: fallbackSlider(), lamp: { kind: 'toggle', class: 'document', label: 'Lamp', role: 'switch', default: false } } });
const midiDoc = (evidence: string): JsonObject => piece(evidence, { title: 'MIDI timing', controls: { notes: deviceControl('midi@1'), level: fallbackSlider() }, rules: { id: 'rules', program: midiProgram(), reads: ['notes'], writes: MIDI_WRITES } });
const tiltDoc = (evidence: string): JsonObject => piece(evidence, { title: 'tilt timing', controls: { tilt: deviceControl(TILT, { from: PLUGIN }), level: fallbackSlider() } });
const note = (k: number): JsonObject => ({ port: 0, status: 0x90, data1: 60 + (k % 12), data2: 64 });

function timing(reply: JsonObject, field: string, what: string): number {
  const t = obj(reply['timings'], `${what}: the reply's timings (${show(reply, 400)})`);
  const ns = num(t[field], `${what}: timings.${field}`);
  expect(ns, `${what}: timings.${field} is the time the work took, above 0 ns`).toBeGreaterThan(0);
  return ns;
}
function readings(bin: string): { backend: number; bridge: number } {
  const ev = temp();
  const s = new Script();
  const shown = s.present(D, midiDoc(ev));
  const inputs = Array.from({ length: 60 }, (_, k) => s.device('midi@1', note(k), atSeconds(1) + Math.round((k + 0.5) * STEP), 'p1', { timings: true }));
  const r = runShowWith(bin, scenario(ev, { [D]: 'p1' }, s.calls), '60 MIDI notes from the backend, timed');
  presented(r[shown]!, 'the MIDI piece');
  const backend = Math.max(...inputs.map((i, k) => timing(r[i]!, 'backend_ns', `MIDI note ${k}`)));
  const ev2 = temp();
  const b = new Script();
  b.install(PLUGIN, manifestFor({ [TILT]: tiltDeclaration() }), 2);
  const tilt = b.present(D, tiltDoc(ev2));
  b.click([20, 20], atSeconds(0.5));
  const sent = Array.from({ length: 200 }, (_, k) => b.bridge(PLUGIN, { class: TILT, bytes: tiltBytes(k) }, atSeconds(1) + Math.round((k + 0.5) * STEP), { timings: true }));
  const r2 = runShowWith(bin, scenario(ev2, { [D]: 'p1' }, b.calls), '200 bridge entries, timed');
  presented(r2[tilt]!, 'the tilt piece');
  const bridge = p99(sent.map((i, k) => timing(r2[i]!, 'bridge_ns', `bridge entry ${k}`)));
  return { backend, bridge };
}

describe(`${AC} the task's budgets`, () => {
  it(`${AC} a piece with no device control gains no work per frame`, () => {
    const [plain] = runInput(plainDoc(), [60], [{ op: 'advance', t: atSeconds(SECONDS) }], 'a piece with a slider and a toggle and no device control');
    const ops = Array.from({ length: 60 }, (_, k) => [{ op: 'device', class: 'midi@1', value: note(k), t: atStep(60 + k + 0.5) }, { op: 'advance', t: atStep(60 + k + 1) }]).flat();
    const [device] = runInput(midiDoc(temp()), [60], ops, 'a piece with a MIDI device control, a note a step for a second');
    const count = (r: JsonObject | undefined, field: string): number => (typeof r?.[field] === 'number' ? r[field] : NaN);
    const failures: string[] = [];
    if (device!.track.length !== 60) failures.push(`60 notes, one a step, write ${device!.track.length} entries, want 60`);
    if (!device!.results.some((r) => count(r, 'input_work') > 0)) failures.push(`the counter counts: frames that each write a device entry show no input_work (${show(device!.results.slice(0, 2))})`);
    if (count(plain!.results[0], 'frames') !== SECONDS * 60) failures.push(`the plain piece plays ${show(plain!.results[0])} over ${SECONDS} s at 60 fps, want ${SECONDS * 60} frames`);
    if (count(plain!.results[0], 'input_work') !== 0) failures.push(`a piece with no device control does ${show(plain!.results[0]?.['input_work'])} units of input work over ${SECONDS * 60} frames, want 0`);
    none(failures, 'the input module\'s work per frame');
  }, TIMEOUT);

  it(`${AC} an input from a backend reaches the piece's next step within one frame at 60 fps and a bridge's entry within 2 ms of arrival (p99), recorded against the merge base and judged on the reference Mac`, async () => {
    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'budgets.json'), 'utf8')) as JsonObject;
    const task = arr(current['tasks'], 'budgets.json: tasks').filter(isObject).find((t) => t['id'] === TASK.id);
    expect(task, `benchmarks/budgets.json has the task ${TASK.id}`).toBeDefined();
    expect(task!['targets'], `${TASK.id} holds this criterion's targets`).toEqual(TASK.targets);
    expect(task!['margin'], `${TASK.id} compares with the merge base at the lane's margin`).toBe(0.5);
    expect(task!['criteria'], `${TASK.id} names this criterion`).toContain(ID[11]);
    expect(String(task!['initialReason']), `${TASK.id} says why, naming #207`).toMatch(/#207\b/);
    const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
    expect(mergeBase.status, `git merge-base HEAD origin/main: ${mergeBase.stderr}`).toBe(0);
    const base = spawnSync('git', ['show', `${mergeBase.stdout.trim()}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    expect(base.status, `the merge base's benchmarks/budgets.json: ${base.stderr}`).toBe(0);
    await expect(validateBudgets(current, JSON.parse(base.stdout) as JsonObject), 'the lane\'s validator accepts budgets.json against the merge base\'s').resolves.toBeUndefined();

    const once = readings(binOf('deep-show'));
    const said = `a backend's input in place for the next step in ${fmt(once.backend / 1e6)} ms at most (limit ${fmt(TASK.targets.backend_step_ms)} ms); a bridge's entry in ${fmt(once.bridge / 1e6)} ms at p99 (limit 2 ms)`;
    const problem = await timingProblem();
    if (problem) inconclusive(`one reading, debug build, load ${fmt(load())}: ${said}; a timing is judged only on a reference Mac at rest, from five release runs: ${problem}`);
    const release = binOf('deep-show', true);
    readings(release);
    const runs: { backend: number; bridge: number }[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let k = 0; k < 5; k++) {
      const start = load();
      runs.push(readings(release));
      loads.push({ start, end: load() });
    }
    const open: string[] = [];
    for (const [key, limit, name] of [['backend', TASK.targets.backend_step_ms * 1e6, 'a backend\'s input reaching the next step'], ['bridge', TASK.targets.bridge_p99_ms * 1e6, 'a bridge\'s entry at p99']] as const) {
      const values = runs.map((r) => r[key]);
      const verdict = await judgeLimit(limit, values, loads);
      expect(verdict['status'], `${name} against ${fmt(limit / 1e6)} ms: ${JSON.stringify(verdict)}`).not.toBe('FAIL');
      if (verdict['status'] !== 'PASS') open.push(`${name}: ${JSON.stringify(verdict)}`);
    }
    if (open.length) inconclusive(`the five runs at loads ${JSON.stringify(loads)}: ${open.join('; ')}`);
  }, BUILD_TIMEOUT);
});
