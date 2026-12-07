import { describe, it } from 'vitest';
import {
  AC, AGENT, type JsonObject, ROOMS, withOps, arr, box, failsNaming, framesOf, frameAt, none, obj, only, point, probesOf, reflectionProbe,
  requireMetal, roomsDoc, runGpu, set, spot, useDir, useGpu, view3dCall, writeJson, type GpuPlanted, type ViewFrame,
} from './helpers.ts';

const ID = AC[4];
const bin = useGpu();
const dir = useDir();

const CHANGES: { frame: number; ops: JsonObject[]; what: string }[] = [
  { frame: 1, ops: [set('crate', 'at/pos', [-2.6, 0.4, -1])], what: 'an item moves' },
  { frame: 2, ops: [set('crate', 'params/size', [0.8, 1.2, 0.8])], what: 'an item changes shape' },
  { frame: 3, ops: [set('stool', 'visible', false)], what: 'an item leaves' },
  { frame: 4, ops: [set('bulb', 'at/pos', [-1.4, 2.1, 0.4])], what: 'a shadowed light moves' },
  { frame: 5, ops: [set('lamp', 'params/power', 3_500)], what: 'a light brightens' },
  { frame: 6, ops: [set('down', 'at/rot', [-80, 10, 0])], what: 'a spot turns' },
  { frame: 7, ops: [set('sky', 'params/ambient_top', [0.3, 0.3, 0.35])], what: 'the sky changes' },
];

function cachedRoom(): JsonObject {
  return roomsDoc({
    id: 'cached-room', probe: false, extraItems: {
      stool: box([0.4, 0.5, 0.4], [-1.2, 0.25, 1.2], { material: 'red' }),
      bulb: point(800, [-1.5, 2.2, 0.5], { shadow: true, radius: 0.05, range: 12 }),
      down: spot(1_200, [-3, 2.8, -1], [-90, 0, 0], { shadow: true, inner: 25, outer: 35, range: 10 }),
      mirror: reflectionProbe([-2, 1.5, 0], [3, 2.5, 3]),
    },
  });
}
function hashes(f: ViewFrame, what: string): Map<string, string | null> {
  const out = new Map<string, string | null>();
  const s = obj(f.raw['shadows'], `${what}: frame ${f.frame} reports its shadows`);
  for (const m of arr(s['maps'], `${what}: shadows.maps`)) {
    const row = obj(m, 'a local map');
    out.set(`the ${String(row['kind'])} map of ${String(row['light'])}`, typeof row['pixel_hash'] === 'string' ? row['pixel_hash'] : null);
  }
  for (const p of probesOf(f, what)) out.set(`the capture of ${p.id}`, p.pixel_hash);
  return out;
}

function rebuildFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const doc = cachedRoom();
  const [reply] = runGpu(bin(), out, [view3dCall({
    doc: writeJson(out, 'room', doc), size: ROOMS.size, frames: 8, fps: 4, capture: 'every', shadows: true, probes: true,
    patches: CHANGES.map((c) => ({ frame: c.frame, writer: AGENT, ops: c.ops })),
  })], planted);
  const frames = framesOf(reply!, 'the room');
  const failures: string[] = [];
  let state = doc;
  for (const c of CHANGES) {
    state = withOps(state, c.ops);
    const cleanOut = dir();
    const [clean] = runGpu(bin(), cleanOut, [view3dCall({ doc: writeJson(cleanOut, `clean-${c.frame}`, state), size: ROOMS.size, shadows: true, probes: true })]);
    const fresh = hashes(only(clean!, `clean ${c.frame}`), `clean ${c.frame}`);
    const kept = hashes(frameAt(frames, c.frame, 'the room'), 'the room');
    if (fresh.size < 3) failures.push(`frame ${c.frame}: a clean rebuild reports ${fresh.size} maps and captures, not the point map, the spot map and the probe`);
    for (const [name, h] of fresh) {
      if (h === null) failures.push(`frame ${c.frame} (${c.what}): ${name} carries no pixel hash`);
      else if (kept.get(name) !== h) failures.push(`frame ${c.frame} (${c.what}): ${name} is ${kept.get(name) ?? 'missing'}, not the clean rebuild's ${h}`);
    }
  }
  return failures;
}

describe(`${ID} cached shadow maps and captures equal a clean rebuild`, () => {
  it(`${ID} after an item moves, changes shape or leaves, a light moves, brightens or turns, and the sky changes, every local shadow map and probe capture equals a clean rebuild by pixel hash`, () => {
    requireMetal();
    none(rebuildFailures(), 'the cached maps and captures');
  }, 3_600_000);

  it(`${ID} a local map keyed by its light alone and a capture keyed without the lights each fail, naming the change they miss`, () => {
    requireMetal();
    failsNaming(rebuildFailures('local_map_stale'), [/frame 1 \(an item moves\): the (point|spot) map/], '--planted local_map_stale');
    failsNaming(rebuildFailures('probe_key_omits_lights'), [/frame 5 \(a light brightens\): the capture of mirror/], '--planted probe_key_omits_lights');
  }, 3_600_000);
});
