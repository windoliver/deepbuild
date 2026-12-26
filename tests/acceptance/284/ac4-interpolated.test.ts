import { describe, expect, it } from 'vitest';
import { contactIssues, contactsRows, putEvidence } from '../527/placements/helpers.ts';
import {
  AC, FLICKS, ITEM, TIMEOUT, asFile, firstFailureNames, frameOf, isObject, logicItem, none, poseWrite, posed, readAll, refusal, requireMetal, sceneDoc, shown,
  storedAt, tableProgram, tilde, useBin, useDir, view3d, worldOf, worldPaths, writeDoc, type JsonObject, type Planted, type Program, type Reading, type Table,
} from './helpers.ts';
import { AT_REST, AXIS, BONES, characterGlb, fk, localOf, nlerp, parentOf, poseQuat, quat, rotationGap, rotationOf, type Q, type V3 } from './rig.ts';

const STEP_HZ = 20;
const FPS = 60;
const STEPS = 60;
const THIRDS = Array.from({ length: 12 }, (_, i) => i + 1);
const frameAThirdInto = (k: number): number => 3 * k + 1;
const FEET = ['foot_l', 'foot_r'];
const YAW_DEG = 1.2;

const creepPose = (k: number): Q[] => BONES.map((b, i) => (b === 'hips' ? quat(AXIS.Y, YAW_DEG * k) : /^(upper|lower)_leg/.test(b) ? AT_REST : poseQuat(b, i, (2 * Math.PI * k) / 12)));
const creepTable = (): Table => ({ name: 'creep', slices: 1, rows: Array.from({ length: STEPS + 1 }, (_, k) => creepPose(k)), schedule: Array.from({ length: STEPS + 1 }, (_, k) => [k]) });

function blendFailures(r: Reading, t: Table, what: string): string[] {
  const out = refusal(r, what);
  for (const k of THIRDS) {
    const n = frameAThirdInto(k);
    const f = frameOf(r, n, what);
    if (typeof f === 'string') { out.push(f); continue; }
    const [from, to] = [storedAt(t, k - 1), storedAt(t, k)];
    BONES.forEach((b, i) => {
      const world = worldOf(f, ITEM, b);
      const p = parentOf(b);
      const parent = p ? worldOf(f, ITEM, p) : null;
      if (!world || (p && !parent)) { out.push(`${what}: frame ${n}: ${ITEM}#${b} or its parent is not 16 numbers`); return; }
      const gap = rotationGap(localOf(parent, world), rotationOf(nlerp(from[i]!, to[i]!, 1 / 3)));
      if (!(gap <= 1e-6)) out.push(`${what}: frame ${n}, a third of the way from step ${k - 1} to step ${k}: ${ITEM}#${b} is drawn ${gap.toExponential(2)} off the nlerp of the two stored quats by 1/3`);
    });
  }
  return out;
}

interface Slide { bone: string; t: number; speed: number }
function slidesOf(rotationsAt: (n: number) => Q[]): Slide[] {
  const frames = Array.from({ length: STEPS * (FPS / STEP_HZ) }, (_, n) => n);
  const at = frames.map((n) => fk(rotationsAt(n)));
  const out: Slide[] = [];
  for (const bone of FEET) {
    const p = at.map((w): V3 => { const m = w.get(bone)!; return [m[12]!, m[13]!, m[14]!]; });
    const speed = p.map((_, n) => { const [a, b] = n === 0 ? [p[0]!, p[1]!] : [p[n - 1]!, p[n]!]; return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * FPS; });
    const on = (n: number): boolean => p[n]![1] < 0.03 && speed[n]! > 0.05;
    for (const n of frames) if (on(n) && (n === 0 || !on(n - 1))) out.push({ bone, t: n * (FLICKS / FPS), speed: speed[n]! });
  }
  return out.sort((a, b) => a.t - b.t || a.bone.localeCompare(b.bone));
}

const creepDoc = (rig: string, program: Program, session: boolean): JsonObject => {
  const doc = sceneDoc({
    id: 'creep-284', title: 'A character whose hips turn 1.2° a step at 20 Hz', fps: FPS, span: '3s', rig,
    items: { creep: logicItem(program, STEP_HZ, poseWrite(BONES.length, 'linear')), [ITEM]: posed(rig, 'creep.pose', 0) },
    clips: { sway: { from_asset: { asset: 'rig', animation: 'sway' } } },
    placements: { swaying: { clip: 'sway', slots: { item: ITEM }, start: '0s', repeat: { count: 2, mode: 'wrap' }, rate: 1, influence: 1, blend: 'replace' } },
    ...(session ? {} : { programs: [program] }),
  });
  if (session) return doc;
  const { id: _id, ...stored } = doc;
  return stored;
};

