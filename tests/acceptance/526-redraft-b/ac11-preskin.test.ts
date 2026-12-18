import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC11, PLACEMENT, TIMEOUT, claimId, docId, failsNaming, frameOf, framesOf, none, obj, passCountDoc, passLook, positionsOf, putEvidence, reqId, requireMetal, rowOf, runGpu, runShow, scenarioOf,
  skinningRows, useBin, useDir, valueOf, verdict, view3d, writeAsset, writeJson, type JsonObject, type JsonValue,
} from './helpers.ts';
import { BLUR_SAMPLES, CHARACTER, COUNT_FRAME, FPS, NAMED, PLAN, WALK, characterGlb, paletteFailures, reachOf, readbackFailures, seeksOf, skinnedPositions } from './reference.ts';

const BOUNDS = `items/${CHARACTER}/bounds`;
const SKINNED = `items/${CHARACTER}/skinned`;
const DOC = docId(5261);
const CLAIM = claimId(5261);
const LOOP = reqId(52611);
const CONTACTS = reqId(52612);
const withoutTiming = (row: JsonObject): JsonObject => Object.fromEntries(Object.entries(row).filter(([k]) => k !== 'timing'));

function boundsFailures(v: JsonValue | undefined): string[] {
  const ok = Array.isArray(v) && v.length === 2 && v.every((c) => Array.isArray(c) && c.length === 3 && c.every((x) => typeof x === 'number' && Number.isFinite(x)));
  if (!ok) return [`${BOUNDS} reads ${JSON.stringify(v)}, not two corners of three numbers`];
  const [lo, hi] = v as number[][];
  return lo!.every((x, k) => x < hi![k]!) ? [] : [`${BOUNDS} reads ${JSON.stringify(v)}, whose low corner isn't below its high one`];
}

describe(AC11, () => {
  const gpu = useBin('deep-gpu');
  const show = useBin('deep-show');
  const dir = useDir();

  it(`${AC11} a frame drawn in eight passes puts the character's 10,000 vertices through the palette once and 80,000 under 8 blur samples; the per-pass twin fails on the count naming its passes while its bounds and animation checks read byte for byte the same`, () => {
    requireMetal();
    const glb = characterGlb();
    const asset = writeAsset(dir(), glb);
    const doc = writeJson(dir(), 'pass-count', { id: 'pass-count-526-b', ...passCountDoc(asset.sha) });
    const frameCall = (blurred: boolean): JsonObject => view3d({ doc, asset, look: passLook(blurred), from: COUNT_FRAME, frames: 1, fps: FPS, extra: { counts: true, capture: [COUNT_FRAME], targets: ['final', 'ids'], evaluate: [BOUNDS] } });
    const [plain, blurred] = runGpu(gpu(), dir(), [frameCall(false), frameCall(true)]);
    const frame = frameOf(framesOf(plain!, 'the plain frame'), COUNT_FRAME, 'the plain frame');
    const blurFrame = frameOf(framesOf(blurred!, 'the blurred frame'), COUNT_FRAME, 'the blurred frame');
    const bounds = valueOf(frame, BOUNDS, 'the plain frame');
    none([
      ...paletteFailures(skinningRows(frame, 'the plain frame'), 1, `frame ${COUNT_FRAME}`),
      ...paletteFailures(skinningRows(blurFrame, 'the blurred frame'), BLUR_SAMPLES, `frame ${COUNT_FRAME} under ${BLUR_SAMPLES} blur samples`),
      ...boundsFailures(bounds),
    ], 'the program skins the character once per evaluated time');

    const [twin] = runGpu(gpu(), dir(), [frameCall(false)], 'preskin_per_pass');
    const twinFrame = frameOf(framesOf(twin!, 'preskin_per_pass'), COUNT_FRAME, 'preskin_per_pass');
    failsNaming(paletteFailures(skinningRows(twinFrame, 'preskin_per_pass'), 1, `frame ${COUNT_FRAME}`), NAMED.preskin_per_pass, 'preskin_per_pass');
    expect(JSON.stringify(valueOf(twinFrame, BOUNDS, 'preskin_per_pass')), `${BOUNDS} under preskin_per_pass reads what the program reads`).toBe(JSON.stringify(bounds));

    const evidence = join(dir(), 'evidence');
    mkdirSync(evidence, { recursive: true });
    putEvidence(evidence, glb);
    const claim: JsonObject = {
      session: 'sess-alpha', deliverables: [DOC],
      requirements: [
        { id: LOOP, check: { kind: 'animation.loop', item: CHARACTER, placement: PLACEMENT } },
        { id: CONTACTS, check: { kind: 'animation.contacts', item: CHARACTER, bones: ['foot_l', 'foot_r'] } },
      ],
    };
    const checks = (planted?: string): JsonObject[] => {
      const [v] = runShow(show(), scenarioOf(evidence, { [DOC]: passCountDoc(asset.sha) }, { [CLAIM]: claim }, [verdict(CLAIM)], planted ? { planted } : {}));
      return [LOOP, CONTACTS].map((req) => {
        const row = rowOf(v!, req, `${planted ?? 'the program'}'s ${req === LOOP ? 'animation.loop' : 'animation.contacts'}`);
        expect(['PASS', 'FAIL'], `${planted ?? 'the program'}: the ${req === LOOP ? 'animation.loop' : 'animation.contacts'} check ran: ${JSON.stringify(row.raw).slice(0, 1500)}`).toContain(row.result);
        return withoutTiming(row.raw);
      });
    };
    expect(JSON.stringify(checks('preskin_per_pass')), 'the animation checks under preskin_per_pass read byte for byte what the program reads, timing aside').toBe(JSON.stringify(checks()));
  }, TIMEOUT);

  it(`${AC11} the pre-skinned buffer read back at 20 seeked or played times matches the CPU-skinned vertices within 1e-5 m, and the previous-palette twin fails the readback after a seek`, () => {
    requireMetal();
    const glb = characterGlb();
    const asset = writeAsset(dir(), glb);
    const doc = writeJson(dir(), 'readback', { id: 'readback-526-b', ...passCountDoc(asset.sha) });
    const call = view3d({ doc, asset, look: passLook(false), from: PLAN[0]!, frames: PLAN.length, fps: FPS, extra: { seeks: seeksOf(PLAN), preskin: [CHARACTER], evaluate: [SKINNED] } });
    const wanted = PLAN.map((n) => skinnedPositions(glb, WALK, n / FPS));
    const readback = (planted?: string): string[] => {
      const what = planted ?? 'the program';
      const [reply] = runGpu(gpu(), dir(), [call], planted);
      const frames = framesOf(reply!, what);
      return PLAN.flatMap((n, k) => {
        const f = frameOf(frames, n, what);
        const preskin = obj(f['preskin'], `${what}: frame ${n}'s preskin`)[CHARACTER];
        return readbackFailures({ frame: n, reach: reachOf(PLAN, k), preskin: positionsOf(preskin, `${what}: frame ${n}'s preskin.${CHARACTER}`), cpu: positionsOf(valueOf(f, SKINNED, what), `${what}: frame ${n}'s ${SKINNED}`), want: wanted[k]! });
      });
    };
    none(readback(), 'the pre-skinned buffer matches the CPU evaluation at every seeked or played time');
    failsNaming(readback('preskin_previous_palette'), NAMED.preskin_previous_palette, 'preskin_previous_palette');
  }, TIMEOUT);
});
