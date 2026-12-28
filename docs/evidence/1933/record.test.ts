import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { TIMEOUT, putEvidence, run as runShow, useBuild, type JsonObject } from '../../../tests/acceptance/1938/helpers.ts';
import {
  AHEAD_M, CHARACTER, CONSTRAINTS, FIGURE, HEAD_AT, RATE, REACH_FROM_M, REACH_TO_M, SPAN_S, TWIST_DEG, TWIST_TIMES, exportCall, exportDoc,
  exportedBytes, jointsClip, marker, place, sceneDoc, slide, subjectX,
} from '../../../tests/acceptance/1933/helpers.ts';
import { boxVerts, buildGlb, merge, quat, type V3 } from '../../../tests/acceptance/526/evaluation/rig.ts';

const WORK = join(tmpdir(), 'deep-1933-evidence');
const BASE_SHOW = process.env['DEEP_1933_BASE_SHOW'] ?? '';
const SIZE: [number, number] = [540, 720];
const FPS = 30;
const CAMERA = { projection: 'perspective', position: [1.4, 1.9, 2.6], target: [0.25, 0.8, 0], fov: 44, near: 0.1, far: 100 };
const DOC = '01JB1933C00000000000000001';
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
const LIT: Record<string, JsonObject> = {
  sky: { kind: 'sky@1', params: { top: [0.55, 0.62, 0.72, 1], low: [0.82, 0.82, 0.8, 1], ambient_top: [0.22, 0.22, 0.25], ambient_low: [0.1, 0.1, 0.1] } },
  sun: { kind: 'light.sun@1', params: { illuminance: 1.6, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } },
};
const X: V3 = [1, 0, 0];
const show = useBuild();

const bone = (lo: V3, hi: V3, name: string) => boxVerts(lo, hi, () => [[name, 1]]);
const limbedFigure = (): Buffer => buildGlb({
  nodes: CHARACTER, joints: CHARACTER.map((n) => n.name),
  ...merge(
    bone([0, -0.03, -0.03], [0.3, 0.03, 0.03], 'shoulder'),
    bone([0.3, -0.025, -0.025], [0.55, 0.025, 0.025], 'elbow'),
    bone([0.55, -0.04, -0.012], [0.63, 0.04, 0.012], 'wrist'),
    bone([-0.035, 1.45, -0.035], [0.035, 1.58, 0.035], 'neck'),
    bone([-0.09, 1.58, -0.09], [0.09, 1.78, 0.09], 'head'),
    bone([-0.025, 1.64, 0.09], [0.025, 1.69, 0.16], 'head'),
  ),
  animations: {
    hold: [
      { node: 'shoulder', path: 'rotation', times: [0, SPAN_S], values: [quat(X, 0), quat(X, 0)] },
      { node: 'wrist', path: 'rotation', times: TWIST_TIMES, values: TWIST_DEG.map((d) => quat(X, d)) },
    ],
  },
});

function figureDoc(rig: string, constrained: boolean, lit = false): JsonObject {
  const big = (m: JsonObject, paint: string): JsonObject => ({ ...m, params: { size: [0.06, 0.06, 0.06] }, material: paint });
  const doc = sceneDoc({
    name: constrained ? 'reaching-figure' : 'unconstrained-figure', rig: { sha: rig }, item: FIGURE, clips: { hold: 'hold' }, placements: { hold: place('hold', FIGURE) },
    items: {
      red: { kind: 'material@1', params: { base_color: [0.85, 0.15, 0.1, 1], roughness: 0.6 } },
      blue: { kind: 'material@1', params: { base_color: [0.15, 0.35, 0.85, 1], roughness: 0.6 } },
      grey: { kind: 'material@1', params: { base_color: [0.55, 0.55, 0.53, 1], roughness: 0.9 } },
      floor: { kind: 'mark.box@1', params: { size: [3, 0.04, 3] }, at: { pos: [0.3, -0.35, 0] }, material: 'grey' },
      ...(lit ? LIT : {}),
      cup: big(marker([REACH_FROM_M, 0, 0]), 'red'), hint: marker([0, 1, 0]),
      subject: big(marker([subjectX(0), HEAD_AT[1], HEAD_AT[2] + AHEAD_M]), 'blue'),
    },
    channels: { carry: slide('cup', 0, REACH_FROM_M, REACH_TO_M), pass: slide('subject', 0, subjectX(0), subjectX(SPAN_S)) },
    ...(constrained ? { constraints: CONSTRAINTS } : {}),
  });
  const items = doc['items'] as Record<string, JsonObject>;
  return { ...doc, size: SIZE, transport: { span: `${SPAN_S}s`, frame_rate: [FPS, 1] }, items: { ...items, cam: { ...items['cam'], params: CAMERA }, [FIGURE]: { ...items[FIGURE], material: 'paint' } } };
}

