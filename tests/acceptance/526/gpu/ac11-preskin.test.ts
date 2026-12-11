import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { claimId, claimOf, docId, putEvidence, reqId, rowOf, scenarioOf, verdict, run as runShow } from '../../1938/helpers.ts';
import {
  AC, ITEM, PLACEMENT, TIMEOUT, arr, blurLook, frameAt, framesOf, none, failsNaming, num, obj, passCountDoc, requireMetal, runGpu, skinnedOf, str,
  useBin, useDir, valueOf, vertexGaps, writeAsset, writeJson, type JsonObject, type Planted,
} from './helpers.ts';
import { walker } from './walker.ts';

const gpu = useBin('deep-gpu');
const show = useBin('deep-show');
const dir = useDir();
const FPS = 20;
const SIZE: [number, number] = [480, 360];
const VERTICES = 10_000;
const character = walker({ vertices: VERTICES });
const TIMES = 20;
const ORDER = Array.from({ length: TIMES }, (_, k) => (TIMES - 1 + 7 * k) % TIMES);
const SEEKS = ORDER.slice(1).map((to, k) => ({ after: ORDER[k]!, to }));

function call(out: string, samples: number | null, extra: JsonObject): JsonObject {
  const asset = writeAsset(out, character.glb);
  const doc = writeJson(out, `pass-count-${samples ?? 1}`, passCountDoc(asset.sha));
  return { call: 'view3d', doc, look: blurLook(samples), size: SIZE, fps: FPS, assets: { [asset.sha]: asset.path }, ...extra };
}
const oneFrame = (out: string, samples: number | null): JsonObject =>
  call(out, samples, { from: 7, frames: 1, capture: 'every', targets: ['final', 'ids'], counts: true });

interface Skinning { pass: string; item: string; vertices: number }
function skinningOf(frame: JsonObject, what: string): Skinning[] {
  const counts = obj(frame['counts'], `${what}: counts`);
  return arr(counts['skinning'], `${what}: counts.skinning`).map((r, i) => {
    const o = obj(r, `${what}: counts.skinning[${i}]`);
    return { pass: str(o['pass'], `${what}: skinning[${i}].pass`), item: str(o['item'], `${what}: skinning[${i}].item`), vertices: num(o['vertices'], `${what}: skinning[${i}].vertices`) };
  });
}
function countFailures(rows: Skinning[], want: number, what: string): string[] {
  const mine = rows.filter((r) => r.item === ITEM);
  const total = mine.reduce((s, r) => s + r.vertices, 0);
  const passes = [...new Set(mine.map((r) => r.pass))];
  const failures = mine.filter((r) => r.pass !== 'preskin').map((r) => `${what}: the ${r.pass} pass blends the palette over ${r.vertices} vertices of ${ITEM}`);
  if (total !== want) failures.push(`${what}: ${total} vertices of ${ITEM} go through the palette, ${want} wanted, in the passes ${passes.join(', ')}`);
  return failures;
}

function readbackFailures(frames: JsonObject[], what: string): string[] {
  const failures: string[] = [];
  for (let n = 0; n < TIMES; n++) {
    const f = frameAt(frames, n, what);
    const cpu = skinnedOf(valueOf(f, `items/${ITEM}/skinned`, what), `${what}: frame ${n}: skinned`);
    const preskin = obj(f['preskin'], `${what}: frame ${n}: preskin`);
    const gpuRead = skinnedOf(preskin[ITEM], `${what}: frame ${n}: preskin.${ITEM}`);
    expect(gpuRead.map((s) => `${s.node}/${s.primitive}`), `${what}: frame ${n}: the read-back primitives are the CPU's`).toEqual(cpu.map((s) => `${s.node}/${s.primitive}`));
    cpu.forEach((c, k) => {
      failures.push(...vertexGaps(gpuRead[k]!.positions, c.positions, 1e-5, `${what}: frame ${n}: read-back positions against the CPU's`));
      failures.push(...vertexGaps(gpuRead[k]!.normals, c.normals, 1e-5, `${what}: frame ${n}: read-back normals against the CPU's`));
    });
  }
  return failures;
}
const readbackCalls = (out: string): JsonObject[] => [
  call(out, null, { frames: TIMES, capture: [], preskin: [ITEM], evaluate: [`items/${ITEM}/skinned`] }),
  call(out, null, { from: ORDER[0]!, frames: TIMES, seeks: SEEKS, capture: [], preskin: [ITEM], evaluate: [`items/${ITEM}/skinned`] }),
];

function boundsOf(bin: string, out: string, planted?: Planted): string[] {
  const [reply] = runGpu(bin, out, [call(out, null, { frames: TIMES, capture: [], evaluate: [`items/${ITEM}/bounds`] })], planted);
  const frames = framesOf(reply!, `the bounds${planted ? ` under ${planted}` : ''}`);
  return Array.from({ length: TIMES }, (_, n) => {
    const v = valueOf(frameAt(frames, n, 'the bounds'), `items/${ITEM}/bounds`, 'the bounds');
    const box = arr(v, `frame ${n}: bounds`);
    expect(box.length === 2 && box.every((c) => Array.isArray(c) && c.length === 3 && c.every((x) => typeof x === 'number')), `frame ${n}: bounds is [[x, y, z], [x, y, z]], got ${JSON.stringify(v)}`).toBe(true);
    return JSON.stringify(v);
  });
}

