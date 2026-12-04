import { afterAll, describe, expect, it } from 'vitest';
import { LOOKUPS, PlanModeClient, TEST_MS, answerProblem, argsFor, brief, cleanup, lookupsWorld, planFact } from './helpers.ts';

afterAll(cleanup, 60_000); // deadline: cleanup stops what this file started, by PID, and must not hang the run

describe('a client in plan mode reads the catalogue', () => {
  it(`#3525.db140e2e a stand-in client that holds every call not listed read-only, as the facts say Claude Code's plan mode does, sends deep_kinds list, field, read and word, and all four answer`, async () => {
    const fact = planFact();
    expect(fact, `BLOCKED: adapters/claude-code.facts.json mods.holdsWhen has a plan case whose text says a call that isn't read-only is held: ${brief(fact)}`).toMatch(/plan mode and the call isn't read-only/);

    const w = await lookupsWorld([{ label: 'planner' }]);
    const s = w.sessions.get('planner')!;
    const client = new PlanModeClient(s.server, s.tools);

    const held: string[] = [];
    const problems: string[] = [];
    const seen: string[] = [];
    for (const l of LOOKUPS) {
      const r = await client.call('deep_kinds', argsFor(s.tools, 'deep_kinds', l.args));
      if (r.held) { held.push(`deep_kinds ${l.form}`); seen.push(`${l.form}: held`); continue; }
      seen.push(`${l.form}: ${brief(r.outcome!.value, 160)}`);
      const p = answerProblem(l, r.outcome!);
      if (p) problems.push(p);
    }
    const annotations = brief(s.tools.find((t) => t.name === 'deep_kinds')?.annotations);
    expect(held, `the plan-mode client holds none of the four lookups; the first held is ${held[0] ?? 'none'} (deep_kinds is listed with annotations ${annotations})`).toEqual([]);
    expect(problems, `each of the four lookups answers with a real answer (${seen.join(' | ')})`).toEqual([]);
  }, TEST_MS);
});