const receiptOf = (reply: JsonObject): JsonObject => Object.fromEntries(Object.entries(reply).filter(([k]) => ['outcome', 'code', 'receipt', 'baked', 'issues'].includes(k)));

it('exports the reaching figure baked and passed through, draws it through deep-show at every frame, and asks the base the same export', () => {
  rmSync(WORK, { recursive: true, force: true });
  const store = join(WORK, 'store');
  mkdirSync(join(WORK, 'ours'), { recursive: true });
  const rig = putEvidence(store, limbedFigure());
  const reaching = figureDoc(rig, true);
  const plain = figureDoc(rig, false);
  const clips = { clips: { act: jointsClip('hold', false), carry: { span: [0, SPAN_S], sample: RATE } } };
  const baked = exportDoc(show(), store, reaching, clips);
  copyFileSync(baked.out, join(WORK, 'baked.glb'));
  const passed = exportDoc(show(), store, plain, clips);
  copyFileSync(passed.out, join(WORK, 'passed.glb'));
  writeFileSync(join(WORK, 'reaching.json'), `${JSON.stringify(reaching, null, 1)}\n`);
  const scenario = (document: JsonObject, calls: JsonObject[]): JsonObject => ({
    evidence: store, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } },
    calls: [{ call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: DOC, document, include: ['issues'] }, ...calls],
  });
  const frames = runShow(show(), scenario(figureDoc(rig, true, true), [
    { call: 'export', doc: DOC, out: join(WORK, 'ours'), video: { codec: 'png_seq' }, size: SIZE, frame_rate: [FPS, 1], track: [], range: ['0f', `${SPAN_S * FPS}f`] },
  ]))[1]!;
  let base: JsonObject = { said: 'no base deep-show given' };
  if (existsSync(BASE_SHOW)) {
    const ownSample = { clips: { act: { ...jointsClip('hold', false), sample: [RATE, 1] }, carry: { span: [0, SPAN_S], sample: [RATE, 1] } } };
    const replies = runShow(BASE_SHOW, scenario(reaching, [exportCall(join(WORK, 'base.glb'), clips), exportCall(join(WORK, 'base-own.glb'), ownSample), exportCall(join(WORK, 'base-plain.glb'), {})]));
    base = { bin: BASE_SHOW, asked: receiptOf(replies[1]!), askedOwnSample: receiptOf(replies[2]!), plain: receiptOf(replies[3]!), wrote: ['base', 'base-own', 'base-plain'].filter((n) => existsSync(join(WORK, `${n}.glb`))) };
  }
  const drawn = readdirSync(join(WORK, 'ours')).filter((f) => f.endsWith('.png')).sort();
  writeFileSync(join(WORK, 'record.json'), `${JSON.stringify({
    rig, size: SIZE, fps: FPS, camera: CAMERA, baked: receiptOf(baked.reply), passed: receiptOf(passed.reply), frames: receiptOf(frames), drawn, base,
    bytes: { baked: exportedBytes(baked, 'baked').length, passed: exportedBytes(passed, 'passed').length },
  }, null, 1)}\n`);
  expect(drawn.length, `deep-show drew ${SPAN_S * FPS} or more frames: ${JSON.stringify(receiptOf(frames)).slice(0, 600)}`).toBeGreaterThanOrEqual(SPAN_S * FPS);
}, TIMEOUT);
