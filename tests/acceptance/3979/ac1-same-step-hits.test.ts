import { describe, expect, it } from 'vitest';
import { DOC, TIMEOUT, binOf, none, physics, prebuildPhysics, statesOf, useBuilds, useTemp } from '../213/helpers.ts';
import { withoutLogic } from '../213/fixtures.ts';
import { CONTAINER_TIMEOUT, onLane, onWasm32, referenceMac } from '../2012/helpers.ts';
import {
  BALL_RADIUS, BOX_OVERLAP, BOX_SWEEP, CAPSULE_SWEEP, CRITERIA, DOWN_FROM_Y, GALLERY, RAY_ALONG_X, RAY_DOWN_ONTO_BALL, REQUEST_NAMES, SPHERE_SWEEP,
  bytesOf, firstDifferingByte, firstHit, galleryRequests, galleryScene, galleryWorld, hitCount, probeGalleryHandle, querySyncCall, requestOfByte,
  resultsFrom, resultsIn, runLogic, syncAndCast, syncAndCastParams, syncAndCastWrites,
} from './helpers.ts';

const ID = CRITERIA[1];
useBuilds(['show']);
prebuildPhysics();
const temp = useTemp();

const ASK = 30;
const STATE = 60;
const STEPS = 34;

function inStep(what: string): { sync: Buffer; cast: Buffer; before: Buffer; bodies: Record<string, number> } {
  const bin = binOf('show');
  const evidence = temp();
  const probe = probeGalleryHandle(bin, evidence, what);
  expect(probe.world, `${what}: the document's one world is interned to 0`).toBe(0);
  const requests = galleryRequests(probe.world);
  const scene = galleryScene(evidence, {
    asker: { program: syncAndCast(requests, ASK, 'gallery'), params: syncAndCastParams(8, requests.length, { writes: syncAndCastWrites(requests.length), budget: { fuel: 4_000_000 } }) },
  });
  const { reply, steps } = runLogic(bin, evidence, DOC(11), scene, STEPS, what);
  expect(reply['traps'] ?? [], `${what}: the asker never traps`).toEqual([]);
  return { sync: bytesOf(steps[ASK]!, 'asker.sync', what), cast: bytesOf(steps[ASK + 1]!, 'asker.cast', what), before: bytesOf(steps[ASK - 1]!, 'asker.sync', what), bodies: probe.bodies };
}

describe(`${ID} physics.query_sync@1 answers inside step(k) with physics.cast@1's bytes for the same state, identical on arm64, x86_64 and wasm32`, () => {
  it(`${ID} a ray, a sphere, capsule and box sweep and an overlap asked synchronously in step 30 hold the bytes physics.cast@1 answers the same requests of step 30 with, against the world as world step 60 left it`, () => {
    const got = inStep('the gallery asker');
    const fails: string[] = [];
    if (got.before.some((x) => x !== 0)) fails.push('step 29 already holds synchronous results, before any query was asked');
    const sync = resultsIn(got.sync);
    sync.forEach((r, i) => { if (hitCount(r) < 1) fails.push(`step 30's synchronous ${REQUEST_NAMES[i]} holds no hit`); });
    const at = firstDifferingByte(got.sync, got.cast);
    if (at >= 0) fails.push(`step 30's synchronous results differ from physics.cast@1's answers to the same requests of step 30 first at ${requestOfByte(at)}`);
    if (hitCount(sync[BOX_OVERLAP]!) !== 3) fails.push(`the overlap of the gallery holds ${hitCount(sync[BOX_OVERLAP]!)} hits, not the wall, the post and the ball`);
    if (firstHit(sync[RAY_ALONG_X]!).id !== got.bodies['wall']) fails.push(`the ray along +x first hits body ${firstHit(sync[RAY_ALONG_X]!).id}, not the wall (${got.bodies['wall']})`);
    if (Math.abs(firstHit(sync[RAY_ALONG_X]!).distance - 10) > 1e-6) fails.push(`the ray along +x hits at ${firstHit(sync[RAY_ALONG_X]!).distance} m, not the wall's face at 10 m`);
    if (firstHit(sync[SPHERE_SWEEP]!).id !== got.bodies['wall']) fails.push(`the sphere sweep first hits body ${firstHit(sync[SPHERE_SWEEP]!).id}, not the wall (${got.bodies['wall']})`);
    if (firstHit(sync[BOX_SWEEP]!).id !== got.bodies['post']) fails.push(`the box sweep first hits body ${firstHit(sync[BOX_SWEEP]!).id}, not the post (${got.bodies['post']})`);
    for (const i of [RAY_DOWN_ONTO_BALL, CAPSULE_SWEEP]) if (firstHit(sync[i]!).id !== got.bodies['ball']) fails.push(`the ${REQUEST_NAMES[i]} first hits body ${firstHit(sync[i]!).id}, not the ball (${got.bodies['ball']})`);

    const [baked] = physics([{ call: 'bake', scene: withoutLogic(galleryScene(temp(), {})), world: GALLERY, steps: STATE + 2 }]);
    const ball = statesOf(baked!, 'ball', STATE + 3, 'the gallery baked by deep-physics');
    const want = DOWN_FROM_Y - (ball[STATE]!.pos[1] + BALL_RADIUS);
    const d = firstHit(sync[RAY_DOWN_ONTO_BALL]!).distance;
    if (Math.abs(d - want) > 1e-6) fails.push(`the ray down onto the ball hits at ${d} m; the ball as world step ${STATE} left it puts its top ${want} m below the ray's start (world step ${STATE - 1}: ${DOWN_FROM_Y - ball[STATE - 1]!.pos[1] - BALL_RADIUS}, ${STATE + 1}: ${DOWN_FROM_Y - ball[STATE + 1]!.pos[1] - BALL_RADIUS})`);
    none(fails, 'the asker\'s synchronous results in step 30');
  }, TIMEOUT);

  it(`${ID} the same requests against the gallery as world step 60 left it give the in-step bytes on this arm64 Mac, on x86_64 in the lane's linux/amd64 image and on wasm32`, () => {
    referenceMac();
    const got = inStep('the gallery asker');
    const requests = galleryRequests(0);
    const call = querySyncCall(galleryWorld(), STATE, requests);
    const arm = resultsFrom(physics([call])[0], requests.length, 'deep-physics on this arm64 Mac');
    const wasm = resultsFrom(onWasm32([call])[0], requests.length, 'deep-physics on wasm32');
    const x86 = resultsFrom(onLane('linux/amd64', [call])[0], requests.length, 'deep-physics on x86_64 (linux/amd64)');
    const fails: string[] = [];
    for (const [name, b] of [['arm64', arm], ['wasm32', wasm], ['x86_64', x86]] as const) {
      const at = firstDifferingByte(got.sync, b);
      if (at >= 0) fails.push(`${name}'s answer differs from the logic item's step-30 synchronous results first at ${requestOfByte(at)}`);
    }
    none(fails, 'the synchronous results on arm64, x86_64 and wasm32');
  }, CONTAINER_TIMEOUT);
});
