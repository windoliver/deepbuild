import { describe, expect, it } from 'vitest';
import {
  FLICKS, STILL, TIMEOUT, camera, checkOf, errors, framesOf, evaluatedHash, frameFlicks, none, particlesCall, passed, reading,
  requireGpu, runGpu, show, useBins, useDir, writeJson,
  type JsonObject, type Particle, type V3,
} from '../449/helpers.ts';
import { pathProgram, putPrograms, sceneDoc, valueAt, view3d, type Program, type Quadratic } from '../265/helpers.ts';

const CRITERION = '#451.6846b36f';
const FRAME_RATE = 60;
const STEP_RATE = 15;
const BUCKETS_A_STEP = FRAME_RATE / STEP_RATE;
const SPAN_FRAMES = 240;
const WALK_X: Quadratic = { a: 0, b: 1 / 16, c: 0 };
const WALK_Z: Quadratic = { a: -1, b: 0, c: 1 / 1024 };
const WALKER_Y = 0.5;
const SOUGHT = [20, 45, 75, 100, 119, 130, 150, 170, 190, 210, 225, 239];
const PLACE_TOLERANCE_M = 1e-9;

const bins = useBins(['deep-gpu']);
const dir = useDir();

function drawnWalkerAtBucket(j: number): V3 {
  const k = Math.floor(j / BUCKETS_A_STEP);
  const alpha = (j % BUCKETS_A_STEP) / BUCKETS_A_STEP;
  const before = valueAt(WALK_X, Math.max(0, k - 1));
  return [before + alpha * (valueAt(WALK_X, k) - before), WALKER_Y, valueAt(WALK_Z, k)];
}

function dustEmitter(anchor: string): JsonObject {
  return {
    kind: 'particles@1', at: { pos: [0, 0, 0] },
    params: {
      count: 96, life: [2, 2], space: 'world', emit: { anchor, rate: 45 }, motion: STILL,
      draw: 'puff', size: 5, opacity: 1, color: [{ at: 0, role: 'spark-a' }, { at: 1, role: 'spark-b' }],
    },
  };
}

const walkerSphere = (): JsonObject => ({ kind: 'mark.sphere@1', params: { size: [0.25, 0.25, 0.25], paint: { fill: { role: 'lamp' } } }, at: { pos: [0, WALKER_Y, 0] } });

function walkerMovedByLogic(): { doc: JsonObject; program: Program } {
  const program = pathProgram('walk', [WALK_X, WALK_Z]);
  const walk: JsonObject = {
    kind: 'logic@1',
    params: { program: program.sha, step_rate: STEP_RATE, reads: [], writes: { x: { type: 'f64', count: 1, interpolate: 'linear' }, z: { type: 'f64', count: 1, interpolate: 'hold' } } },
  };
  const drivers = {
    'walker-x': { target: 'items/walker/at/pos/0', expr: 'v', vars: { v: 'walk.x' } },
    'walker-z': { target: 'items/walker/at/pos/2', expr: 'v', vars: { v: 'walk.z' } },
  };
  const doc = sceneDoc('Walker on a logic array', { cam: camera([1.5, 4, 8], [1.5, 0.5, 0], 50), walk, walker: walkerSphere(), dust: dustEmitter('walker') }, { transport: { span: '4s', frame_rate: [FRAME_RATE, 1] }, drivers });
  return { doc, program };
}

function walkerKeyedAtEachBucket(): JsonObject {
  const keys = (axis: 0 | 2): JsonObject => Object.fromEntries(Array.from({ length: SPAN_FRAMES + 1 }, (_, j) => [`b${j}`, { t: `${j}f`, value: drawnWalkerAtBucket(j)[axis], interp: 'hold' }]));
  const channels = {
    'walker-x': { target: 'items/walker/at/pos/0', type: 'f32', keys: keys(0) },
    'walker-z': { target: 'items/walker/at/pos/2', type: 'f32', keys: keys(2) },
  };
  return sceneDoc('Walker on a logic array', { cam: camera([1.5, 4, 8], [1.5, 0.5, 0], 50), walker: walkerSphere(), dust: dustEmitter('walker') }, { transport: { span: '4s', frame_rate: [FRAME_RATE, 1] }, channels });
}

function knobDoc(dragged: boolean): JsonObject {
  const controls = { slide: { kind: 'drag_along', class: 'document', label: 'Slide the knob', role: 'slider', range: [0, 1], default: 0, handle: { item: 'knob', along: { polyline: [[-2, 0.5], [2, 0.5]] }, drag: 'along' } } };
  return sceneDoc('Knob', {
    cam: camera([0, 2, 6], [0, 0.5, 0], 50),
    knob: { kind: 'mark.sphere@1', params: { size: [0.2, 0.2, 0.2], paint: { fill: { role: 'lamp' } } }, at: { pos: [0, 0.5, 0] } },
    glow: dustEmitter('knob'),
  }, { transport: { span: '2s', frame_rate: [FRAME_RATE, 1] }, ...(dragged ? { controls } : {}) });
}

