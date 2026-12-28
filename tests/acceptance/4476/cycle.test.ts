import { describe, expect, it } from 'vitest';
import { admit, admitted, edgesOf, loadedVersion, openHost, openWorld, piece, provides, shape, uses, type Json } from '../103/helpers.ts';

const CYCLE = '#4476.61297360';
const LEVEL = 'ext.alpha.level@1';
const LOOKUP = 'ext.x.lookup@1';
const ALPHA = 'acme/alpha';
const X = 'acme/x';
const Y = 'acme/y';
const LEVEL_SHAPE = shape({ level: { type: 'integer' } });
const LEVEL_AS_TEXT = shape({ level: { type: 'string' } });
const LOOKUP_SHAPE = shape({ symbol: { type: 'string' } });

const alpha = (schema: Json, value: Json, version = '1.0.0') => piece({
  id: ALPHA, version, spec: { outputs: [{ interface: LEVEL, kind: 'reading', schema, value }] }, manifest: { provides: [provides(LEVEL, [schema])] },
});
const pieceX = () => piece({
  id: X, spec: { outputs: [{ interface: LOOKUP, kind: 'action', schema: LOOKUP_SHAPE }], uses: [LEVEL], read: true },
  manifest: { provides: [provides(LOOKUP, [LOOKUP_SHAPE], 'action')], uses: [uses(LEVEL, 0, LEVEL_SHAPE)] },
});
const pieceY = () => piece({
  id: Y, spec: { outputs: [{ interface: LEVEL, kind: 'reading', schema: LEVEL_SHAPE, value: { level: 2 } }], uses: [LOOKUP], read: true },
  manifest: { provides: [provides(LEVEL, [LEVEL_SHAPE])], uses: [uses(LOOKUP, 0, LOOKUP_SHAPE)], replaces: [LEVEL] },
});

describe(`${CYCLE} an install that rewires existing users into a cycle that does not pass through the installed piece is refused, naming the cycle`, () => {
  it(`${CYCLE} a new version of acme/alpha that stops matching acme/x's use, which would rewire it to acme/y and close acme/x → acme/y → acme/x, is refused naming both pieces and nothing is installed or rewired`, async () => {
    const w = await openWorld();
    const h = await openHost(w);
    await admitted(h, await alpha(LEVEL_SHAPE, { level: 1 }), 'alpha 1.0.0');
    await admitted(h, await pieceX(), 'acme/x, using alpha\'s level');
    await admitted(h, await pieceY(), 'acme/y, providing level too and using acme/x\'s lookup');
    const before = (await edgesOf(h)).filter((e) => e.user === X || e.user === Y);
    expect(before, 'acme/x reads level from alpha, the first by ID; acme/y uses acme/x').toEqual([
      { user: X, uses: LEVEL, interface: LEVEL, provider: ALPHA },
      { user: Y, uses: LOOKUP, interface: LOOKUP, provider: X },
    ]);
    const got = await admit(h, await alpha(LEVEL_AS_TEXT, { level: 'one' }, '2.0.0'));
    expect(got.ok, `alpha 2.0.0 installed and closed the cycle ${X} → ${Y} → ${X}: ${JSON.stringify(await edgesOf(h))}`).toBe(false);
    if (got.ok) return;
    expect(got.reason, 'the refusal says it would close a cycle').toMatch(/cycle/);
    expect(got.reason, 'naming acme/x').toContain(X);
    expect(got.reason, 'naming acme/y').toContain(Y);
    expect(await loadedVersion(h, ALPHA), 'the version in use stays').toBe('1.0.0');
    expect((await edgesOf(h)).filter((e) => e.user === X || e.user === Y), 'nothing is rewired').toEqual(before);
  }, 240_000);
});
