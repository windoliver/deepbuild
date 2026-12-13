import { describe, it } from 'vitest';
import {
  CATEGORIES, TIMEOUT, TONE, brief, evidencePng, frameOf, isObject, isSha, kitOf, none, proof, requireMetal, reviewKit, run, scenarioOf,
  useFolders, useShow, type JsonObject, type Kit, type Pair,
} from './helpers.ts';

const ID = '#3227.3ae91ae2';
const show = useShow();
const folder = useFolders();

const EQUAL_FRAMES: JsonObject = {
  id: 'equal-frames', category: 'wrong_material', fixture: 'loop-exposure-clean', item: 'plate',
  patch: { ops: [{ op: 'set', id: 'plate', path: 'items/plate/name', value: 'Grey plate' }] },
};
const TOUCHES_CAMERA: JsonObject = {
  id: 'touches-camera', category: 'clipped_highlights', fixture: 'loop-exposure-clean', item: 'plate',
  patch: { ops: [
    { op: 'set', id: 'sun', path: 'items/sun/params/illuminance', value: 8 * Math.PI },
    { op: 'set', id: 'cam', path: 'items/cam/params/fov', value: 60 },
  ] },
};

function touchedBy(op: JsonObject): string {
  if (typeof op['id'] === 'string') return op['id'];
  if (isObject(op['item']) && typeof op['item']['id'] === 'string') return op['item']['id'];
  const m = typeof op['path'] === 'string' ? /^items\/([^/]+)/.exec(op['path']) : null;
  return m ? m[1]! : `the document's ${String(op['path'])}`;
}

function realFailures(kit: Kit, evidence: string): string[] {
  const failures: string[] = [];
  if (!isSha(kit.sha256)) failures.push(`the kit's hash ${brief(kit.sha256)} is no SHA-256`);
  for (const c of CATEGORIES) {
    const n = kit.pairs.filter((p) => p.category === c).length;
    if (n < 6) failures.push(`the kit holds ${n} pairs of ${c}, fewer than six`);
  }
  for (const p of kit.pairs) failures.push(...pairFailures(kit, p, evidence));
  return failures;
}

function pairFailures(kit: Kit, p: Pair, evidence: string): string[] {
  const failures: string[] = [];
  const at = `pair ${p.id} (${p.category} on ${p.item})`;
  if (!(CATEGORIES as readonly string[]).includes(p.category)) failures.push(`${at}: its category is not one of observe's but other`);
  const clean = frameOf(kit, p.clean, at), planted = frameOf(kit, p.planted, at);
  if (!planted.numbers.some((x) => x.id === p.item)) failures.push(`${at}: the planted frame's ID view doesn't number ${p.item}`);
  const touched = [...new Set(p.ops.map(touchedBy))];
  const lights = touched.filter((id) => String(isObject(clean.document['items']) && isObject(clean.document['items'][id]) ? clean.document['items'][id]['kind'] : '').startsWith('light.'));
  const alone = touched.length > 0 && touched.every((id) => id === p.item);
  const oneLight = TONE.includes(p.category) && touched.length === 1 && lights.length === 1;
  if (!alone && !oneLight) failures.push(`${at}: its patch touches ${touched.join(', ') || 'nothing'}, not ${p.item} alone${TONE.includes(p.category) ? ' or one light' : ''}`);
  if (clean.sha256 === planted.sha256) failures.push(`${at}: its two frames are equal by hash ${clean.sha256}`);
  const a = evidencePng(evidence, clean.sha256), b = evidencePng(evidence, planted.sha256);
  if (typeof a === 'string' || typeof b === 'string') { failures.push(`${at}: its frames can't be read: ${typeof a === 'string' ? a : ''} ${typeof b === 'string' ? b : ''}`); return failures; }
  if (a.w !== b.w || a.h !== b.h) { failures.push(`${at}: its frames are ${a.w} × ${a.h} and ${b.w} × ${b.h}`); return failures; }
  const [x, y, w, h] = p.region;
  if (!(w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= a.w && y + h <= a.h)) { failures.push(`${at}: its region ${brief(p.region)} is not a box in the ${a.w} × ${a.h} frame`); return failures; }
  let differing = 0;
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    const i = (yy * a.w + xx) * 4;
    if (a.rgba[i] !== b.rgba[i] || a.rgba[i + 1] !== b.rgba[i + 1] || a.rgba[i + 2] !== b.rgba[i + 2]) differing++;
  }
  if (differing === 0) failures.push(`${at}: its frames don't differ inside its region ${brief(p.region)}`);
  return failures;
}

function refusalFailures(kit: Kit, added: Kit): string[] {
  const failures: string[] = [];
  const refusal = (id: string) => added.refused.find((r) => r['pair'] === id);
  const equal = refusal('equal-frames');
  if (!equal) failures.push(`the pair equal-frames, its frames equal by hash, is not refused by name: refused ${brief(added.refused)}`);
  else if (equal['code'] !== 'kit.equal_frames') failures.push(`equal-frames is refused with ${brief(equal['code'])}, not kit.equal_frames`);
  const outside = refusal('touches-camera');
  if (!outside) failures.push(`the pair touches-camera, its patch touching the camera, is not refused by name: refused ${brief(added.refused)}`);
  else if (outside['code'] !== 'kit.patch_outside_item' || !Array.isArray(outside['items']) || !outside['items'].includes('cam')) failures.push(`touches-camera is refused as ${brief(outside)}, not kit.patch_outside_item naming cam`);
  for (const id of ['equal-frames', 'touches-camera']) if (added.pairs.some((p) => p.id === id)) failures.push(`the refused pair ${id} is in the kit`);
  if (added.sha256 !== kit.sha256) failures.push(`the kit's hash moved from ${kit.sha256} to ${added.sha256} with only refused pairs offered`);
  return failures;
}

describe(`${ID} every pair in the review kit is real, and a pair that isn't is refused from it by name`, () => {
  it(`AC1 ${ID} each pair's patch touches its planted item alone or the one light of a tone fault, and its frames differ inside that item's region`, () => {
    requireMetal('the review kit');
    const evidence = folder();
    const out = run(show(), scenarioOf(evidence, { calls: [reviewKit()] }));
    const kit = kitOf(out[0]!, 'review_kit');
    none(realFailures(kit, evidence), 'every pair in the kit is real');
    proof('kit', { sha256: kit.sha256, pairs: kit.pairs.map((p) => ({ id: p.id, category: p.category, item: p.item, ops: p.ops, region: p.region })) });
  }, TIMEOUT);

  it(`AC1 ${ID} a pair whose frames are equal by hash and one whose patch touches another item are refused from the kit, each named`, () => {
    requireMetal('the review kit');
    const out = run(show(), scenarioOf(folder(), { calls: [reviewKit(), reviewKit([EQUAL_FRAMES, TOUCHES_CAMERA])] }));
    const kit = kitOf(out[0]!, 'review_kit');
    const added = kitOf(out[1]!, 'review_kit with equal-frames and touches-camera offered');
    none(refusalFailures(kit, added), 'the two false pairs are refused by name and the kit is unchanged');
    proof('refused', added.refused);
  }, TIMEOUT);
});
