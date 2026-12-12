import { describe, expect, it } from 'vitest';
import { TEXT_BYTES, TEXT_PAGE, textDoc } from './fixtures.ts';
import {
  DOC, FLICKS, STEP, Script, TEST_MS, appendedOf, arr, binOf, flat, inputRun, isObject, judged, mean, none, num, obj, prebuild, presented, runTimed, scenario, show, useTemp,
  type JsonObject, type Reading,
} from './helpers.ts';

prebuild(['deep-show', true], ['deep-input', false]);
const temp = useTemp();

const D = DOC(4);
const CALLS = 1000;
const STEPS = 60;
const LIMIT_NS = 20_000;
const TEXT = 'abcdefghijklmnop'.repeat(TEXT_BYTES / 16);

function oneRun(bin: string, what: string): Reading {
  const evidence = temp();
  const s = new Script();
  s.present(D, textDoc(evidence));
  s.key('Tab', 100, false);
  s.paste(TEXT);
  const commit = s.key('Enter', 100, false);
  const committedAt = s.now;
  const logic = Array.from({ length: CALLS }, () => s.logic(D, STEPS));
  const run = runTimed(bin, scenario(evidence, D, TEXT_PAGE, s.calls), what);
  presented(run.replies[0]!, `${what}: the text fixture`);
  const entries = appendedOf(run.replies[commit]!).filter((e) => e['control'] === 'note');
  expect(entries.length, `${what}: Enter commits the ${TEXT_BYTES} bytes as one entry of note at ${(committedAt / FLICKS).toFixed(3)} s: ${show(run.replies[commit], 600)}`).toBe(1);
  const failures: string[] = [];
  const ns: number[] = [];
  logic.forEach((i, k) => {
    const reply = run.replies[i]!;
    expect(reply['code'], `${what}: logic call ${k + 1} answers: ${show(reply, 800)}`).toBeUndefined();
    const steps = arr(reply['steps'], `${what}: logic call ${k + 1}: steps`).filter(isObject);
    const full = steps.filter((st) => flat(obj(st['arrays'], `${what}: logic call ${k + 1}: step ${show(st['step'])}: arrays`)['echo.len']).includes(TEXT_BYTES));
    if (!full.length) failures.push(`logic call ${k + 1}: no step of ${STEPS} reads a length of ${TEXT_BYTES} from note's slot (the commit is at step ${Math.ceil(committedAt / STEP)}): ${show(steps.slice(0, 3), 600)}`);
    for (const st of full) ns.push(num(st['fill_ns'], `${what}: logic call ${k + 1}: step ${show(st['step'])}: fill_ns, asked with timings: true`));
  });
  none(failures, `${what}: the logic item reads the 16 KiB entry`);
  return { ns: mean(ns), run };
}

const LAYER = 'main';
const CAMERA: JsonObject = { id: 'cam', kind: 'camera@1', layer: LAYER, name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [320, 180, 0], view_width: 640 } };
const KNOB: JsonObject = { id: 'knob', kind: 'test.rect@1', layer: LAYER, name: 'Knob', order: 'a1', params: { w: 20, h: 20, fill: [255, 255, 255] }, at: { pos: [190, 170, 0] } };
const GAIN: JsonObject = { kind: 'slider', class: 'document', label: 'Gain', role: 'slider', range: [0, 1], default: 0.5, handle: { item: 'knob', along: 'x', travel: 200, drag: 'along' } };
function boardDoc(tag: string, extra: JsonObject = {}): JsonObject {
  return {
    format: 1, id: `doc-543-${tag}`, profile: 'board', title: `#543 ${tag}`, description: `The #543 budget fixture ${tag}.`, size: [640, 360], camera: 'cam',
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    controls: { gain: GAIN }, items: { cam: CAMERA, knob: KNOB }, ...extra,
  };
}
function workOver(bin: string, doc: JsonObject, fps: number, what: string): number {
  const [answer] = inputRun(bin, [{ doc, viewport: [640, 360], fps: [fps, 1], summary: true, ops: [{ op: 'advance', t: 10 * FLICKS }] }], what);
  const result = obj(arr(answer!['results'], `${what}: results`)[0], `${what}: the advance's result`);
  return num(result['input_work'], `${what}: input_work over 10 s`);
}

describe('#543.f5ff3dd2 filling a read region with a 16 KiB text entry, and no work per frame without these controls', () => {
  it('#543.f5ff3dd2 a document without these controls gains no work per frame, and filling a read region with a 16 KiB text entry takes under 20 µs, judged on five runs after warm-up', (ctx) => {
    const input = binOf('deep-input', false);
    for (const fps of [60, 120]) {
      expect(workOver(input, boardDoc('plain'), fps, `a document with a slider and none of the point, actions, text or scroll controls at ${fps} fps`), `a document without these controls at ${fps} fps gains no input work per frame over 10 s`).toBe(0);
    }
    const tour = boardDoc('tour', { tour: { keys: { gain: [[0, 0.2, 'hold'], [0.5, 0.8, 'hold']] }, idle_after: 1.4, resume_after: 3.6, loop: true } });
    expect(workOver(input, tour, 60, 'the same document with a tour keying its slider'), 'the counter counts: a document whose tour writes entries shows work').toBeGreaterThan(0);

    const bin = binOf('deep-show', true);
    oneRun(bin, 'the warm-up run');
    const readings = [1, 2, 3, 4, 5].map((k) => oneRun(bin, `run ${k} of ${CALLS} logic replays`));
    expect(readings.every((r) => Number.isFinite(r.ns) && r.ns > 0), 'each run reads a fill time').toBe(true);
    judged(ctx, `a step's read-region fill with the ${TEXT_BYTES} byte entry, the mean over ${CALLS} logic replays a run`, LIMIT_NS, readings);
  }, TEST_MS); // deadline: deep-input's sessions and six deep-show runs; this only turns a hang into a failure
});
