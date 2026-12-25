import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { none, useBuild, useFolders } from '../../1938/helpers.ts';
import { physics, prebuild, statesOf } from '../../2009/helpers.ts';
import {
  AC, CLOTH, CLOTH_SAMPLED_FRAMES, DEBRIS_RATE, DEBRIS_SAMPLED_FRAMES, DEBRIS_STEPS, DEBRIS_STEP_RATE, PIECES, PLAIN_PROFILE, TIMEOUT, animationMoving,
  brief, clothDocument, clothFrame, debrisDocument, distance, exportCall, exportedFile, farthestApart, intoBody, issuesOf, meshNodesNamedBy,
  morphedWorldVertices, poseCorners, presentedThen, scenarioOf, type JsonObject, type Planted, type V3,
} from './helpers.ts';

const bin = useBuild();
const folder = useFolders();
prebuild();

function exportCloth(planted?: Planted): { reply: JsonObject; file: string } {
  const store = folder();
  const file = join(store, 'out', `cloth.${PLAIN_PROFILE}.glb`);
  const gltf = { clips: { flutter: { span: [0, CLOTH.frames / CLOTH.rate], sample: [CLOTH.rate, 1] } }, outputs: { [PLAIN_PROFILE]: { profile: PLAIN_PROFILE, file } } };
  const [reply] = presentedThen(bin(), scenarioOf(store, clothDocument(store), [exportCall(join(store, 'out', 'cloth.glb'), gltf)], planted ? { planted } : {}));
  return { reply: reply!, file };
}

describe(`${AC[14]} a 120-frame cloth bake and fracture debris exported as motion`, () => {
  it(`${AC[14]} the cloth bake exported through the ${PLAIN_PROFILE} profile as a sequence replays every vertex within 1 mm of the source at 20 sampled times after import`, () => {
    const { reply, file } = exportCloth();
    const g = exportedFile(reply, file, `the cloth through the ${PLAIN_PROFILE} profile`);
    const nodes = meshNodesNamedBy(g, 'cloth');
    expect(nodes.length, `the file has a node named by cloth that draws a mesh: ${brief(g.json['nodes'])}`).toBeGreaterThan(0);
    const failures: string[] = [];
    for (const f of CLOTH_SAMPLED_FRAMES) {
      const tau = f / CLOTH.rate;
      const replayed: V3[] = nodes.flatMap((n) => morphedWorldVertices(g, n, animationMoving(g, n, 'weights'), tau));
      const source = clothFrame(f);
      const lost = farthestApart(source, replayed);
      const strayed = farthestApart(replayed, source);
      if (lost.gap > 1e-3) failures.push(`frame ${f} (${tau.toFixed(4)} s): the source vertex ${brief(lost.at)} is ${(lost.gap * 1000).toFixed(3)} mm from every replayed vertex`);
      if (strayed.gap > 1e-3) failures.push(`frame ${f} (${tau.toFixed(4)} s): the replayed vertex ${brief(strayed.at)} is ${(strayed.gap * 1000).toFixed(3)} mm from every source vertex`);
    }
    none(failures, 'every cloth vertex within 1 mm of the source at the 20 sampled frames');
  }, TIMEOUT);

  it(`${AC[14]} (twin sequence_drops_odd_frames) a planted export that drops every other frame fails, naming a dropped frame of cloth`, () => {
    const { reply, file } = exportCloth('sequence_drops_odd_frames');
    expect(reply['outcome'], `the planted export fails: ${brief(reply, 3000)}`).toBe('failed');
    const dropped = (frame: unknown): boolean => Number.isInteger(frame) && (frame as number) % 2 === 1 && (frame as number) < CLOTH.frames;
    const named = issuesOf(reply).filter((i) => i.ids.includes('cloth') && dropped(i.raw['frame']));
    expect(named.length, `an issue names cloth and a dropped (odd) frame: ${brief(reply['issues'], 3000)}`).toBeGreaterThan(0);
    expect(existsSync(file), 'the failed export writes no file').toBe(false);
  }, TIMEOUT);

  it(`${AC[14]} fracture debris exported as one node per piece with keyed transforms matches the physics bake within 1e-4 m at 20 sampled times`, () => {
    const document = debrisDocument();
    const [baked] = physics([{ call: 'bake', scene: document, world: 'rubble', steps: DEBRIS_STEPS }]);
    const store = folder();
    const file = join(store, 'out', `debris.${PLAIN_PROFILE}.glb`);
    const gltf = { clips: { tumble: { span: [0, DEBRIS_STEPS / DEBRIS_STEP_RATE], sample: [DEBRIS_RATE, 1] } }, outputs: { [PLAIN_PROFILE]: { profile: PLAIN_PROFILE, file } } };
    const [reply] = presentedThen(bin(), scenarioOf(store, document, [exportCall(join(store, 'out', 'debris.glb'), gltf)]));
    const g = exportedFile(reply!, file, `the debris through the ${PLAIN_PROFILE} profile`);
    const failures: string[] = [];
    for (const p of PIECES) {
      const states = statesOf(baked!, p.id, DEBRIS_STEPS + 1, 'the rubble\'s bake');
      const travelled = Math.max(...states.map((s) => distance(s.pos, p.pos)));
      expect(travelled, `${p.id} moves in the bake, so its keys are what is tested`).toBeGreaterThan(0.1);
      const nodes = meshNodesNamedBy(g, p.id);
      if (nodes.length !== 1) { failures.push(`${p.id}: ${nodes.length} nodes named by it draw a mesh, not one: ${brief(g.json['nodes'])}`); continue; }
      const node = nodes[0]!;
      const keyed = animationMoving(g, node, 'translation') ?? animationMoving(g, node, 'rotation');
      if (!keyed) { failures.push(`${p.id}: its node has no keyed translation or rotation`); continue; }
      for (const f of DEBRIS_SAMPLED_FRAMES) {
        const tau = f / DEBRIS_RATE;
        const step = (f * DEBRIS_STEP_RATE) / DEBRIS_RATE;
        const s = states[step]!;
        const got = morphedWorldVertices(g, node, keyed, tau);
        const missed = farthestApart(poseCorners(p.half, s.pos, s.rot), got);
        if (missed.gap > 1e-4) failures.push(`${p.id} at frame ${f} (${tau.toFixed(4)} s, step ${step}): the bake's corner ${brief(missed.at)} is ${missed.gap.toExponential(3)} m from every vertex of the file's piece`);
        const beyond = Math.max(...got.map((v) => Math.max(...intoBody(s.pos, s.rot, v).map((c, k) => Math.abs(c) - p.half[k]!))));
        if (beyond > 1e-4) failures.push(`${p.id} at frame ${f} (${tau.toFixed(4)} s, step ${step}): a vertex of the file's piece lies ${beyond.toExponential(3)} m outside the bake's box`);
      }
    }
    none(failures, 'each debris piece against the physics bake at the 20 sampled times');
  }, TIMEOUT);
});
