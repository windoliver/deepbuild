import { existsSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import {
  AC2, Claude, README_HOST, SCENARIO, SEARCHED, YOUR_FACTS, checkoutWorld, cleanup, firedShown, handleOf, harnessSession, liveToken, onMac, quoting, realClaude,
  recordedSessionStart, searchFrom, searchProblems, setUp, shown, sliceProblems, startInCheckout, wikiClaims,
} from './helpers.ts';

afterAll(cleanup, 120_000);

describe(`${AC2} the start slice of a session in checkout-web`, () => {
  it(`${AC2} the SessionStart payload of a session in checkout-web, through your user settings and in the harness's scripted session, holds checkout-web's page and your rules and nothing of the fetched README, which deep_search returns marked outside`, async () => {
    onMac();
    const w = checkoutWorld();
    const setup = await setUp(w);
    expect(setup.code, `${AC2} deep setup in checkout-web exits 0: ${shown(setup)}`).toBe(0);

    const all = wikiClaims(w);
    const listed = all.map((c) => `${handleOf(c)} ${c.text}`).join(' | ');
    const yours = YOUR_FACTS.map((fact) => all.find((c) => quoting(c, fact)));
    expect(yours.map((c, i) => (c ? '' : YOUR_FACTS[i])).filter(Boolean), `${AC2} the wiki holds a claim quoting each thing you said of checkout-web: ${listed}`).toEqual([]);
    const page = all.filter((c) => c.page === yours[0]!.page);
    const readme = all.filter((c) => quoting(c, README_HOST));
    expect(readme.map(handleOf), `${AC2} the wiki holds the fetched README's claim, the one the slice must leave out: ${listed}`).not.toEqual([]);

    const claude = Claude.start(w.h.home);
    const start = await startInCheckout(w, claude);
    expect(start.context, `${AC2} a SessionStart in checkout-web carries DeepBuild's context within ${start.fired.length} sessions: ${start.fired.map(firedShown).join(' | ')}`).not.toBe('');
    const { hits, reply } = await searchFrom(claude, start.session, SEARCHED);
    expect([...sliceProblems(start.context, page, readme), ...searchProblems(hits, reply, readme)], `${AC2} the start slice from SessionStart through your user settings:\n${start.context}`).toEqual([]);

    const token = liveToken();
    const { ran, line } = await harnessSession(w, token, realClaude());
    if (!line) throw Error(`${AC2} BLOCKED: the agent test harness printed no run line for its ${SCENARIO} scenario: ${shown(ran)}`);
    if (line.verdict === 'BLOCKED') throw Error(`${AC2} BLOCKED: the harness's ${SCENARIO} run was BLOCKED: ${line.reason}`);
    const transcript = String(line.transcript ?? '');
    if (!existsSync(transcript)) throw Error(`${AC2} INCONCLUSIVE: the harness's ${SCENARIO} run kept no transcript, so no SessionStart payload is recorded: ${JSON.stringify(line).slice(0, 2000)}`);
    const recorded = recordedSessionStart(transcript);
    expect(recorded, `${AC2} the harness's recorded SessionStart payload of session ${String(line.sessionId)} carries DeepBuild's context: ${transcript}`).not.toBe('');
    expect(sliceProblems(recorded, page, readme), `${AC2} the start slice from the harness's recorded SessionStart payload:\n${recorded}`).toEqual([]);
  }, 1_500_000);
});
