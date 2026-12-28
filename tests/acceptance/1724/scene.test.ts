import { afterEach, describe, expect, it } from 'vitest';
import { AC, CLEAN, PATCHED, TEST_MS, cleanup, refusalIn, sceneRun, visibleBox } from './helpers.ts';

afterEach(cleanup, 120_000);

describe(`${AC.scene} the scene run completes through the live hub with every call answered without isError`, () => {
  it(`${AC.scene} every call is answered without isError or a refusal, each render-back's most common color covers under 60%, and the crate's visible box moves right as the patch says`, async () => {
    const { r, first, second } = await sceneRun(AC.scene, CLEAN(), 'scene');
    expect(r.calls.filter((c) => c.isError || c.refusal), `${AC.scene} calls answered with isError or a refusal`).toEqual([]);
    for (const [rev, back] of [['first', first], ['patched', second]] as const) {
      expect(back.share, `${AC.scene} the ${rev} revision's render-back: its most common color ${back.color} covers ${(back.share * 100).toFixed(1)}% of snapshot ${back.snapshot}`).toBeLessThan(0.6);
    }
    const before = visibleBox(first.reply, PATCHED);
    const after = visibleBox(second.reply, PATCHED);
    expect(before && after, `${AC.scene} both render-backs list ${PATCHED} in their visible table: ${JSON.stringify(before)} then ${JSON.stringify(after)}`).toBeTruthy();
    const said = `${AC.scene} the patch moves ${PATCHED} 1.5 m to the right: its visible box was ${JSON.stringify(before)} and is ${JSON.stringify(after)}`;
    expect(after![0]! - before![0]!, `${said}; its left edge moved right`).toBeGreaterThan(20);
    expect(after![0]! + after![2]! - before![0]! - before![2]!, `${said}; its right edge moved right`).toBeGreaterThan(20);
    expect(Math.abs(after![1]! - before![1]!), `${said}; it stays at its height`).toBeLessThan(20);
  }, TEST_MS);

  it(`${AC.scene} planted: a call answered with a refusal fails the run at that call, naming it`, async () => {
    expect(refusalIn({ outcome: 'refused', code: 'pack_missing' })).toBe('refused pack_missing');
    expect(refusalIn({ outcome: 'module_missing' })).toBe('module_missing');
    expect(refusalIn({ outcome: 'presented', rev: 1 })).toBe('');
    const broken = CLEAN();
    (broken['items'] as Record<string, Record<string, unknown>>)['tower']!['kind'] = 'composites.tower@99';
    const failure = await sceneRun(AC.scene, broken, 'scene-planted').then(() => '', (e: Error) => e.message);
    expect(failure, `${AC.scene} a scene naming a recipe no pack holds fails at the whole revision's deep_show, naming that call`).toMatch(/fails at call 3, deep_show of the whole revision \(deep_show\)/);
  }, TEST_MS);
});
