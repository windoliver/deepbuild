import { describe, expect, it } from 'vitest';
import {
  AC, CAPSULE, FLOOR, G, HERO, LOGIC, REMAP, STANDING, STEP, TIMEOUT, camera, docId, dynamicBody, evalCall, failsFirstNaming, heroBody, logicItem,
  logicRemap, markBox, none, poseOut, presentedFailures, putEvidence, rulesProgram, runShow, scenario, sceneDoc, showCall, staticBox, useBin,
  useFolders, v3Of, valuesOf, world, type JsonObject, type Planted, type Program, type V3,
} from './helpers.ts';

const YARD = 'yard';
const CRATE = 'crate';
const WALK = 4;
const JUMP_AT = 90;
const AIRBORNE = 110;
const FROM = 12;
const TO = 132;
const JUMP_FROM = 170;
const JUMP_TO = 300;
const PER_STEP = WALK / 120;
const HERO_POS = `items/${HERO}/at/pos`;
const CRATE_POS = `items/${CRATE}/at/pos`;

const show = useBin('deep-show');
const folders = useFolders();

function yardDoc(p: Program): JsonObject {
  return sceneDoc({
    title: 'A hero at document time beside a sliding crate in a world at 1/4', span: 4, fps: 120, programs: [p],
    items: {
      cam: camera([6, 3, 14], [6, 1, 1]),
      [HERO]: markBox([0.6, 1.8, 0.6], [0, STANDING, 0]),
      [CRATE]: markBox([0.5, 0.5, 0.5], [0, 0.25, 3]),
      [LOGIC]: logicItem(p, { [YARD]: ['walk', 'hop'] }),
    },
    worlds: {
      [YARD]: world({
        shapes: { ground: { kind: 'box', half: [30, 0.5, 6] }, capsule: CAPSULE, cube: { kind: 'box', half: [0.25, 0.25, 0.25] } },
        bodies: {
          [FLOOR]: staticBox('ground', 'slick', [25, -0.5, 0]),
          [HERO]: heroBody([0, STANDING, 0], { rate: 'document' }),
          [CRATE]: dynamicBody('cube', 'slick', [0, 0.25, 3], { mass: 1, sleep: false, velocity: { linear: [WALK, 0, 0] } }),
        },
        inputs: {
          walk: { kind: 'move', targets: [HERO], on: { logic: LOGIC }, velocity: [WALK, 0, 0] },
          hop: { kind: 'jump', targets: [HERO], on: { logic: LOGIC } },
        },
        outputs: { [HERO]: poseOut(HERO, HERO, { interpolate: 'hold' }), [CRATE]: poseOut(CRATE) },
      }),
    },
    remaps: { [REMAP]: logicRemap(YARD) },
  });
}

interface Yard { hero: Map<number, V3>; crate: Map<number, V3> }
function yardRun(planted?: Planted): Yard {
  const p = rulesProgram({ name: 'pilot', rates: [[0, 0.25]], fires: [{ slot: 0, steps: [0] }, { slot: 4, steps: [JUMP_AT], numbers: [1] }] });
  const ev = folders();
  putEvidence(ev, [p]);
  const doc = docId(41);
  const steps = [...Array.from({ length: TO - FROM + 1 }, (_, i) => FROM + i), ...Array.from({ length: JUMP_TO - JUMP_FROM + 1 }, (_, i) => JUMP_FROM + i)];
  const r = runShow(show(), scenario(ev, [doc], [showCall(doc, yardDoc(p)), ...steps.map((k) => evalCall(doc, k * STEP, [HERO_POS, CRATE_POS]))], planted), 'the yard');
  none(presentedFailures(r[0]!, 'the yard'), 'the yard is presented');
  const hero = new Map<number, V3>();
  const crate = new Map<number, V3>();
  steps.forEach((k, i) => {
    const v = valuesOf(r[1 + i]!, `document step ${k}`);
    hero.set(k, v3Of(v, HERO_POS, `document step ${k}`));
    crate.set(k, v3Of(v, CRATE_POS, `document step ${k}`));
  });
  return { hero, crate };
}

