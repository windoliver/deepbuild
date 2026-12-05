import { describe, expect, it } from 'vitest';
import { useGpu } from '../2033/helpers.ts';
import {
  AC, LOCAL_PIXELS, cleanDraw, envelopeOf, heldOnDevice, localDoc, mapName, mb, offBy, skipOffReference, useDir, useProbe, withinTenth, type LocalKind,
} from './helpers.ts';

const gpu = useGpu();
const probe = useProbe();
const dir = useDir();
const KINDS: LocalKind[] = ['point', 'spot'];
const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;

describe(`${AC[4]} the check's estimate beside what the device holds`, () => {
  it(`${AC[4]} the envelope's estimate for the shadowed point light's scene and the shadowed spot's is within 10% of the device's peak`, (ctx) => {
    skipOffReference(ctx.skip);
    const far: string[] = [];
    for (const kind of KINDS) {
      const got = envelopeOf(gpu(), dir(), `one-shadowed-${kind}`, localDoc(kind, true));
      console.log(`#2888 AC4: one shadowed ${kind}: estimate ${mb(got.estimate)}, peak ${mb(got.peak)} (${pct(offBy(got.estimate, got.peak))})`);
      if (!withinTenth(got.estimate, got.peak)) far.push(`one shadowed ${kind}: the estimate ${mb(got.estimate)} is ${pct(offBy(got.estimate, got.peak))} from the device's peak ${mb(got.peak)}, past 10%`);
    }
    expect(far, 'each scene\'s estimate is within 10% of what the device held at its peak').toEqual([]);
  }, 3_600_000);

  it(`${AC[4]} the estimate counts each local light's map within 10% of what the device holds for it, naming the map`, (ctx) => {
    skipOffReference(ctx.skip);
    const readings = heldOnDevice(probe(), KINDS.flatMap((kind) => [
      { name: `one shadowed ${kind}`, doc: localDoc(kind, true), size: LOCAL_PIXELS },
      { name: `one ${kind} with its shadow off`, doc: localDoc(kind, false), size: LOCAL_PIXELS },
    ]));
    const far: string[] = [];
    KINDS.forEach((kind, k) => {
      const [cast, bare] = [readings[2 * k]!, readings[2 * k + 1]!];
      cleanDraw(cast);
      cleanDraw(bare);
      expect(cast.localMaps, `${cast.name}: the renderer draws one local map`).toBe(1);
      expect(bare.localMaps, `${bare.name}: the renderer draws no local map`).toBe(0);
      const device = cast.held - bare.held;
      const counted = cast.estimateFixed - bare.estimateFixed;
      console.log(`#2888 AC4: ${mapName(kind)}: the estimate counts ${mb(counted)}, the device holds ${mb(device)}`);
      expect(device, `${mapName(kind)} holds bytes on the device`).toBeGreaterThan(0);
      if (!withinTenth(counted, device)) far.push(`${mapName(kind)}: the estimate counts ${mb(counted)}, ${pct(offBy(counted, device))} from the ${mb(device)} the device holds for it, past 10%`);
    });
    expect(far, 'the estimate reads each map\'s bytes from the format it is made with').toEqual([]);
  }, 3_600_000);
});
