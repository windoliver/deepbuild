import { describe, expect, it } from 'vitest';
import { readGlb, skinOf } from '../../526/evaluation/rig.ts';
import { walker } from '../../526/gpu/walker.ts';
import {
  AC, BIND_NORMAL, BIND_POSITION, ITEM, TIMEOUT, bindOperator, characterCall, evaluatedOf, failsNaming, fmt, framesOf, isNotice, largestGap, materialWith, none,
  placementOf, preskinOf, requireMetal, runGpu, shown, step, useBin, useDir, valueOf, vec3, walkDoc, withOperators, type JsonObject, type Planted,
} from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const FPS = 4;
const TIMES = 4;
const SECOND = 'walker_nan';
const ZERO_AT = 101;
const NAN_AT = 257;
const character = walker({ vertices: 400 });
const bind = skinOf(readGlb(character.glb)).positions;
const NAN_BITS = 0x7fc00000;

function turnsAllBut(at: number, invalid: 'zero' | 'nan'): JsonObject {
  const bad: JsonObject = invalid === 'zero'
    ? { bad: vec3([0, 0, 0]) }
    : { bits: step('const@1', { value: NAN_BITS, type: 'u32' }), nan: step('bitcast@1', { x: 'bits', to: 'f32' }), bad: step('compose@1', { x: 'nan', y: 'nan', z: 'nan' }) };
  return bindOperator(
    `Turns every vertex's normal around, but writes a ${invalid === 'zero' ? 'zero' : 'NaN'} normal for vertex ${at}.`,
    { bp: BIND_POSITION, bn: BIND_NORMAL },
    {
      at: vec3(bind[at]!), d: step('distance@1', { a: 'bp', b: 'at' }), here: step('lt@1', { a: 'd', b: 1e-4 }),
      flip: step('neg@1', { x: 'bn' }), ...bad, turned: step('select@1', { f: 'flip', t: 'bad', cond: 'here' }),
    },
    { vertex_normal: 'turned' },
  );
}

const CASES = [{ item: ITEM, op: 'zero_normal', at: ZERO_AT }, { item: SECOND, op: 'nan_normal', at: NAN_AT }] as const;
const EVALUATE = CASES.flatMap(({ item }) => [`items/${item}/skinned`, `items/${item}/bounds`]);

function twoWalkers(sha: string, operators: boolean): JsonObject {
  const doc = walkDoc({ sha, size: [480, 360], animation: 'walk' });
  const placements = { ...(doc['placements'] as JsonObject), walking_nan: placementOf(SECOND) };
  const second: JsonObject = { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [1.2, 0, 0] } };
  return withOperators(
    { ...doc, placements },
    operators
      ? { [SECOND]: second, zero_normal: turnsAllBut(ZERO_AT, 'zero'), zero_mat: materialWith('zero_normal'), nan_normal: turnsAllBut(NAN_AT, 'nan'), nan_mat: materialWith('nan_normal') }
      : { [SECOND]: second },
    operators ? { [ITEM]: 'zero_mat', [SECOND]: 'nan_mat' } : {},
  );
}

function drawn(planted?: Planted): { normals: string[]; notices: string[]; unmoved: string[] } {
  const out = dir();
  const extra = { fps: FPS, from: 0, frames: TIMES, capture: [], preskin: CASES.map((c) => c.item), evaluate: EVALUATE };
  const [turned, plain] = runGpu(gpu(), out, [
    characterCall(out, character.glb, 'turned', (sha) => twoWalkers(sha, true), extra),
    characterCall(out, character.glb, 'plain', (sha) => twoWalkers(sha, false), { ...extra, preskin: [] }),
  ], planted);
  const what = `the two walkers${planted ? ` under ${planted}` : ''}`;
  const frames = framesOf(turned!, what);
  const plainFrames = framesOf(plain!, 'the two walkers without operators');
  expect(frames.map((f) => f['frame']), `${what}: one frame for each sampled time`).toEqual(Array.from({ length: TIMES }, (_, n) => n));
  const normals: string[] = []; const notices: string[] = []; const unmoved: string[] = [];
  frames.forEach((frame, n) => {
    for (const { item, op, at } of CASES) {
      const own = evaluatedOf(frame, item, what).normals;
      const got = preskinOf(frame, item, what).normals;
      const off = got.map((g, v) => ({ v, g, want: v === at ? own[v]! : own[v]!.map((x) => -x) })).filter((o) => !(largestGap(o.g, o.want) <= 1e-4));
      off.slice(0, 4).forEach((o) => normals.push(`frame ${n}: ${item} normals: vertex ${o.v} is ${fmt(o.g)}, ${fmt(o.want)} wanted (${o.v === at ? 'its own normal, kept' : 'its own normal turned around'})`));
      const raised = (Array.isArray(frame['notices']) ? frame['notices'] : []).filter((x): x is JsonObject => isNotice(x, 'operator.normal_invalid') && x['op'] === op);
      const named = raised.length === 1 && raised[0]!['item'] === item && String(raised[0]!['vertex']) === String(at);
      if (!named) notices.push(`frame ${n}: ${op} raises ${raised.length} operator.normal_invalid notices, one naming ${item} and vertex ${at} wanted: ${shown(raised)}`);
      for (const path of [`items/${item}/skinned`, `items/${item}/bounds`]) {
        const plainValue = JSON.stringify(valueOf(plainFrames[n]!, path, 'the two walkers without operators'));
        if (JSON.stringify(valueOf(frame, path, what)) !== plainValue) unmoved.push(`frame ${n}: ${path} reads ${JSON.stringify(valueOf(frame, path, what)).slice(0, 300)} with ${op}, ${plainValue.slice(0, 300)} without it`);
      }
    }
  });
  return { normals, notices, unmoved };
}

describe(`${AC[6]} a zero or NaN vertex_normal keeps the vertex's own normal`, () => {
  it(`${AC[6]} on two walking characters whose operators turn every normal around but write a zero normal for one vertex and a NaN normal for another, those two vertices draw their own normals, each operator raises operator.normal_invalid once per time naming its vertex, and the CPU evaluation checks read is the unmoved shape`, () => {
    expect(CASES.map(({ at }) => bind.filter((p) => Math.hypot(p[0]! - bind[at]![0]!, p[1]! - bind[at]![1]!, p[2]! - bind[at]![2]!) < 1e-4).length), 'the fixture: each picked bind position is one vertex\'s alone').toEqual([1, 1]);
    requireMetal();
    const { normals, notices, unmoved } = drawn();
    none([...normals, ...notices, ...unmoved], 'the turned normals, their notices and the unmoved shape');
  }, TIMEOUT);

  it(`${AC[6]} the planted program that writes the zero normal, normal_invalid_written, fails, naming the vertex`, () => {
    requireMetal();
    failsNaming(drawn('normal_invalid_written').normals, [`${ITEM} normals: vertex ${ZERO_AT} is`], 'normal_invalid_written');
  }, TIMEOUT);
});
