import { afterAll, describe, expect, it } from 'vitest';
import { CALL_MS, LOOKUPS, TEST_MS, answerProblem, argsFor, brief, cleanup, listedReadOnly, lookupsWorld, t26, type Line, type Session } from './helpers.ts';

afterAll(cleanup, 60_000); // deadline: cleanup stops what this file started, by PID, and must not hang the run

const bytes = (o: t26.Outcome): string => JSON.stringify(o.reply.result ?? o.reply.error);

async function alone(s: Session, args: Line): Promise<t26.Outcome> {
  const { reply, ms } = await s.server.request('tools/call', { name: 'deep_kinds', arguments: args }, CALL_MS); // deadline: bounds one lookup, the first of which checks the shipped packs
  return t26.outcomeOf(reply, ms);
}

async function togetherFailures(s: Session): Promise<{ failures: string[]; seen: string[] }> {
  const args = LOOKUPS.map((l) => argsFor(s.tools, 'deep_kinds', l.args));
  const once: string[] = [];
  for (const [i, l] of LOOKUPS.entries()) {
    const o = await alone(s, args[i]!);
    const p = answerProblem(l, o);
    expect(p, `BLOCKED: on ${s.label}'s deep mcp, deep_kinds ${l.form} sent alone answers`).toBeUndefined();
    once.push(bytes(o));
  }
  const again: string[] = [];
  for (const a of args) again.push(bytes(await alone(s, a)));
  expect(again.map((b, i) => (b === once[i] ? 'same' : `${LOOKUPS[i]!.form} differs`)), `BLOCKED: on ${s.label}'s deep mcp each lookup sent alone twice gives the same bytes`).toEqual(LOOKUPS.map(() => 'same'));

  let waitEnded = Infinity;
  const wait = s.server.request('tools/call', { name: 'deep_wait', arguments: { ask: s.ask } }, CALL_MS).then((x) => { waitEnded = performance.now(); return x; }); // deadline: bounds the held wait, which the hub ends itself
  const ids = LOOKUPS.map((l) => t26.nextId(`together-${s.label}-${l.form}`));
  const answered: number[] = [];
  const replies = await Promise.all(LOOKUPS.map((_, i) => s.server.request('tools/call', { name: 'deep_kinds', arguments: args[i]! }, CALL_MS, ids[i]).then((x) => { answered[i] = performance.now(); return t26.outcomeOf(x.reply, x.ms); }))); // deadline: bounds each lookup sent together
  const waited = await wait;
  const waitOutcome = t26.outcomeOf(waited.reply, waited.ms);
  expect(waitOutcome.isError, `BLOCKED: deep_wait on ${s.ask} is held, not refused: ${brief(waited.reply, 600)}`).toBe(false);
  expect(waited.ms, `BLOCKED: deep_wait on ${s.ask} was held at least 5 s, so the lookups were sent while it was held: ${brief(waited.reply, 600)}`).toBeGreaterThanOrEqual(5000);

  const failures: string[] = [];
  for (const [i, l] of LOOKUPS.entries()) {
    const got = bytes(replies[i]!);
    if (!(answered[i]! < waitEnded)) failures.push(`request ${ids[i]} (deep_kinds ${l.form}) answered only after the wait ended`);
    if (got !== once[i]) {
      const other = once.findIndex((b, j) => j !== i && b === got);
      failures.push(other >= 0
        ? `request ${ids[i]} (deep_kinds ${l.form}) was answered with the reply of request ${ids[other]} (deep_kinds ${LOOKUPS[other]!.form})`
        : `request ${ids[i]} (deep_kinds ${l.form}) answered other bytes than alone: ${got.slice(0, 300)}, alone ${once[i]!.slice(0, 300)}`);
    }
  }
  return { failures, seen: [`deep_wait ${brief(waitOutcome.value, 200)}`, ...LOOKUPS.map((l, i) => `${ids[i]} ${l.form}: ${bytes(replies[i]!).slice(0, 160)}`)] };
}

describe('lookups sent together answer as they would alone', () => {
  it(`#3525.92738dfb with a deep_wait held, four deep_kinds lookups sent together each answer before the wait ends with the bytes each gives alone; a planted server that answers one with another's reply fails, naming both request IDs`, async () => {
    const w = await lookupsWorld([{ label: 'agent' }, { label: 'swapped', planted: true }]);
    const agent = w.sessions.get('agent')!;
    expect(listedReadOnly(agent.tools, 'deep_kinds'), `deep mcp lists deep_kinds read-only, so a client sends the four lookups side by side (listed: ${brief(agent.tools.find((t) => t.name === 'deep_kinds')?.annotations)})`).toBe(true);

    const real = await togetherFailures(agent);
    expect(real.failures, `each lookup sent together answers before the wait ends, as it answers alone (${real.seen.join(' | ')})`).toEqual([]);

    const swapped = await togetherFailures(w.sessions.get('swapped')!);
    const named = swapped.failures.filter((f) => {
      const m = /^request (\S+) \(deep_kinds \w+\) was answered with the reply of request (\S+) \(deep_kinds \w+\)$/.exec(f);
      return m !== null && m[1] !== m[2];
    });
    expect(named, `the same check fails the planted server that answers one lookup with another's reply, naming both request IDs: ${swapped.failures.join(' | ') || swapped.seen.join(' | ')}`).not.toEqual([]);
  }, TEST_MS);
});