describe(`${AC[4]} a 20 Hz logic step drawn at 60 fps with interpolate: linear`, () => {
  const gpu = useBin('deep-gpu');
  const show = useBin('deep-show');
  const dir = useDir();

  const draw = (planted?: Planted): { reading: Reading; table: Table } => {
    const out = dir();
    const table = creepTable();
    const program = tableProgram(table);
    const rig = asFile(out, characterGlb());
    const prog = asFile(out, program.bytes);
    const doc = writeDoc(out, creepDoc(rig.sha, program, true));
    const [reading] = readAll(gpu(), out, [view3d({ doc, files: [rig, prog], fps: FPS, frames: frameAThirdInto(THIRDS.at(-1)!) + 1, evaluate: worldPaths([ITEM]) })], planted);
    return { reading: reading!, table };
  };

  it(`${AC[4]} a frame a third of the way from step k − 1 to step k draws each bone at the nlerp of the two stored quats by 1/3 within 1e-6`, () => {
    requireMetal();
    const { reading, table } = draw();
    none(blendFailures(reading, table, 'the linear pose'), 'each bone a third of the way between two stored steps');
  }, TIMEOUT);

  it(`${AC[4]} a planted blend toward step k + 1 fails, naming the frame`, () => {
    requireMetal();
    const { reading, table } = draw('blend_toward_next_step');
    firstFailureNames(blendFailures(reading, table, 'blend_toward_next_step'), `frame ${frameAThirdInto(THIRDS[0]!)},`, 'blend_toward_next_step');
  }, TIMEOUT);

  it(`${AC[4]} animation.contacts reads the stored values: the feet that the held steps jump 2 mm at each step slide in its issues, which the drawn blend would not`, () => {
    const table = creepTable();
    const stepOf = (n: number): number => Math.floor(n / (FPS / STEP_HZ));
    const stored = slidesOf((n) => storedAt(table, stepOf(n)));
    const blended = slidesOf((n) => {
      const k = stepOf(n);
      const a = (n % (FPS / STEP_HZ)) / (FPS / STEP_HZ);
      return k === 0 ? storedAt(table, 0) : storedAt(table, k - 1).map((q, i) => nlerp(q, storedAt(table, k)[i]!, a));
    });
    expect(blended, 'the fixture: the drawn blend never moves a foot faster than 5 cm/s').toEqual([]);
    expect(stored.length, 'the fixture: the stored steps jump each foot at every step from step 1').toBe(2 * (STEPS - 1));
    const evidence = dir();
    const program = tableProgram(table);
    const rig = putEvidence(evidence, characterGlb());
    putEvidence(evidence, program.bytes);
    const [row] = contactsRows(show(), evidence, [creepDoc(rig, program, false)]);
    const failures: string[] = [];
    if (row!.result !== 'FAIL') failures.push(`animation.contacts on the creep: ${row!.result}, not FAIL; blocked ${tilde(shown(row!.blocked)).slice(0, 600)}`);
    const got = contactIssues(row!).map((i) => (isObject(i['actual']) ? i['actual'] : {}));
    const named = (a: JsonObject): string => `${String(a['bone'])} at t ${String(a['t'])}`;
    const want = stored.map((s) => `${s.bone} at t ${s.t}`);
    const have = got.map(named);
    const missing = want.filter((w) => !have.includes(w));
    const extra = have.filter((h) => !want.includes(h));
    if (missing.length || extra.length) failures.push(`animation.contacts raises slides that differ from the stored steps': missing [${missing.slice(0, 8).join('; ')}], extra [${extra.slice(0, 8).join('; ')}]`);
    for (const s of stored) {
      const a = got.find((x) => x['bone'] === s.bone && Number(x['t']) === s.t);
      if (a && !(Math.abs(Number(a['speed']) - s.speed) <= 1e-3)) failures.push(`${s.bone} at t ${s.t}: speed ${String(a['speed'])} m/s, the stored steps give ${s.speed.toFixed(5)}`);
    }
    none(failures, 'animation.contacts against the stored steps');
  }, TIMEOUT);
});
