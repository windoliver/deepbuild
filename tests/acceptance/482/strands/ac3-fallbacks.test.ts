import { describe, it } from 'vitest';
import { frame0, readIds, readLinear, type Ids, type Linear } from '../../481/helpers.ts';
import { hitSphere, lum, pixelRay, type Pinhole } from '../../428/reference.ts';
import {
  AC, DARK_SKY, LICENSE, PLAIN_LOOK, TIMEOUT, arr, failsNaming, framesOf, none, obj, plainSun, requireMetal, runGpu, sceneDoc, useBin, useDir, writeAsset,
  writeJson, type JsonObject, type Planted,
} from './helpers.ts';
import { cardGlb } from './head.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SIZE: [number, number] = [320, 320];
const FACE_CAM: Pinhole = { position: [0, 0, 0.6], target: [0, 0, 0], fov: 30, size: SIZE };
const CARD_CAM: Pinhole = { position: [0, 0, 2], target: [0, 0, 0], fov: 62, size: SIZE };
const FACE_RADIUS = 0.1;
const SSS_COLOR: [number, number, number] = [1, 0.25, 0.1];
const SKIN: JsonObject = { base_color: [1, 1, 1, 1], metallic: 0, roughness: 1, specular_level: 0, subsurface: { weight: 1, color: [...SSS_COLOR, 1], radius: [0.0001, 0.0001, 0.0001], thin: false } };
const HAIR: JsonObject = { base_color: [0.02, 0.02, 0.02, 1], metallic: 0, roughness: 0.3, hair: { melanin: 1, redness: 0, roughness: 0.3, azimuthal_roughness: 0.3, tilt: 2, ior: 1.55 } };
const PLAIN: JsonObject = { base_color: [0.02, 0.02, 0.02, 1], metallic: 0, roughness: 0.3 };
const card = cardGlb();

const camera = (c: Pinhole): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position: c.position, target: c.target, fov: c.fov, near: 0.05, far: 20 } });
const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
const ball = (pos: [number, number, number]): JsonObject => ({ kind: 'ball@1', params: { radius: FACE_RADIUS, segments: 256 }, at: { pos }, material: 'skin' });
const cardItem = (sha: string, pos: [number, number, number], mat: string): JsonObject => ({ kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos }, material: mat });
const assets = (sha: string): JsonObject => ({ assets: { card: { sha256: sha, kind: 'mesh', license: LICENSE } } });

const faceDoc = (): JsonObject => sceneDoc('face-482', SIZE, { cam: camera(FACE_CAM), sky: DARK_SKY, sun: plainSun([0, 90, 0]), skin: material(SKIN), face: ball([0, 0, 0]) });
const cardDoc = (sha: string, params: JsonObject): JsonObject =>
  sceneDoc('card-482', SIZE, { cam: camera(CARD_CAM), sky: DARK_SKY, sun: plainSun([0, 0, 0]), hair: material(params), card: cardItem(sha, [0, 0, 0], 'hair') }, assets(sha));
const bothDoc = (sha: string): JsonObject => sceneDoc('both-482', SIZE, {
  cam: camera({ position: [0, 0, 4], target: [0, 0, 0], fov: 62, size: SIZE }), sky: DARK_SKY, sun: plainSun([-20, 40, 0]),
  skin: material(SKIN), hair: material(HAIR), face: ball([-0.6, 0, 0]), card: cardItem(sha, [1.4, 0, -1], 'hair'),
}, assets(sha));

interface Shot { linear: Linear; ids: Ids }
function shoot(out: string, docs: { name: string; doc: JsonObject; rung?: string }[], files: Record<string, string>): Shot[] {
  const replies = runGpu(gpu(), out, docs.map((d) => ({
    call: 'view3d', doc: writeJson(out, d.name, d.doc), look: PLAIN_LOOK, size: SIZE, frames: 1, capture: [0], targets: ['linear', 'ids'], assets: files,
    ...(d.rung ? { rung: d.rung } : {}),
  })));
  return replies.map((r, i) => { const f = frame0(r, docs[i]!.name); return { linear: readLinear(out, f.linear, SIZE, `${docs[i]!.name}: linear`), ids: readIds(out, f, `${docs[i]!.name}: ids`) }; });
}

