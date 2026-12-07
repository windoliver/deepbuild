import { describe, expect, it } from 'vitest';
import { AC, CUBE_MOST, LOCAL_PIXELS, SPOT_MOST, cleanDraw, heldOnDevice, localDoc, mapName, mb, skipOffReference, useProbe, type LocalKind } from './helpers.ts';

const probe = useProbe();
const MOST: Record<LocalKind, number> = { point: CUBE_MOST, spot: SPOT_MOST };
const KINDS: LocalKind[] = ['point', 'spot'];

describe(`${AC[2]} a local light's map at the default 512 px on the device`, () => {
  it(`${AC[2]} one shadowed point light holds its cube in at most 3.2 MB and one shadowed spot its map in at most 0.6 MB`, (ctx) => {
    skipOffReference(ctx.skip);
    const readings = heldOnDevice(probe(), KINDS.flatMap((kind) => [
      { name: `one shadowed ${kind}`, doc: localDoc(kind, true), size: LOCAL_PIXELS },
      { name: `one ${kind} with its shadow off`, doc: localDoc(kind, false), size: LOCAL_PIXELS },
    ]));
    const over: string[] = [];
    KINDS.forEach((kind, k) => {
      const [cast, bare] = [readings[2 * k]!, readings[2 * k + 1]!];
      cleanDraw(cast);
      cleanDraw(bare);
      expect(cast.localMaps, `${cast.name}: the renderer draws one local map`).toBe(1);
      expect(bare.localMaps, `${bare.name}: the renderer draws no local map`).toBe(0);
      const map = cast.held - bare.held;
      console.log(`#2888 AC2: ${mapName(kind)} holds ${mb(map)} (${mb(cast.held)} with its shadow, ${mb(bare.held)} without)`);
      expect(map, `${mapName(kind)} holds bytes on the device`).toBeGreaterThan(0);
      if (map > MOST[kind]) over.push(`${mapName(kind)} holds ${mb(map)}, over ${mb(MOST[kind])}`);
    });
    expect(over, 'each local light\'s map at 512 px holds no more than its bound').toEqual([]);
  }, 3_600_000);
});
