import { describe, expect, it } from 'vitest';
import { BANNER_NU, BANNER_NV, cloth, dist, indexOf, particlesOf, row, softWorld } from '../524/helpers.ts';
import { CRITERIA, TIMEOUT, arr, ask, auditCall, auditOf, bakeCall, doc, localOf, prebuild, str, type JsonObject } from './helpers.ts';

prebuild();
const ID = CRITERIA[12];
const STEPS = 240;
const LIMIT = 1.1;

const hanging = (hz: number): JsonObject => softWorld({
  soft: { banner: cloth([-1.35, 3, 0], [0.1, 0, 0], [0, -0.1, 0], BANNER_NU, BANNER_NV, { pins: row(0, BANNER_NU), stretch: { hz, damping_ratio: 0.5 } }) },
});

describe(`${ID} physics.audit's max_stretch of 1.1 fails a 28 × 10 banner stretching at 2 Hz, naming its most stretched edge and the first step past it, and passes it at 60 Hz`, () => {
  it(`${ID} at 2 Hz the audit fails naming the first step any edge passes 1.1 times its rest length and that step's most stretched edge, as the banner's own particles show; at 60 Hz max_stretch passes it`, () => {
    const soft = doc(hanging(2));
    const stiff = doc(hanging(60));
    const [audit, baked, passed] = ask([auditCall(soft, STEPS, { soft: { max_stretch: LIMIT } }), bakeCall(soft, STEPS), auditCall(stiff, STEPS, { soft: { max_stretch: LIMIT } })]);
    const p = particlesOf(baked, 'banner', STEPS + 1, 'the 2 Hz banner');
    const at = indexOf(p, 'the 2 Hz banner');
    const edges: [string, string][] = [];
    for (let r = 0; r < BANNER_NV; r++) for (let c = 0; c < BANNER_NU; c++) {
      if (c + 1 < BANNER_NU) edges.push([`r${r}c${c}`, `r${r}c${c + 1}`]);
      if (r + 1 < BANNER_NV) edges.push([`r${r}c${c}`, `r${r + 1}c${c}`]);
    }
    let first: { step: number; edge: string[] } | null = null;
    for (let k = 1; k <= STEPS && !first; k++) {
      let most = { ratio: 0, edge: [] as string[] };
      for (const [a, b] of edges) {
        const ratio = dist(p.positions[k]![at(a)]!, p.positions[k]![at(b)]!) / dist(p.positions[0]![at(a)]!, p.positions[0]![at(b)]!);
        if (ratio > most.ratio) most = { ratio, edge: [a, b] };
      }
      if (most.ratio > LIMIT) first = { step: k, edge: most.edge.sort() };
    }
    expect(first, 'the 2 Hz banner stretches some edge past 1.1 times its rest length').not.toBeNull();
    const a = auditOf(audit, 'the 2 Hz banner');
    expect(a.verdict, 'the audit fails the 2 Hz banner').toBe('FAIL');
    const f = a.failures.find((x) => x.rule === 'soft');
    expect(f, `a soft failure among ${JSON.stringify(a.failures.map((x) => x.raw)).slice(0, 600)}`).toBeDefined();
    const named = arr(f!.raw['edge'], 'the soft failure: edge').map((x) => localOf(str(x, 'an edge\'s particle address'))).sort();
    expect({ step: f!.step, edge: named }, 'the failure names the first step past 1.1 and that step\'s most stretched edge').toEqual(first);
    const stiffSoft = auditOf(passed, 'the 60 Hz banner').failures.filter((x) => x.rule === 'soft').map((x) => JSON.stringify(x.raw));
    expect(stiffSoft, 'the audit\'s max_stretch passes the 60 Hz banner').toEqual([]);
  }, TIMEOUT);
});
