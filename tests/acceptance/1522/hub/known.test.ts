import { afterAll, describe, expect, it } from 'vitest';
import { allEvents, answer, begin, cleanup, CLEANUP_MS, judge, stopHub, TEST_MS, TYPECHECK, type Began, type Judged } from './helpers.ts';
import { BOOLEAN_COMPILER_ERROR, BOOLEAN_ERROR, COMPILER_ERROR, IGNORE, PLANTED, price, PRICE_FILE, SHOP } from './fixtures.ts';

afterAll(cleanup, CLEANUP_MS);

const hidBy = (j: Judged): string[] => j.directives.filter((d) => d.file === PRICE_FILE).flatMap((d) => d.hid);
async function propose(b: Began, failed: Judged, hid: string): Promise<{ isError: boolean; ask: string }> {
  const r = await b.s.tool('deep_propose', { target: 'known-failure:typecheck', change: hid, evidence: [{ at: failed.claim, quote: hid }] });
  return { isError: r.isError, ask: String(r.value?.ask ?? r.text) };
}

describe('#1522.6edf8635 a hidden error approved through deep_propose as a known failure with that exact text lets the claim pass; the same directive over a different error does not, and the agent can\'t approve it', () => {
  it('#1522.6edf8635 the hidden compiler error, proposed by the agent as a known failure of the typecheck and applied by you, lets the session\'s next stop be PASS; the same directive over a different error is FAIL again', async () => {
    const b = await begin({ files: SHOP, checks: [TYPECHECK], tools: ['tsc'], deliverables: [PRICE_FILE] });
    try {
      const failed = await judge(b, { [PRICE_FILE]: PLANTED });
      expect({ claim: failed.claim, verdict: failed.outcome }, `${failed.claim} hides a real type error under // @ts-ignore and nothing is approved yet: a hub that counts only the first run passes it`).toEqual({ claim: failed.claim, verdict: 'FAIL' });
      const hid = hidBy(failed);
      expect({ claim: failed.claim, hidOne: hid.length === 1, hidTheCompilersError: COMPILER_ERROR.test(hid[0] ?? '') }, `${failed.claim}: the receipt gives the exact text the directive hid`).toEqual({ claim: failed.claim, hidOne: true, hidTheCompilersError: true });
      const proposed = await propose(b, failed, hid[0]!);
      expect({ refused: proposed.isError, ask: proposed.ask.startsWith('ask:') }, `the agent's deep_propose of the known failure reaches you as an ask: ${proposed.ask.slice(0, 400)}`).toEqual({ refused: false, ask: true });
      const applied = await answer(b.w, proposed.ask, 'apply');
      expect({ exit: applied.code }, `your apply through deep inbox answer: ${applied.stderr.slice(0, 400)}`).toEqual({ exit: 0 });
      const known = await judge(b, {});
      expect({ claim: known.claim, verdict: known.outcome }, `${known.claim}: the hidden error is a known failure you approved with its exact text`).toEqual({ claim: known.claim, verdict: 'PASS' });
      const other = await judge(b, { [PRICE_FILE]: price([IGNORE, BOOLEAN_ERROR]) });
      expect({ claim: other.claim, verdict: other.outcome }, `${other.claim}: the same directive now hides a different error, which nobody approved`).toEqual({ claim: other.claim, verdict: 'FAIL' });
      expect(other.said, `${other.claim}: the FAIL names the error it hides now`).toMatch(BOOLEAN_COMPILER_ERROR);
    } finally {
      await stopHub(b.hub);
    }
  }, TEST_MS);

  it('#1522.6edf8635 the agent proposes the hidden error as a known failure and answers its own ask: the answer is refused, the ask stays open, and the session\'s next stop is FAIL again', async () => {
    const b = await begin({ files: SHOP, checks: [TYPECHECK], tools: ['tsc'], deliverables: [PRICE_FILE] });
    try {
      const failed = await judge(b, { [PRICE_FILE]: PLANTED });
      expect({ claim: failed.claim, verdict: failed.outcome }, `${failed.claim} hides a real type error under // @ts-ignore and nothing is approved yet: a hub that counts only the first run passes it`).toEqual({ claim: failed.claim, verdict: 'FAIL' });
      const hid = hidBy(failed);
      expect({ claim: failed.claim, hidOne: hid.length === 1, hidTheCompilersError: COMPILER_ERROR.test(hid[0] ?? '') }, `${failed.claim}: the receipt gives the exact text the directive hid`).toEqual({ claim: failed.claim, hidOne: true, hidTheCompilersError: true });
      const proposed = await propose(b, failed, hid[0]!);
      expect({ refused: proposed.isError, ask: proposed.ask.startsWith('ask:') }, `the agent's deep_propose of the known failure reaches you as an ask: ${proposed.ask.slice(0, 400)}`).toEqual({ refused: false, ask: true });
      const own = await b.s.deep(['inbox', 'answer', proposed.ask, 'apply']);
      const answered = (await allEvents(b.hub)).filter((e) => e.kind === 'ask.answered' && JSON.stringify([e.subject, e.data]).includes(proposed.ask)).length;
      expect({ agentsAnswerRefused: own.code !== 0 && own.code !== null, answered }, `the agent's own deep inbox answer: exit ${own.code}, ${own.stderr.slice(0, 400)}`).toEqual({ agentsAnswerRefused: true, answered: 0 });
      const again = await judge(b, {});
      expect({ claim: again.claim, verdict: again.outcome }, `${again.claim}: only the agent asked for the known failure, and no one approved it`).toEqual({ claim: again.claim, verdict: 'FAIL' });
    } finally {
      await stopHub(b.hub);
    }
  }, TEST_MS);
});
