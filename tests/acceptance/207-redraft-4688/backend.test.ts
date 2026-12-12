import { describe, expect, it } from 'vitest';
import {
  DOC, FLICKS, FRAME_NS, ID, PLUGIN, RUNS, STEP, Script, arr, bench, binsOf, bridgeControl, isObject, midiHex, none, note, notesPiece, obj, plainPiece, prebuild,
  presented, runInput, runShow, scenario, show, timedRun, judge, unfit, useTemp, type JsonObject, type Timed,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const NOTES = 300;
const D = DOC(1);
const arrival = (k: number): number => Math.round(FLICKS + k * STEP * 0.73 + 37);

function notes(bin: string, check: boolean): number[] {
  const s = new Script();
  const shown = s.present(D, notesPiece());
  const sent = Array.from({ length: NOTES }, (_, k) => s.add({ call: 'input', panel: 'p1', event: { type: 'device', class: 'midi@1', value: { ...note(k) } }, timings: true }, arrival(k)));
  const replies = runShow(bin, scenario(temp(), D, s.calls), `${NOTES} MIDI notes from the input backend into a piece whose device control reads midi@1`);
  if (check) presented(replies[shown]!, 'the piece whose device control reads midi@1 from the input backend');
  const failures: string[] = [];
  const took = sent.map((i, k) => {
    const reply = replies[i]!;
    const at = s.atOf(i);
    const timings: JsonObject = isObject(reply['timings']) ? reply['timings'] : {};
    const ns = timings['backend_ns'];
    if (typeof ns !== 'number' || !(ns > 0)) failures.push(`note ${k}: the reply carries no timings.backend_ns, the time from the backend's input to its entry on the track (${show(reply, 400)})`);
    if (check) {
      const appended = Array.isArray(reply['appended']) ? reply['appended'] : [];
      const e = appended[0];
      if (appended.length !== 1 || !isObject(e)) failures.push(`note ${k} at ${at}: appended ${show(appended, 300)}, want one entry`);
      else {
        const t = e['t'];
        if (e['control'] !== 'notes') failures.push(`note ${k}: its entry is on ${show(e['control'])}, not notes`);
        if (typeof t !== 'number' || t < at || t > at + STEP) failures.push(`note ${k} arrived at ${at} and is stamped ${show(t)}: not before the piece's next step, at most one frame of ${STEP} flicks after it`);
        if (e['writer'] !== 'you' || typeof e['serial'] !== 'number' || !(e['serial'] > 0)) failures.push(`note ${k}: writer ${show(e['writer'])}, serial ${show(e['serial'])}: a hardware entry is yours with its gesture serial`);
        if (e['bytes'] !== midiHex(note(k))) failures.push(`note ${k}: bytes ${show(e['bytes'])}, want ${midiHex(note(k))}`);
      }
    }
    return typeof ns === 'number' ? ns : NaN;
  });
  none(failures, 'each note from the backend reaches the track before the piece\'s next step');
  return took;
}

function noWork(showBin: string, inputBin: string): void {
  const s = new Script();
  const shown = s.present(D, plainPiece());
  const sent = Array.from({ length: 60 }, (_, k) => s.add({ call: 'input', panel: 'p1', event: { type: 'device', class: 'midi@1', value: { ...note(k) } } }, arrival(k)));
  const replies = runShow(showBin, scenario(temp(), D, s.calls), '60 MIDI notes from the input backend while a piece with no device control shows');
  presented(replies[shown]!, 'the piece with no device control');
  const failures: string[] = [];
  sent.forEach((i, k) => {
    const appended = replies[i]!['appended'];
    if (Array.isArray(appended) && appended.length) failures.push(`note ${k} wrote ${show(appended, 300)} into the piece with no device control`);
  });
  const ops: JsonObject[] = [];
  for (let f = 1; f <= 600; f++) {
    const k = f - 1;
    ops.push({ op: 'device', class: 'midi@1', value: { ...note(k) }, t: Math.round((f - 0.5) * STEP) });
    ops.push({ op: 'bridge', plugin: PLUGIN, class: 'midi@1', bytes: midiHex(note(k)), t: Math.round((f - 0.5) * STEP) + 1 });
    ops.push({ op: 'advance', t: Math.round(f * STEP) });
  }
  const gearAndNotes = { ...notesPiece(), controls: { ...(notesPiece()['controls'] as JsonObject), bridged: bridgeControl() } };
  const [plain, devices] = runInput(inputBin, [
    { doc: plainPiece(), viewport: [480, 240], fps: [60, 1], ops, summary: true },
    { doc: gearAndNotes, viewport: [480, 240], fps: [60, 1], ops, summary: true },
  ], '600 frames at 60 fps, each with a MIDI note from the backend and one from a bridge');
  const sum = (a: JsonObject, field: string, kind: string): number => arr(a['results'], 'results').reduce<number>((total, r, i) => {
    const v = obj(r, `results[${i}]`)[field];
    return ops[i]!['op'] === kind && typeof v === 'number' ? total + v : total;
  }, 0);
  const work = (a: JsonObject): number => ['device', 'bridge', 'advance'].reduce((t, kind) => t + sum(a, 'input_work', kind), 0);
  if (sum(devices!, 'input_work', 'device') !== 600 || sum(devices!, 'input_work', 'bridge') !== 600) failures.push(`the counter counts: a piece with a hardware and a bridged midi@1 control shows ${sum(devices!, 'input_work', 'device')} units of work for 600 notes from the backend and ${sum(devices!, 'input_work', 'bridge')} for 600 from the bridge, want 600 each`);
  if (sum(plain!, 'frames', 'advance') !== 600) failures.push(`the piece with no device control plays ${sum(plain!, 'frames', 'advance')} frames over 10 s at 60 fps, want 600`);
  if (work(plain!) !== 0) failures.push(`the piece with no device control does ${work(plain!)} units of input work over 600 frames with a note from the backend and one from a bridge in each, want 0`);
  none(failures, 'a piece with no device control gains no work per frame');
}

describe(`#207.8482c39f an input from a backend within one frame at 60 fps, and no work for a piece without a device control`, () => {
  it(`#207.8482c39f an input from a backend reaches the piece's next step within one frame at 60 fps, and a piece with no device control gains no work per frame, judged on the reference Mac`, async (ctx) => {
    const bins = binsOf();
    noWork(bins.show, bins.input);
    notes(bins.show, true);
    const b = await bench();
    const fp = b.fingerprint();
    const problem = unfit(b, fp);
    if (problem) ctx.skip(`INCONCLUSIVE: the timing is judged only on a fit reference Mac: ${problem}`);
    const slowest = (all: number[]): number => Math.max(...all);
    timedRun(b, () => notes(bins.show, false), slowest);
    const runs: Timed[] = [];
    for (let k = 0; k < RUNS; k++) runs.push(timedRun(b, () => notes(bins.show, false), slowest));
    const v = judge(b, fp, 'the slowest note from the backend to the track, over each run', FRAME_NS, runs);
    expect(v.status, `${ID} ${v.shown}`).not.toBe('FAIL');
    if (v.mustPass) expect(v.status, `${ID} on a fit reference Mac with every run leaving a core or more idle, the judge reads the idle cores, not the planted load: ${v.shown}`).toBe('PASS');
    if (v.status !== 'PASS') ctx.skip(`INCONCLUSIVE ${v.shown}`);
    // deadline: two deep-show scenarios and two deep-input sessions, then a warm-up and five runs of at least half a second
  }, 600_000);
});