const CHECKS: JsonObject[] = [
  { kind: 'animation.loop', item: ITEM, placement: PLACEMENT },
  { kind: 'animation.contacts', item: ITEM, bones: ['foot_l', 'foot_r'] },
];
function checkRows(bin: string, evidence: string, planted?: Planted): string[] {
  const sha = putEvidence(evidence, character.glb);
  const doc = docId(1);
  const claims: JsonObject = Object.fromEntries(CHECKS.map((check, k) => [claimId(k + 1), claimOf(doc, reqId(k + 1), check)]));
  const replies = runShow(bin, scenarioOf(evidence, { [doc]: passCountDoc(sha, false) }, claims, CHECKS.map((_, k) => verdict(claimId(k + 1))), planted ? { planted } : {}));
  return replies.map((r, k) => {
    const row = rowOf(r, reqId(k + 1), `${String(CHECKS[k]!['kind'])}${planted ? ` under ${planted}` : ''}`);
    expect(['PASS', 'FAIL'], `${String(CHECKS[k]!['kind'])} decides on the walk: ${JSON.stringify(row.raw).slice(0, 1500)}`).toContain(row.result);
    return JSON.stringify(row.raw);
  });
}

describe(`${AC[11]} the pre-skin, once per evaluated time`, () => {
  it(`${AC[11]} a walking 10,000-vertex character drawn by the prepass, color and object ID, 3 cascades and 2 spot maps puts 10,000 vertices through the palette in that frame, and 80,000 under motion blur at 8 samples, all in the pre-skin`, () => {
    requireMetal();
    const out = dir();
    expect(character.vertices, 'the fixture has 10,000 vertices').toBe(VERTICES);
    const [plain, blurred] = runGpu(gpu(), out, [oneFrame(out, null), oneFrame(out, 8)]);
    const one = skinningOf(frameAt(framesOf(plain!, 'one frame'), 7, 'one frame'), 'one frame');
    const eight = skinningOf(frameAt(framesOf(blurred!, 'one frame at 8 samples'), 7, 'one frame at 8 samples'), 'one frame at 8 samples');
    none([...countFailures(one, VERTICES, 'one frame'), ...countFailures(eight, 8 * VERTICES, 'one frame at 8 samples')], 'the vertices through the palette');
  }, TIMEOUT);

  it(`${AC[11]} the planted program that skins in each pass's vertex stage puts 10,000 vertices through the palette per pass and fails the count, naming the passes`, () => {
    requireMetal();
    const out = dir();
    const [reply] = runGpu(gpu(), out, [oneFrame(out, null)], 'preskin_per_pass');
    const rows = skinningOf(frameAt(framesOf(reply!, 'one frame under preskin_per_pass'), 7, 'one frame'), 'one frame under preskin_per_pass');
    const passes = [...new Set(rows.filter((r) => r.item === ITEM).map((r) => r.pass))];
    expect(rows.filter((r) => r.item === ITEM).reduce((s, r) => s + r.vertices, 0), `the twin puts 10,000 vertices through the palette in each of its passes ${passes.join(', ')}`).toBe(VERTICES * passes.length);
    failsNaming(countFailures(rows, VERTICES, 'one frame under preskin_per_pass'), ['prepass', 'color', 'cascade.0', 'local.spot_a.', 'local.spot_b.', ...passes], 'preskin_per_pass');
  }, TIMEOUT);

  it(`${AC[11]} the pre-skinned buffer read back matches the CPU-skinned vertices within 1e-5 m at 20 times, played and sought in a scrambled order`, () => {
    requireMetal();
    const out = dir();
    const [played, sought] = runGpu(gpu(), out, readbackCalls(out));
    none([...readbackFailures(framesOf(played!, 'played'), 'played'), ...readbackFailures(framesOf(sought!, 'sought'), 'sought')], 'the pre-skin read back');
  }, TIMEOUT);

  it(`${AC[11]} the planted pre-skin from the previous evaluated time's palette fails the read-back after a seek`, () => {
    requireMetal();
    const out = dir();
    const [, sought] = runGpu(gpu(), out, readbackCalls(out), 'preskin_previous_palette');
    failsNaming(readbackFailures(framesOf(sought!, 'sought under preskin_previous_palette'), 'sought'), ['sought: frame'], 'preskin_previous_palette');
  }, TIMEOUT);

  it(`${AC[11]} the item's bounds at 20 times and its animation.loop and animation.contacts rows read byte for byte what they read under the planted vertex-stage twin`, () => {
    requireMetal();
    const out = dir();
    const bounds = boundsOf(gpu(), out); const twinBounds = boundsOf(gpu(), out, 'preskin_per_pass');
    const failures = bounds.flatMap((b, n) => (b === twinBounds[n] ? [] : [`frame ${n}: bounds ${b}, under the twin ${twinBounds[n]}`]));
    const rows = checkRows(show(), join(out, 'evidence')); const twinRows = checkRows(show(), join(out, 'evidence-twin'), 'preskin_per_pass');
    rows.forEach((r, k) => { if (r !== twinRows[k]) failures.push(`${String(CHECKS[k]!['kind'])}: ${r.slice(0, 600)}, under the twin ${twinRows[k]!.slice(0, 600)}`); });
    none(failures, 'what the CPU evaluation gives, with and without the vertex-stage twin');
  }, TIMEOUT);
});

