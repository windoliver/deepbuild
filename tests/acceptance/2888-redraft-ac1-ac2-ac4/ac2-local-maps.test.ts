import { describe, expect, it } from 'vitest';
import { skipOffReference } from '../2888/helpers.ts';
import { AC, localPairs, mapName, mb, useProbe, type LocalKind } from './helpers.ts';

const probe = useProbe();
const MOST: Record<LocalKind, number> = { point: 3_200_000, spot: 600_000 };

describe(`${AC[2]} a local light's map at the default 512 px on the device`, () => {
  it(`${AC[2]} one shadowed point light holds its cube in at most 3.2 MB and one shadowed spot its map in at most 0.6 MB, read after the process has drawn each scene once`, (ctx) => {
    skipOffReference(ctx.skip);
    const over: string[] = [];
    for (const { kind, cast, bare } of localPairs(probe())) {
      const map = cast.held - bare.held;
      console.log(`#2888 AC2: ${mapName(kind)} holds ${mb(map)} (${mb(cast.held)} with its shadow, ${mb(bare.held)} without); the first time in the process ${mb(cast.first - bare.first)}`);
      if (map > MOST[kind]) over.push(`${mapName(kind)} holds ${mb(map)}, over ${mb(MOST[kind])}`);
    }
    expect(over, `each local light's map at 512 px holds no more than its bound: ${over.join('; ')}`).toEqual([]);
  }, 3_600_000);
});
