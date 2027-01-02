import { expect, it } from 'vitest';
import { AC } from './criteria.ts';
import { SHIPPED_AGENTS, clientNameOf, factsFailures, readFacts, recordedClientName, type Obj } from './helpers.ts';

it(`${AC.facts} each shipped agent's facts say, for every version they list, whether its client re-reads tools/list on tools/list_changed (true, false or null) and where that was read`, () => {
  const failures = SHIPPED_AGENTS.flatMap((agent) => factsFailures(agent, readFacts(agent)));
  expect(failures).toEqual([]);
});

it(`${AC.facts} toolListChanged names the client as its recorded initialize names itself`, () => {
  const mismatches: string[] = [];
  for (const agent of SHIPPED_AGENTS) {
    const facts = readFacts(agent);
    const named = clientNameOf((facts.toolListChanged ?? {}) as Obj);
    for (const version of (facts.versions ?? []) as string[]) {
      const recorded = recordedClientName(agent, version);
      if (recorded !== undefined && named !== recorded) mismatches.push(`${agent} ${version}: facts name ${JSON.stringify(named)}, its initialize names ${recorded}`);
    }
  }
  expect(mismatches).toEqual([]);
});
