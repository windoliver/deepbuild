import { afterAll, describe, expect, it } from 'vitest';
import { AC4, UI_ASSETS_GLOB, cleanup, factsFolder, gameWorld, reach, seedSessions, startHub, stopHub, type Hub, type World } from './helpers.ts';

afterAll(cleanup, 180_000);

async function hubOnFacts(w: World): Promise<{ hub: Hub; refused: string }> {
  try {
    return { hub: await startHub(w), refused: '' };
  } catch (error) {
    const refused = error instanceof Error ? error.message : String(error);
    w.facts = undefined;
    return { hub: await startHub(w), refused };
  }
}

describe('#1292 the scope preview matches globs as Claude Code\'s facts say', () => {
  it(`${AC4} where the facts record case-insensitive matching, Assets/**/UI/** counts a session that touched assets/ui/a.png`, async () => {
    const w = gameWorld();
    const [lower, exact, other] = await seedSessions(w, [
      { daysAgo: 2, reads: ['assets/ui/a.png'] },
      { daysAgo: 3, reads: ['Assets/Game/UI/b.png'] },
      { daysAgo: 4, reads: ['Assets/Shaders/water.shader'] },
    ]);
    const handle = (id: string | undefined): string => `session:${String(id)}`;
    const { from } = factsFolder(w, 'insensitive');
    const first = await hubOnFacts(w);
    let refused = first.refused;
    try {
      const insensitive = await reach(w, UI_ASSETS_GLOB);
      const fell = refused ? ` The hub refused the facts that record it and ran on the shipped facts: ${refused.split('\n')[0]!.slice(0, 600)}` : '';
      expect(insensitive.sessions.length, `AC4 Claude Code's facts record its rule globs matching case-insensitively from ${from}, so the scope preview of ${UI_ASSETS_GLOB} must count 2 sessions: ${handle(lower)} touched assets/ui/a.png and ${handle(exact)} touched Assets/Game/UI/b.png. It counted ${insensitive.sessions.length}: ${insensitive.said}.${fell}`).toBe(2);
      expect(insensitive.sessions.map((s) => s.handle), `AC4 each by handle, newest first, and not ${handle(other)}, which touched only Assets/Shaders/water.shader`).toEqual([handle(lower), handle(exact)]);
    } finally {
      await stopHub(first.hub);
    }
    expect(refused, 'AC4 the hub takes Claude Code\'s facts with their glob case recorded').toBe('');
    factsFolder(w, 'sensitive');
    const second = await hubOnFacts(w);
    refused = second.refused;
    try {
      const sensitive = await reach(w, UI_ASSETS_GLOB);
      expect(sensitive.sessions.map((s) => s.handle), `AC4 with the facts recording case-sensitive matching instead, the preview of ${UI_ASSETS_GLOB} counts only ${handle(exact)}: ${sensitive.said}`).toEqual([handle(exact)]);
    } finally {
      await stopHub(second.hub);
    }
    expect(refused, 'AC4 the hub takes the facts recording case-sensitive matching').toBe('');
  }, 900_000);
});
