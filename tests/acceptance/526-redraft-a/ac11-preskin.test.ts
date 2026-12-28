import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  BLUR_FRAME, BLUR_SAMPLES, FIGURE_ITEM, FPS, PASSES_OF_ONE_TIME, PLAYED, SOUGHT, TIMES, figureGlb, frameTime, paletteCountFailures, playedOrder,
  positionFailures, reachedLabel, skinnedReference, soughtOrder, type Reached,
} from './figure.ts';
import {
  AC11, BOUNDS_PATH, SKINNED_PATH, TIMEOUT, blurLook, claimId, claimOf, docId, entriesOf, failsNaming, figureDoc, frameOf, framesOf, gpuGate, none,
  preskinOf, putEvidence, reqId, requireMetal, rowOf, runGpu, runShow, scenarioOf, shown, skinningRowsOf, useBin, useDir, valueOf, verdict, writeAsset,
  writeJson, type JsonObject, type JsonValue, type Row,
} from './helpers.ts';

const LOOP: JsonObject = { kind: 'animation.loop', item: FIGURE_ITEM, placement: 'walking', pose: 2, root: 0.01 };
const CONTACTS: JsonObject = { kind: 'animation.contacts', item: FIGURE_ITEM, bones: ['foot_l', 'foot_r'], height: 0.03, speed: 0.05 };

