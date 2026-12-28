import { describe, expect, it } from 'vitest';
import { runTool, sha256, spritePng } from '../195/jobs/fixtures.ts';
import { TIMEOUT, jobTool, namesNumber } from '../195/jobs/helpers.ts';
import { CELL, KIND } from './packs.ts';

describe('#2387.39df8a17 a pack that needs more cells than its size holds', () => {
  it('#2387.39df8a17 ten 16 px sprites with padding 1 and size 64, which holds 9 cells, are refused, naming 10 and 9', async () => {
    const names = Array.from({ length: 10 }, (_, k) => `r${k}`);
    const pngs = names.map((_, k) => spritePng(k));
    const params = { inputs: Object.fromEntries(names.map((n, k) => [n, sha256(pngs[k]!)])), cell: CELL, padding: 1, size: 64 };
    const r = runTool(await jobTool(KIND), params, { tiles: pngs });
    expect(r.refused, `the pack is refused, not packed: exit ${r.status}, outputs ${Object.keys(r.outputs).join(', ')}, ${r.stderr}`).not.toBeNull();
    const text = r.refused!;
    expect({ count: namesNumber(text, 10), room: namesNumber(text, 9) }, `the refusal names the 10 tiles and the 9 cells: ${text}`).toEqual({ count: true, room: true });
  }, TIMEOUT);
});
