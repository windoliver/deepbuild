import { describe, expect, it } from 'vitest';
import {
  DOC, STEP, Script, TIMEOUT, binOf, criterion, isObject, logicOf, names, none, obj, on, prebuild, presented, runShow, scenario, sealRefusalOf, show, trackOf, useTemp,
  type JsonObject, type LogicStep,
} from './helpers.ts';
import { PEN_SAMPLES, PEN_STEP, PEN_WRITES, deviceControl, fallbackSlider, penOf, penProgram, penStroke, piece } from './fixtures.ts';

const CRITERION = "A recorded pen stroke whose pressure rises from 0 to 65,535 drives a brush width bound to pressure from 1 to 9 px, and the replay draws the same widths by evaluated value; a planted pen@1 backend that writes pressure as f32 is refused at the seal, naming the field; and a planted replay that reads the device again instead of the entry fails input.replay, naming the step";
const AC = criterion(2, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const D = DOC(2);
const CLASS = 'pen@1';
const STEPS = 180;
const F32 = 'input_pen_pressure_f32';
const READS_DEVICE = 'input_replay_reads_device';
const stroke = penStroke();
const widthOf = (pressure: number): number => 1 + (8 * pressure) / 65535;
const penDoc = (evidence: string): JsonObject => piece(evidence, {
  title: 'brush', controls: { stylus: deviceControl(CLASS, { fallback: 'width' }), width: { ...fallbackSlider('Brush width'), range: [1, 9], default: 1, increment: 1 } },
  rules: { id: 'brush', program: penProgram(), reads: ['stylus'], writes: PEN_WRITES },
});
const widths = (steps: LogicStep[]): number[] => steps.map((st) => { const v = st.arrays['brush.width']?.[0]; return typeof v === 'number' ? v : NaN; });

function live(planted?: string): { r: JsonObject[]; shown: number; track: number; logic: number; evidence: string; document: JsonObject } {
  const evidence = temp();
  const document = penDoc(evidence);
  const s = new Script();
  const shown = s.present(D, document);
  for (const p of stroke) s.input({ type: p.phase, pos: p.pos, button: 'primary', pen: penOf(p.pressure), t: p.t }, p.t);
  const track = s.track(D);
  const logic = s.logic(D, STEPS, { check: 'input.replay' });
  const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls), `the pen stroke${planted ? ` on the planted ${planted}` : ''}`, planted);
  return { r, shown, track, logic, evidence, document };
}

describe(`${AC} a pen stroke's pressure, its replay, and two planted programs`, () => {
  it(`${AC} a recorded pen stroke whose pressure rises from 0 to 65,535 drives a brush width bound to pressure from 1 to 9 px, and the replay draws the same widths by evaluated value`, () => {
    expect([stroke[0]!.pressure, stroke[PEN_SAMPLES - 1]!.pressure, widthOf(0), widthOf(PEN_STEP * (PEN_SAMPLES - 1))], 'the stroke rises from 0 to 65,535, which the brush maps onto 1 to 9 px').toEqual([0, 65535, 1, 9]);
    const { r, shown, track, logic, evidence, document } = live();
    presented(r[shown]!, 'the brush piece');
    const held = trackOf(r[track]!, 'the brush piece\'s track');
    const pen = on(held, 'stylus');
    const failures: string[] = [];
    const got = pen.map((e) => (isObject(e.value) ? e.value['pressure'] : null));
    if (JSON.stringify(got) !== JSON.stringify(stroke.map((p) => p.pressure))) failures.push(`the stylus entries hold the pressures ${show(got)}, want the stroke's ${show(stroke.map((p) => p.pressure))}, one entry per pointer sample`);
    for (const e of pen) if (e.writer !== 'you' || e.serial === null || e.serial <= 0) failures.push(`${e.seq}: the pen's entry is not yours with a gesture serial: writer ${e.writer}, serial ${String(e.serial)}`);
    const ran = logicOf(r[logic]!, 'the brush\'s logic');
    const w = widths(ran);
    const want = stroke.map((p) => widthOf(p.pressure));
    if (Math.abs((w[0] ?? NaN) - 1) > 1e-9) failures.push(`the brush is ${String(w[0])} px wide at step 0, before the stroke, want 1`);
    if (Math.abs((w[STEPS - 1] ?? NaN) - 9) > 1e-9) failures.push(`the brush is ${String(w[STEPS - 1])} px wide at step ${STEPS - 1}, after the stroke, want 9`);
    for (const x of want) if (!w.some((v) => Math.abs(v - x) <= 1e-9)) failures.push(`no step draws the width ${x.toFixed(4)} px that pressure ${Math.round(((x - 1) * 65535) / 8)} maps onto`);
    for (let k = 1; k < w.length; k++) if (!(w[k]! >= w[k - 1]! - 1e-9)) failures.push(`the width falls from ${w[k - 1]} px at step ${k - 1} to ${w[k]} px at step ${k}, though the pressure only rises`);
    const check = obj(r[logic]!['check'], `the logic call's input.replay check (${show(r[logic], 400)})`);
    if (check['kind'] !== 'input.replay' || check['verdict'] !== 'PASS') failures.push(`input.replay on the stroke: ${show(check, 600)}, want PASS`);
    none(failures.slice(0, 16), 'the brush driven by the stroke');

    const t = new Script();
    const again = t.present(D, document);
    const replay = t.logic(D, STEPS, { track: held.raw });
    const r2 = runShow(scenario(evidence, { [D]: 'p1' }, t.calls), 'the stroke\'s track replayed with no pen');
    presented(r2[again]!, 'the brush piece, for its replay');
    const w2 = widths(logicOf(r2[replay]!, 'the replay'));
    const differ = w.map((v, k) => (Object.is(v, w2[k]) ? -1 : k)).filter((k) => k >= 0);
    expect(differ.map((k) => `step ${k}: ${w[k]} px live, ${String(w2[k])} px replayed`).slice(0, 8), 'the replay of the track alone draws every step\'s width as the live run did').toEqual([]);
  }, TIMEOUT);

  it(`${AC} a planted pen@1 backend that writes pressure as f32 is refused at the seal, naming the field`, () => {
    const refusal = sealRefusalOf(binOf('deep-show'), F32, `deep-show run --planted ${F32}`);
    expect(names(refusal.raw, CLASS), `the seal's refusal names the class ${CLASS}: ${show(refusal.raw)}`).toBe(true);
    expect(names(refusal.raw, 'pressure'), `the seal's refusal names the field pressure: ${show(refusal.raw)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC} a planted replay that reads the device again instead of the entry fails input.replay, naming the step`, () => {
    const { r, shown, logic } = live(READS_DEVICE);
    presented(r[shown]!, `the brush piece on ${READS_DEVICE}`);
    const check = obj(r[logic]!['check'], `the logic call's input.replay check (${show(r[logic], 400)})`);
    expect(check['kind'], 'the check is input.replay').toBe('input.replay');
    expect(check['verdict'], `input.replay fails when its replay reads the device again: ${show(check, 800)}`).toBe('FAIL');
    const failures = (Array.isArray(check['failures']) ? check['failures'] : []).filter(isObject);
    const first = Math.floor(stroke[0]!.t / STEP);
    const step = failures.map((f) => f['step']).find((k) => typeof k === 'number');
    expect(typeof step === 'number' && Number.isInteger(step) && step >= first && step < STEPS, `a failure names the step where the replay first differs, a step of the stroke or after it (from ${first}): ${show(failures, 800)}`).toBe(true);
  }, TIMEOUT);
});