describe(`${AC11} the walking figure is put through the palette once per evaluated time, in a buffer every pass reads`, () => {
  const gpu = useBin('deep-gpu');
  const show = useBin('deep-show');
  const dir = useDir();
  const glb = figureGlb();

  const drawn = (out: string): JsonObject => {
    const asset = writeAsset(out, glb);
    return { call: 'view3d', doc: writeJson(out, 'walk', figureDoc(asset.sha, true)), look: blurLook(null), size: [320, 240], fps: FPS, targets: ['final', 'ids'], assets: { [asset.sha]: asset.path } };
  };
  const played = (out: string): JsonObject => ({ ...drawn(out), from: 0, frames: TIMES, counts: true, preskin: [FIGURE_ITEM], evaluate: [SKINNED_PATH] });
  const sought = (out: string): JsonObject => ({ ...drawn(out), from: SOUGHT[0]!, frames: TIMES, seeks: SOUGHT.slice(1).map((to, i) => ({ after: SOUGHT[i]!, to })), counts: true, preskin: [FIGURE_ITEM], evaluate: [SKINNED_PATH] });
  const blurred = (out: string): JsonObject => ({ ...drawn(out), look: blurLook(BLUR_SAMPLES), class: 'export', from: BLUR_FRAME, frames: 1, counts: true });
  const oneTime = (out: string): JsonObject => ({ ...drawn(out), from: BLUR_FRAME, frames: 1, counts: true });

  const countFailures = (frames: Map<number, JsonObject>, run: 'played' | 'sought', order: Reached[]): string[] =>
    order.flatMap((r) => paletteCountFailures(skinningRowsOf(frameOf(frames, r.frame, run), reachedLabel(run, r)), 1, reachedLabel(run, r)));
  const readbackFailures = (frames: Map<number, JsonObject>, run: 'played' | 'sought', order: Reached[]): string[] =>
    order.flatMap((r) => {
      const label = reachedLabel(run, r);
      const f = frameOf(frames, r.frame, run);
      const cpu = entriesOf(valueOf(f, SKINNED_PATH, label), `${label}: ${SKINNED_PATH}`);
      return [
        ...positionFailures(cpu, skinnedReference(glb, frameTime(r.frame)), `${label}: the CPU-skinned vertices against the f64 linear blend`),
        ...positionFailures(preskinOf(f, label), cpu, `${label}: the pre-skinned buffer read back against the CPU-skinned vertices`),
      ];
    });

  it(`${AC11} the 10,000-vertex figure drawn by the prepass, color and object ID, 3 cascades and 2 spot maps puts 10,000 vertices through the palette in each frame and 80,000 at 8 motion-blur samples, one per sample, and its pre-skinned buffer read back matches the CPU-skinned vertices within 1e-5 m at 20 times, played and sought`, () => {
    requireMetal();
    const out = dir();
    const [p, s, b] = runGpu(gpu(), out, [played(out), sought(out), blurred(out)]);
    const pf = framesOf(p!, 'the played run'); const sf = framesOf(s!, 'the sought run'); const bf = framesOf(b!, 'the motion-blurred frame');
    const blurLabel = `frame ${BLUR_FRAME} under motion blur at ${BLUR_SAMPLES} samples`;
    none([
      ...countFailures(pf, 'played', playedOrder()),
      ...countFailures(sf, 'sought', soughtOrder()),
      ...paletteCountFailures(skinningRowsOf(frameOf(bf, BLUR_FRAME, blurLabel), blurLabel), BLUR_SAMPLES, blurLabel),
      ...readbackFailures(pf, 'played', playedOrder()),
      ...readbackFailures(sf, 'sought', soughtOrder()),
    ], 'vertices through the palette per evaluated time, and the read-back against the CPU');
  }, TIMEOUT);

  it(`${AC11} the figure's bounds at 20 times and its animation.loop and animation.contacts readings are byte for byte what they are under the planted vertex-stage twin, since both read the CPU evaluation`, () => {
    requireMetal();
    const out = dir();
    const call: JsonObject = { ...drawn(out), from: 0, frames: TIMES, evaluate: [BOUNDS_PATH] };
    const [real] = runGpu(gpu(), out, [call]);
    const [twin] = runGpu(gpu(), out, [call], 'preskin_per_pass');
    const rf = framesOf(real!, 'the bounds'); const tf = framesOf(twin!, 'the bounds under preskin_per_pass');
    const failures: string[] = [];
    for (const n of PLAYED) {
      const a = valueOf(frameOf(rf, n, 'the bounds'), BOUNDS_PATH, `frame ${n}`);
      const b = valueOf(frameOf(tf, n, 'the bounds under preskin_per_pass'), BOUNDS_PATH, `frame ${n} under preskin_per_pass`);
      if (!isBox(a)) failures.push(`frame ${n}: ${BOUNDS_PATH} is ${JSON.stringify(a)}, not [[x, y, z], [x, y, z]] with min under max`);
      if (JSON.stringify(a) !== JSON.stringify(b)) failures.push(`frame ${n}: the bounds read ${JSON.stringify(a)}, and ${JSON.stringify(b)} under preskin_per_pass`);
    }
    const evidence = join(out, 'evidence');
    mkdirSync(evidence, { recursive: true });
    const kept = putEvidence(evidence, glb);
    const claim = claimOf(docId(1), reqId(1), LOOP);
    const claims = { [claimId(1)]: { ...claim, requirements: [{ id: reqId(1), check: LOOP }, { id: reqId(2), check: CONTACTS }] } };
    const judged = (planted?: string): Row[] => {
      const [v] = runShow(show(), scenarioOf(evidence, { [docId(1)]: figureDoc(kept, false) }, claims, [verdict(claimId(1))], planted ? { planted } : {}));
      return [rowOf(v!, reqId(1), `animation.loop${planted ? ` under ${planted}` : ''}`), rowOf(v!, reqId(2), `animation.contacts${planted ? ` under ${planted}` : ''}`)];
    };
    const [loop, contacts] = judged();
    const [twinLoop, twinContacts] = judged('preskin_per_pass');
    gpuGate(loop!, 'animation.loop'); gpuGate(contacts!, 'animation.contacts');
    failures.push(...decided(loop!, 'animation.loop'), ...decided(contacts!, 'animation.contacts'));
    if (!loopRead(loop!)) failures.push(`animation.loop reads no {item: ${FIGURE_ITEM}, pose_deg, root_m} row: ${shown(loop!.raw)}`);
    if (!contacts!.issues.some((i) => i.check === 'animation.contacts' && i.raw['actual'] !== undefined)) failures.push(`animation.contacts reads no slide on the figure, whose feet move at metres a second under 3 cm: ${shown(contacts!.raw)}`);
    for (const [kind, a, b] of [['animation.loop', loop!, twinLoop!], ['animation.contacts', contacts!, twinContacts!]] as const) {
      if (reading(a) !== reading(b)) failures.push(`${kind} reads ${reading(a).slice(0, 1500)}, and under preskin_per_pass ${reading(b).slice(0, 1500)}`);
    }
    none(failures, 'the bounds and the animation checks under the program and its vertex-stage twin');
  }, TIMEOUT);

  it(`${AC11} the planted program that skins in each pass's vertex stage fails the count for one evaluated time, naming the passes`, () => {
    requireMetal();
    const out = dir();
    const [r] = runGpu(gpu(), out, [oneTime(out)], 'preskin_per_pass');
    const label = `frame ${BLUR_FRAME} under preskin_per_pass`;
    failsNaming(paletteCountFailures(skinningRowsOf(frameOf(framesOf(r!, label), BLUR_FRAME, label), label), 1, label), PASSES_OF_ONE_TIME, 'the vertex-stage twin');
  }, TIMEOUT);

  it(`${AC11} the planted pre-skin from the previous evaluated time's palette fails the read-back after a seek`, () => {
    requireMetal();
    const out = dir();
    const [s] = runGpu(gpu(), out, [sought(out)], 'preskin_previous_palette');
    failsNaming(readbackFailures(framesOf(s!, 'the sought run under preskin_previous_palette'), 'sought', soughtOrder()), [/reached by a seek from frame \d+\): the pre-skinned buffer read back/], 'the previous-palette twin');
  }, TIMEOUT);
});

function isBox(v: JsonValue): boolean {
  return Array.isArray(v) && v.length === 2 && v.every((c) => Array.isArray(c) && c.length === 3 && c.every((x) => typeof x === 'number' && Number.isFinite(x)))
    && [0, 1, 2].every((k) => ((v[0] as number[])[k]!) < ((v[1] as number[])[k]!));
}
function decided(row: Row, kind: string): string[] {
  return row.result === 'PASS' || row.result === 'FAIL' ? [] : [`${kind} is ${row.result}, so it decided nothing: ${shown(row.raw)}`];
}
function loopRead(row: Row): boolean {
  const results = Array.isArray(row.raw['results']) ? row.raw['results'] : [];
  return results.some((r) => r !== null && typeof r === 'object' && !Array.isArray(r) && r['item'] === FIGURE_ITEM && typeof r['pose_deg'] === 'number' && typeof r['root_m'] === 'number');
}
function reading(row: Row): string {
  const rest: JsonObject = { ...row.raw };
  delete rest['timing'];
  return JSON.stringify(rest);
}