function walkFailures(y: Yard): string[] {
  const out: string[] = [];
  for (let k = FROM + 1; k <= TO; k++) {
    const dx = y.hero.get(k)![0] - y.hero.get(k - 1)![0];
    if (!(Math.abs(dx - PER_STEP) <= 1e-3)) out.push(`document step ${k}: the hero moves ${dx.toFixed(5)} m, not ${PER_STEP.toFixed(5)} m`);
  }
  const walked = y.hero.get(TO)![0] - y.hero.get(FROM)![0];
  if (!(Math.abs(walked - 4) <= 0.01)) out.push(`document steps ${FROM} to ${TO}: the hero covers ${walked.toFixed(4)} m in 1.0 s of document time, not 4.00 m within 1 cm`);
  const slid = y.crate.get(TO)![0] - y.crate.get(FROM)![0];
  if (!(Math.abs(slid - 1) <= 0.01)) out.push(`document steps ${FROM} to ${TO}: the crate covers ${slid.toFixed(4)} m, not 1.00 m within 1 cm`);
  return out;
}

function jumpFailures(y: Yard): string[] {
  const rest = y.hero.get(JUMP_FROM)![1];
  const up = (k: number): number => y.hero.get(k)![1] - rest;
  const first = Array.from({ length: JUMP_TO - JUMP_FROM }, (_, i) => JUMP_FROM + 1 + i).find((k) => up(k) > 1e-3);
  if (first === undefined) return [`document steps ${JUMP_FROM} to ${JUMP_TO}: the hero never leaves the ground`];
  const takeoff = first - 1;
  const out: string[] = [];
  if (Math.abs(takeoff - 2 * JUMP_AT) > 2) out.push(`document step ${takeoff}: the jump fired at logic step ${JUMP_AT} leaves the ground here, not at document step ${2 * JUMP_AT}`);
  for (let n = 1; n < AIRBORNE; n++) if (!(up(takeoff + n) > 1e-3)) { out.push(`document step ${takeoff + n}: the hero is down ${n} steps into its jump, not airborne for ${AIRBORNE}`); break; }
  if (!(Math.abs(up(takeoff + AIRBORNE)) <= 1e-3)) out.push(`document step ${takeoff + AIRBORNE}: ${AIRBORNE} steps into its jump the hero is ${up(takeoff + AIRBORNE).toFixed(4)} m up, not landed`);
  return out;
}

const landsAfter = (): number => {
  const v0 = Math.sqrt(2 * G * 1);
  const dt = 1 / 120;
  let y = 0;
  let v = v0;
  for (let n = 1; ; n++) {
    if (n > 1) v -= G * dt;
    y += v * dt;
    if (y <= 0) return n;
  }
};

describe(`${AC[4]} in a world at 1/4 a character with rate: document walks and jumps on document time beside a crate that slides at the world's`, () => {
  it(`${AC[4]} walking at 4 m/s it covers 4.00 m in 1.0 s of document time and moves at every document step, its 1 m jump stays airborne for 110 steps at 120 Hz, and the crate sliding at 4 m/s covers 1.00 m`, () => {
    expect(landsAfter(), "#182's discrete 1 m jump at 120 Hz lands on its 110th step").toBe(AIRBORNE);
    const y = yardRun();
    none([...walkFailures(y), ...jumpFailures(y)], 'the hero and the crate');
  }, TIMEOUT);

  it(`${AC[4]} a planted body moved only at its world's steps (character_steps_with_world) fails at the first document step it doesn't move, naming the step`, () => {
    failsFirstNaming(walkFailures(yardRun('character_steps_with_world')), /^document step (13|14|15|16): the hero moves/, 'the body moved only at its world\'s steps');
  }, TIMEOUT);
});