const inside = (s: Shot, id: string, x: number, y: number): boolean => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => s.ids.at(x + dx!, y + dy!) === id);
interface Bands { past: [number, number, number]; pastCount: number; lit: [number, number, number] }
function faceBands(s: Shot): Bands {
  const past: [number, number, number] = [0, 0, 0]; const lit: [number, number, number] = [0, 0, 0]; let pastCount = 0; let litCount = 0;
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) {
    if (!inside(s, 'face', x, y)) continue;
    const p = hitSphere(FACE_CAM.position, pixelRay(FACE_CAM, x, y), [0, 0, 0], FACE_RADIUS);
    if (!p) continue;
    const nl = p[0] / FACE_RADIUS; const c = s.linear.at(x, y);
    if (nl >= -0.12 && nl <= -0.03) { pastCount++; for (let k = 0; k < 3; k++) past[k]! += c[k]!; }
    if (nl >= 0.5) { litCount++; for (let k = 0; k < 3; k++) lit[k]! += c[k]!; }
  }
  return { past: past.map((v) => v / Math.max(1, pastCount)) as [number, number, number], pastCount, lit: lit.map((v) => v / Math.max(1, litCount)) as [number, number, number] };
}

function highlightRuns(s: Shot): { along: number; across: number; ratio: number } {
  const values: number[] = [];
  let peak = -Infinity; let px = 0; let py = 0;
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) {
    if (!inside(s, 'card', x, y)) continue;
    const l = lum(s.linear.at(x, y)); values.push(l);
    if (Math.abs(x - SIZE[0] / 2) < SIZE[0] / 4 && Math.abs(y - SIZE[1] / 2) < SIZE[1] / 4 && l > peak) { peak = l; px = x; py = y; }
  }
  const floor = values.sort((a, b) => a - b)[Math.floor(values.length * 0.05)] ?? 0;
  const half = floor + (peak - floor) / 2;
  const run = (dx: number, dy: number): number => { let n = 0; for (let k = 1; ; k++) { const x = px + dx * k; const y = py + dy * k; if (s.ids.at(x, y) !== 'card' || lum(s.linear.at(x, y)) <= half) return n; n++; } };
  const along = 1 + run(1, 0) + run(-1, 0); const across = 1 + run(0, 1) + run(0, -1);
  return { along, across, ratio: Math.max(along, across) / Math.min(along, across) };
}

function cardDifference(a: Shot, b: Shot): number {
  let diff = 0; let total = 0;
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) {
    if (!inside(a, 'card', x, y) || !inside(b, 'card', x, y)) continue;
    diff += Math.abs(lum(a.linear.at(x, y)) - lum(b.linear.at(x, y))); total += lum(b.linear.at(x, y));
  }
  return total > 0 ? diff / total : 0;
}

const isFallback = (n: JsonObject): boolean => n['code'] === 'subsurface.fallback' || n['code'] === 'hair.fallback';
function reportFailures(frames: JsonObject[]): string[] {
  const reported = frames.flatMap((f) => arr(f['notices'] ?? [], `frame ${String(f['frame'])}: notices`).map((n, i) => obj(n, `frame ${String(f['frame'])}: notices[${i}]`))).filter(isFallback);
  const failures: string[] = [];
  for (const [code, item] of [['subsurface.fallback', 'face'], ['hair.fallback', 'card']] as const) {
    const n = reported.filter((r) => r['code'] === code && r['item'] === item).length;
    if (n !== 1) failures.push(`${item}: its ${code} is reported ${n} times over ${frames.length} frames drawn at the effects_off rung, once wanted`);
  }
  const other = reported.filter((r) => !((r['code'] === 'subsurface.fallback' && r['item'] === 'face') || (r['code'] === 'hair.fallback' && r['item'] === 'card')));
  if (other.length) failures.push(`fallbacks reported for what didn't fall back: ${JSON.stringify(other)}`);
  return failures;
}
function reported(out: string, planted?: Planted): string[] {
  const sha = writeAsset(out, card);
  const call: JsonObject = { call: 'view3d', doc: writeJson(out, 'both', bothDoc(sha.sha)), look: PLAIN_LOOK, size: SIZE, fps: 24, frames: 4, capture: [], rung: 'effects_off', assets: { [sha.sha]: sha.path } };
  const [reply] = runGpu(gpu(), out, [call], planted);
  const frames = framesOf(reply!, `the face and the card at the effects_off rung${planted ? ` under ${planted}` : ''}`);
  return reportFailures(frames);
}

