import { describe, it } from 'vitest';
import {
  AC, AGENT, type JsonObject, ROOMS, withOps, bake, box, failsNaming, framesOf, frameAt, hashOf, none, only, probeIn, reflectionProbe, requireMetal,
  roomsDoc, runGpu, set, useDir, useGpu, view3dCall, writeJson, type GpuPlanted,
} from './helpers.ts';

const ID = AC[2];
const bin = useGpu();
const dir = useDir();

const STEPS: { frame: number; ops: JsonObject[]; what: string }[] = [
  { frame: 2, ops: [set('cam', 'params/position', [1, 9, 7])], what: 'the camera moves' },
  { frame: 3, ops: [set('stool', 'at/pos', [-3.7, 0.25, 1.2])], what: 'an item outside the influence volume, within far, moves' },
  { frame: 4, ops: [set('lamp', 'params/power', 3_000)], what: 'the lamp brightens' },
  { frame: 5, ops: [set('sky', 'params/ambient_top', [0.2, 0.25, 0.3])], what: 'the sky changes' },
  { frame: 6, ops: [set('crate', 'at/pos', [-2.5, 0.4, -0.8])], what: 'an item inside the influence volume moves' },
];
const CAPTURED = [0, 3, 4, 5, 6];

function mirrorRoom(): JsonObject {
  return roomsDoc({ id: 'mirror-room', probe: false, extraItems: { stool: box([0.4, 0.5, 0.4], [-3.7, 0.25, 1.7], { material: 'red' }), mirror: reflectionProbe([-2, 1.5, 0], [3, 2.5, 3]) } });
}

function recaptureFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const doc = mirrorRoom();
  const [reply] = runGpu(bin(), out, [view3dCall({
    doc: writeJson(out, 'room', doc), size: ROOMS.size, frames: 8, fps: 4, capture: 'every', probes: true,
    patches: STEPS.map((s) => ({ frame: s.frame, writer: AGENT, ops: s.ops })),
  })], planted);
  const frames = framesOf(reply!, 'the room');
  const failures: string[] = [];
  for (let n = 0; n < 8; n++) {
    const row = probeIn(frameAt(frames, n, 'the room'), 'mirror', 'the room');
    const why = STEPS.find((s) => s.frame === n)?.what ?? (n === 0 ? 'the view opens' : 'nothing changes');
    if (row.captured !== CAPTURED.includes(n)) failures.push(`frame ${n} (${why}): the probe ${row.captured ? 'recaptured' : 'did not recapture'}`);
  }
  let state = doc;
  for (const s of STEPS) {
    state = withOps(state, s.ops);
    if (!CAPTURED.includes(s.frame)) continue;
    const cleanOut = dir();
    const [clean] = runGpu(bin(), cleanOut, [view3dCall({ doc: writeJson(cleanOut, `clean-${s.frame}`, state), size: ROOMS.size, probes: true })]);
    const fresh = probeIn(only(clean!, `clean ${s.frame}`), 'mirror', `clean ${s.frame}`).pixel_hash;
    const kept = probeIn(frameAt(frames, s.frame, 'the room'), 'mirror', 'the room').pixel_hash;
    if (fresh === null || kept !== fresh) failures.push(`frame ${s.frame} (${s.what}): the capture's pixel hash ${kept} differs from a clean capture's ${fresh}`);
  }
  return failures;
}

describe(`${ID} reflection recapture and irradiance settling`, () => {
  it(`${ID} a reflection probe recaptures when an item within far moves inside or outside its influence, a light or the sky changes, never on a still frame or a camera move, each equal to a clean capture, and a probe keyed by its influence volume alone fails naming frame 3`, () => {
    requireMetal();
    none(recaptureFailures(), 'the reflection probe over eight frames');
    failsNaming(recaptureFailures('probe_key_influence_only'), ['frame 3'], '--planted probe_key_influence_only');
  }, 3_600_000);

  it(`${ID} an irradiance probe with no bake shows the environment and reports settling, and with its bake ready it shades and settles`, () => {
    requireMetal();
    const out = dir();
    const doc = writeJson(out, 'rooms', roomsDoc());
    const bare = writeJson(out, 'bare', roomsDoc({ probe: false }));
    const baked = bake(bin(), out, doc, 'grid');
    const [waiting, without, ready] = runGpu(bin(), out, [
      view3dCall({ doc, size: ROOMS.size, probes: true }),
      view3dCall({ doc: bare, size: ROOMS.size }),
      view3dCall({ doc, size: ROOMS.size, probes: true, assets: { [baked.grid.sha]: baked.grid.path }, bakes: { 'bake.rooms': { inputs: baked.inputs.key, grid: baked.grid.sha } } }),
    ]);
    const w = only(waiting!, 'before the bake'); const r = only(ready!, 'with the bake');
    const failures: string[] = [];
    if (!w.settling) failures.push('before its bake the frame does not report settling');
    if (probeIn(w, 'grid', 'before the bake').ready) failures.push('before its bake the grid reports ready');
    if (hashOf(w, 'before the bake') !== hashOf(only(without!, 'no probe'), 'no probe')) failures.push('before its bake the frame differs from the same rooms with no probe, so it does not show the environment alone');
    if (r.settling) failures.push('with its bake ready the frame still reports settling');
    const row = probeIn(r, 'grid', 'with the bake');
    if (!row.ready || row.stale) failures.push(`with its bake ready the grid reports ready ${row.ready}, stale ${row.stale}`);
    if (row.grid !== baked.grid.sha) failures.push(`the grid shades from ${row.grid}, not the bake ${baked.grid.sha}`);
    if (hashOf(r, 'with the bake') === hashOf(w, 'before the bake')) failures.push('the baked grid changes nothing in the frame');
    none(failures, 'the irradiance probe');
  }, 1_800_000);
});
