import { expect, it } from 'vitest';
import {
  AC, CAMERA, COAT, DIELECTRIC, DIFFUSE, LOOK, SHEEN, TIMEOUT, WHITE_FURNACE, WRITER, answered, asWritten, ball, count, failsSaying, none, obj, objs, runNoop, sceneDoc, slab, stack,
  useDir, useGpu, writeJson, type JsonObject, type Planted,
} from './helpers.ts';
import type { Size } from './reference.ts';

const bin = useGpu();
const dir = useDir();
const SIZE: Size = [64, 64];

function fiveSlabsAdmitted(planted?: Planted): string[] {
  const doc = asWritten(sceneDoc('five-slabs', SIZE, { cam: CAMERA, sky: WHITE_FURNACE, five_deep: stack([DIFFUSE, SHEEN, COAT, DIELECTRIC, DIELECTRIC]), ball: ball([0, 0, 0], 'five_deep') }));
  const session = { session: 'five', doc: writeJson(dir(), 'five', doc), size: SIZE, writer: WRITER };
  const [reply] = runNoop(bin(), dir(), [{ call: 'live', look: LOOK, fps: 30, frames: 1, sessions: [session], events: [] }], planted);
  const row = objs(answered(reply!, 'the live view')['sessions'], 'sessions')[0]!;
  const refusal = objs(row['issues'], 'issues').find((issue) => issue['code'] === 'material.slab_depth');
  const { fix: _fix, ...named } = refusal ?? {};
  return [
    ...(row['state'] === 'refused' ? [] : [`the check leaves the document of 5 slabs ${String(row['state'])}`]),
    ...(/\bfive_deep\b/.test(JSON.stringify(named)) ? [] : [`no material.slab_depth issue names five_deep: ${JSON.stringify(row['issues'])}`]),
  ];
}

const FIRST: Record<string, JsonObject> = { cam: CAMERA, sky: WHITE_FURNACE, first: stack([DIFFUSE, SHEEN, COAT, DIELECTRIC]), left: ball([-1, 0, 0], 'first') };
const SECOND: Record<string, JsonObject> = {
  second: stack([slab('conductor', { roughness: 0.3 }), slab('subsurface', { color: [0.8, 0.5, 0.4] }), slab('flake', { roughness: 0.2 }), slab('dielectric', { ior: 1.3, thickness: 0.002, absorption: [9, 5, 1], coverage: 0.5 })]),
  right: ball([1, 0, 0], 'second'),
};
function pipelinesMade(name: string, items: Record<string, JsonObject>, planted?: Planted): number {
  const doc = writeJson(dir(), name, asWritten(sceneDoc(name, SIZE, items)));
  const [reply] = runNoop(bin(), dir(), [{ call: 'envelope_counts', look: LOOK, writer: WRITER, doc, render: { seconds: 1 / 60, pixels: SIZE } }], planted);
  const counts = answered(reply!, name);
  const atCheck = count(obj(counts['warmup'], `${name}: warmup`)['pipelines'], `${name}: pipelines made at check`);
  return objs(counts['frames'], `${name}: frames`).reduce((sum, frame) => sum + count(frame['pipelines'], `${name}: pipelines made in a frame`), atCheck);
}
function pipelinesOfTheSecondStack(planted?: Planted): string[] {
  const one = pipelinesMade('one-stack', FIRST, planted); const two = pipelinesMade('two-stacks', { ...FIRST, ...SECOND }, planted);
  expect(one, 'a drawn stack needs a pipeline').toBeGreaterThan(0);
  return two === one ? [] : [`the second stack compiles ${two - one} new pipelines: ${two} with it, ${one} without`];
}

it(`${AC[3]} a material of 5 slabs is refused at check with material.slab_depth naming the material`, () => {
  none(fiveSlabsAdmitted(), 'the check of a stack of 5');
}, TIMEOUT);

it(`${AC[3]} planted slab_depth_unchecked admits a material of 5 slabs and fails`, () => {
  failsSaying(fiveSlabsAdmitted('slab_depth_unchecked'), ['leaves the document of 5 slabs live'], 'a check that counts no slabs');
}, TIMEOUT);

it(`${AC[3]} a second material of 4 slabs, of other kinds and numbers, compiles 0 new GPU pipelines`, () => {
  none(pipelinesOfTheSecondStack(), 'the pipelines of a second stack');
}, TIMEOUT);

it(`${AC[3]} planted warms_per_item compiles a pipeline for the part that wears the second material and fails`, () => {
  failsSaying(pipelinesOfTheSecondStack('warms_per_item'), ['the second stack compiles'], 'a warm-up that compiles for each item');
}, TIMEOUT);