const holderAt = (particles: Particle[], row: number, t: number): Particle | undefined => particles.find((p) => p.row === row && p.born <= t && t < p.ends);
const bucketsNear = (born: number): number[] => [-1, 0, 1].map((d) => Math.floor(born * FRAME_RATE) + d).filter((j) => j >= 0 && Math.abs(j / FRAME_RATE - born) < 1 / FRAME_RATE);
const within = (a: V3, b: V3): boolean => a.every((x, i) => Math.abs(x - b[i]!) <= PLACE_TOLERANCE_M);

describe(`${CRITERION} a world-space emitter's anchor moved by a logic array is read from the bake, and one a live drag moves is refused`, () => {
  it(`${CRITERION} a world-space emitter whose anchor a logic array moves is checked, and at every sought frame its particles sit where the logic bake had the anchor at each one's birth bucket, as drawing reads the array then`, () => {
    requireGpu();
    const bin = bins.bin('deep-gpu');
    const times = SOUGHT.map((n) => frameFlicks(n, FRAME_RATE));
    const keyedCall = particlesCall({ doc: writeJson(dir(), 'walker-keyed.json', walkerKeyedAtEachBucket()), t: times, items: ['dust'] });
    const [keyedReply] = runGpu(bin, dir(), [keyedCall], { backend: 'noop' });
    const keyed = reading(passed(keyedReply!, keyedCall, 'the walker keyed at each bucket'), 'dust', 'the walker keyed at each bucket');
    const fails: string[] = [];
    keyed.at.forEach((sample, k) => {
      const t = sample.t / FLICKS;
      const live = sample.cpu.flatMap((at, row) => (at === null ? [] : [{ row, at }]));
      if (live.length < (t >= 2 ? 85 : 1)) fails.push(`the reference dust at ${t.toFixed(4)} s has ${live.length} live particles`);
      for (const { row, at } of live) {
        const p = holderAt(keyed.particles, row, t);
        const fits = p !== undefined && bucketsNear(p.born).some((j) => within(at, drawnWalkerAtBucket(j)));
        if (!fits) fails.push(`the reference dust row ${row} at ${t.toFixed(4)} s sits at ${show(at)}, not where the walker was drawn at a bucket within one frame of its birth ${p ? p.born.toFixed(6) : 'none'} s (sample ${k})`);
      }
    });
    none(fails, 'the reference: the walker keyed at each bucket with the logic bake\'s values as drawing reads them');
    const moved = walkerMovedByLogic();
    const assets = putPrograms(dir(), [moved.program]);
    const docPath = writeJson(dir(), 'walker-logic.json', moved.doc);
    const replies = runGpu(bin, dir(), SOUGHT.map((n) => view3d({ doc: docPath, assets, size: [160, 120], fps: FRAME_RATE, from: n, frames: 1, particles: ['dust'], particle_cull: 'none' })));
    replies.forEach((reply, i) => {
      const n = SOUGHT[i]!;
      const frame = framesOf(reply, `the world-space emitter dust on the anchor walker that the logic array walk moves, sought to frame ${n},`, ['dust']).find((f) => f.frame === n);
      const got = frame?.particles.get('dust');
      const want = evaluatedHash(keyed.at[i]!.cpu);
      if (got?.hash !== want) fails.push(`dust at frame ${n} (${(n / FRAME_RATE).toFixed(4)} s): its particles on the logic-moved anchor walker draw evaluated data ${got?.hash.slice(0, 12) ?? 'none'} (${got?.live ?? 0} live), not where the logic bake had walker at each birth bucket, ${want.slice(0, 12)}`);
    });
    none(fails, 'the emitter on the logic-moved anchor at the sought frames');
  }, TIMEOUT);

  it(`${CRITERION} a world-space emitter whose anchor a live drag moves is refused at check, naming the anchor, while the same emitter on the undragged anchor is checked`, () => {
    const bin = bins.bin('deep-gpu');
    const draggedCall = particlesCall({ doc: writeJson(dir(), 'knob-dragged.json', knobDoc(true)) });
    const stillCall = particlesCall({ doc: writeJson(dir(), 'knob-still.json', knobDoc(false)) });
    const [draggedReply, stillReply] = runGpu(bin, dir(), [draggedCall, stillCall], { backend: 'noop' });
    passed(stillReply!, stillCall, 'glow on the knob no control drags');
    const dragged = checkOf(draggedReply!, draggedCall, 'glow on the knob the control slide drags');
    const naming = errors(dragged).filter((i) => i.ids.includes('knob'));
    expect(dragged.outcome === 'refused' && naming.length > 0, `the world-space emitter glow, whose anchor knob the control slide drags live, is refused at check with an error naming knob; got ${dragged.outcome} with ${show(errors(dragged).map((i) => i.raw))}`).toBe(true);
  }, TIMEOUT);
});