describe(`${AC[3]} the fallbacks where the ladder turns effects off`, () => {
  it(`${AC[3]} at the effects_off rung a subsurface face lights past its shadow line in its subsurface color, as wrap translucency does, and a hair card's highlight stretches along one axis, as the anisotropic highlight does`, () => {
    requireMetal();
    const out = dir();
    const sha = writeAsset(out, card);
    const files = { [sha.sha]: sha.path };
    const [faceOff, faceOn, hairOff, hairOn, plainOff] = shoot(out, [
      { name: 'face-off', doc: faceDoc(), rung: 'effects_off' }, { name: 'face-on', doc: faceDoc() },
      { name: 'hair-off', doc: cardDoc(sha.sha, HAIR), rung: 'effects_off' }, { name: 'hair-on', doc: cardDoc(sha.sha, HAIR) },
      { name: 'plain-off', doc: cardDoc(sha.sha, PLAIN), rung: 'effects_off' },
    ], files);
    const failures: string[] = [];
    const off = faceBands(faceOff!); const on = faceBands(faceOn!);
    if (off.pastCount < 200) failures.push(`the fixture: only ${off.pastCount} face pixels lie 3 mm or more past the shadow line, 200 needed`);
    if (lum(on.past) > 0.002 * lum(on.lit)) failures.push(`the fixture: at the full rung the face is lit past its shadow line (${lum(on.past)} against ${lum(on.lit)} on its lit side), so the spread reaches there`);
    if (!(off.past[0] >= 0.02 * off.lit[0])) failures.push(`at the effects_off rung the face is dark past its shadow line: red ${off.past[0]} there against ${off.lit[0]} on its lit side, as no wrap leaves it`);
    else {
      const g = off.past[1] / off.past[0]; const b = off.past[2] / off.past[0];
      if (Math.abs(g - SSS_COLOR[1]) > 0.03 * SSS_COLOR[1] || Math.abs(b - SSS_COLOR[2]) > 0.03 * SSS_COLOR[2]) failures.push(`at the effects_off rung the light past the face's shadow line is green ${g.toFixed(4)} and blue ${b.toFixed(4)} of its red, not the subsurface color's ${SSS_COLOR[1]} and ${SSS_COLOR[2]} within 3%`);
    }
    const plain = highlightRuns(plainOff!); const hair = highlightRuns(hairOff!);
    console.log(`${AC[3]}: past the shadow line ${JSON.stringify(off.past)} against ${JSON.stringify(off.lit)} lit; the plain card's highlight runs ${plain.along} × ${plain.across} px, the hair card's ${hair.along} × ${hair.across} px`);
    if (plain.ratio > 1.2) failures.push(`the fixture: the plain card's highlight runs ${plain.along} px along x and ${plain.across} px along y, not round within 20%`);
    if (hair.ratio < 1.5) failures.push(`at the effects_off rung the hair card's highlight runs ${hair.along} px along x and ${hair.across} px along y, under 1.5 times longer one way than the other: no anisotropic highlight`);
    const changed = cardDifference(hairOff!, hairOn!);
    if (changed < 0.01) failures.push(`the hair card at the effects_off rung differs from the card at the full rung by ${(changed * 100).toFixed(3)}% of its light: the fiber lobe still draws it`);
    none(failures, 'subsurface to wrap and hair to the anisotropic highlight');
  }, TIMEOUT);

  it(`${AC[3]} drawn for 4 frames at the effects_off rung, the face's fallback to wrap and the card's to the anisotropic highlight are each reported once, naming its item`, () => {
    requireMetal();
    none(reported(dir()), 'the fallbacks reported');
  }, TIMEOUT);

  it(`${AC[3]} the planted report of each fallback on every frame fails, naming both items`, () => {
    requireMetal();
    failsNaming(reported(dir(), 'fallback_reported_every_frame'), ['face', 'card'], 'fallback_reported_every_frame');
  }, TIMEOUT);
});
