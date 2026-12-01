import { describe, expect, it } from 'vitest';
import {
  FIGURE_STORAGE, HALL, ROOM, SIX_MAPS, TIMEOUT, ac, checkOf, evaluatedHash, flicks, frameFlicks, framesOf, hallDoc, isObject, mapBytesBand, mapBytesOf,
  none, particlesCall, passed, random, reading, refusalsNaming, requireGpu, roomDoc, run, show, useBins, useDir, view3dCall, writeJson, type V3,
} from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();
const FPS = 60;
const PLAYED = 120;
const SAMPLED = 10;
const HALL_BOUNDS: V3 = [HALL.side, HALL.side, HALL.side];
const SCRATCH = 32 * HALL.count;

function sampledFrames(): number[] {
  const rnd = random(267);
  const out = new Set<number>();
  while (out.size < SAMPLED) out.add(6 + Math.floor(rnd() * (PLAYED - 5)));
  return [...out].sort((a, b) => a - b);
}

function facesMet(doc: string): string[] {
  const call = particlesCall({ doc, t: [flicks(ROOM.span)] });
  const [reply] = run(bins.bin('deep-gpu'), dir(), [call], { backend: 'noop' });
  const r = reading(passed(reply!, call, 'the room'), 'paint', 'the room');
  const faces: [string, number, number][] = [['floor', 1, 0], ['roof', 1, ROOM.y], ['east', 0, ROOM.x], ['west', 0, -ROOM.x], ['south', 2, ROOM.z], ['north', 2, -ROOM.z]];
  const landings = r.particles.flatMap((p) => p.hits.filter((h) => h.plane === null));
  return faces.filter(([, axis, at]) => landings.filter((h) => Math.abs(h.at[axis]! - at) < 1e-3).length < 4).map(([name]) => name);
}

describe(`${ac(4)} six maps of two layers: seeking equals playing, and a set past the class's operator storage is refused`, () => {
  it(`${ac(4)} (seek) with all six maps and two layers, 10 sampled times give one evaluated-data hash seeked and played`, () => {
    requireGpu();
    const doc = writeJson(dir(), 'room.json', roomDoc());
    const bin = bins.bin('deep-gpu');
    const sampled = sampledFrames();
    const [playedReply] = run(bin, dir(), [view3dCall({ doc, fps: FPS, from: 0, frames: PLAYED + 1, particles: ['paint'] })]);
    const played = new Map(framesOf(playedReply!, 'the room, played', ['paint']).map((f) => [f.frame, f.particles.get('paint')!]));
    expect([...played.keys()], `the played run holds frames 0 to ${PLAYED}`).toEqual(Array.from({ length: PLAYED + 1 }, (_, n) => n));
    expect(new Set(sampled.map((n) => played.get(n)!.hash)).size, 'the ten frames\' evaluated data differ (the droplets move)').toBe(SAMPLED);
    expect(sampled.filter((n) => played.get(n)!.live < 1), 'sampled frames with no live droplet').toEqual([]);
    expect(facesMet(doc), 'faces of the room fewer than four droplets land on: every map and its second layer catch some').toEqual([]);
    const fails: string[] = [];
    for (const n of sampled) {
      const [r] = run(bin, dir(), [view3dCall({ doc, fps: FPS, from: n, frames: 1, particles: ['paint'] })]);
      const sought = framesOf(r!, `the room, sought to frame ${n}`, ['paint']).find((f) => f.frame === n)?.particles.get('paint')?.hash;
      if (sought !== played.get(n)!.hash) fails.push(`frame ${n}: seeking gives evaluated-data hash ${sought?.slice(0, 12)}, playing ${played.get(n)!.hash.slice(0, 12)}`);
    }
    none(fails, 'seek against play');
    const middle = sampled[SAMPLED / 2]!;
    const call = particlesCall({ doc, t: [frameFlicks(middle, FPS)] });
    const [cpu] = run(bin, dir(), [call], { backend: 'noop' });
    const rows = reading(passed(cpu!, call, `the room at frame ${middle}`), 'paint', `the room at frame ${middle}`).at[0]!.cpu;
    expect(played.get(middle)!.hash, `frame ${middle}'s hash is the SHA-256 of the CPU f64 evaluation at its time`).toBe(evaluatedHash(rows));
  }, TIMEOUT);

  it(`${ac(4)} (storage) six maps of four layers over a 30 m hall pass a figure's operator storage and are refused at check, naming the count of bytes; three layers, and four in a showpiece, check with their bytes in the estimate`, () => {
    const cases = [
      { name: 'four layers in a figure', cls: 'figure', layers: 4, refused: true },
      { name: 'three layers in a figure', cls: 'figure', layers: 3, refused: false },
      { name: 'four layers in a showpiece', cls: 'showpiece', layers: 4, refused: false },
    ] as const;
    const calls = cases.map((c) => particlesCall({ doc: writeJson(dir(), `hall-${c.cls}-${c.layers}.json`, hallDoc(c.cls, c.layers)) }));
    const replies = run(bins.bin('deep-gpu'), dir(), calls, { backend: 'noop' });
    const fails: string[] = [];
    cases.forEach((c, i) => {
      const [low, high] = mapBytesBand(HALL_BOUNDS, SIX_MAPS, c.layers);
      const r = checkOf(replies[i]!, calls[i]!, c.name);
      const named = refusalsNaming(r, 'paint');
      if (!c.refused) {
        if (r.outcome !== 'checked') { fails.push(`${c.name}: paint is refused at check, though its maps' ${low} to ${high} bytes fit the class: ${show(named.map((x) => x.raw))}`); return; }
        const bytes = mapBytesOf(r, 'paint', c.name);
        if (bytes < low || bytes > high) fails.push(`${c.name}: the estimate counts ${bytes} bytes of maps for paint, not ${low} to ${high} (4 B a cell, six maps of ${c.layers} layers)`);
        if (!(r.estimate!.storageBytes >= bytes + SCRATCH)) fails.push(`${c.name}: the class's operator storage ${r.estimate!.storageBytes} B leaves out paint's ${bytes} B of maps or its ${SCRATCH} B of scratch`);
        return;
      }
      if (r.outcome !== 'refused' || !named.length) { fails.push(`${c.name}: paint is not refused at check, though its maps' ${low} to ${high} bytes pass the figure's ${FIGURE_STORAGE}`); return; }
      const right = named.find((x) => x.path === 'items/paint/params/land' && isObject(x.actual) && typeof x.actual['bytes'] === 'number' && x.actual['bytes'] >= low && x.actual['bytes'] <= high && x.actual['cap'] === FIGURE_STORAGE);
      if (!right) fails.push(`${c.name}: paint's refusal doesn't name its maps' ${low} to ${high} bytes and the cap ${FIGURE_STORAGE} at items/paint/params/land: ${show(named.map((x) => x.raw))}`);
    });
    none(fails, 'the maps\' bytes against the class\'s operator storage');
  }, TIMEOUT);
});
