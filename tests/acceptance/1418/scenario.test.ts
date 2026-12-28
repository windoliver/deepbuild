import { describe, expect, it } from 'vitest';
import { AC, TEST_MS, alphaCreate, atSeconds, brief, carriesRetryAfter, codesOf, issuesOf, outcomes, scenarioWithQuota, t96, useEvidence, type JsonObject } from './helpers.ts';

const evidence = useEvidence();

const play = (quota: JsonObject, calls: JsonObject[]): JsonObject[] => t96.show(scenarioWithQuota(evidence(), quota, calls)).replies;

const overQuotaAt = (reply: JsonObject, path: string, what: string): void => {
  expect(reply['outcome'], `${what} is refused: ${brief(reply)}`).toBe('refused');
  expect(codesOf(reply), `${what} is refused over_quota alone: ${brief(reply)}`).toEqual(['over_quota']);
  expect(issuesOf(reply).map((i) => i['path']), `${what}'s over_quota names the ${path} cap: ${brief(reply)}`).toEqual([path]);
};

describe(`${AC.noWait} an over_quota for items or documents names no wait`, () => {
  it(`${AC.noWait} a writer whose quota caps its items at 1 (and its patches a second at 100) is refused its second item over_quota, with no retry_after_ms on the refusal or its issue`, () => {
    const replies = play({ items: 1, patches_per_s: 100 }, [alphaCreate(1, atSeconds(0)), alphaCreate(2, atSeconds(0.5))]);
    expect(replies[0]!['outcome'], `the first item is applied: ${brief(replies[0])}`).toBe('applied');
    overQuotaAt(replies[1]!, 'items', 'the second item');
    expect(carriesRetryAfter(replies[1]!), `the items refusal carries no retry_after_ms: ${brief(replies[1])}`).toBe(false);
  }, TEST_MS);

  it(`${AC.noWait} a writer whose quota caps its shared documents at 0 (and its patches a second at 100) is refused over_quota, with no retry_after_ms on the refusal or its issue`, () => {
    const replies = play({ docs: 0, patches_per_s: 100 }, [alphaCreate(1, atSeconds(0))]);
    overQuotaAt(replies[0]!, 'doc', 'the patch to a document beyond the cap');
    expect(carriesRetryAfter(replies[0]!), `the documents refusal carries no retry_after_ms: ${brief(replies[0])}`).toBe(false);
  }, TEST_MS);
});

describe(`${AC.asBefore} a scenario that sets its own quota behaves as before`, () => {
  it(`${AC.asBefore} with patches_per_s 3, patches at 0, 0.1, 0.2, 0.3 and 0.4 s and one at 1.25 s are applied, applied, applied, refused over_quota, refused over_quota and applied`, () => {
    const replies = play({ patches_per_s: 3 }, [0, 0.1, 0.2, 0.3, 0.4, 1.25].map((s, i) => alphaCreate(i + 1, atSeconds(s))));
    expect(outcomes(replies), `the outcomes: ${brief(replies, 2400)}`).toEqual(['applied', 'applied', 'applied', 'refused', 'refused', 'applied']);
    for (const i of [3, 4]) overQuotaAt(replies[i]!, 'patch', `the patch at ${[0.3, 0.4][i - 3]} s`);
    expect(replies.filter((r) => r['outcome'] === 'applied').map((r) => r['rev']), 'the applied patches make revisions 1 to 4').toEqual([1, 2, 3, 4]);
  }, TEST_MS);

  it(`${AC.asBefore} with items 2, a third item is refused over_quota after two are applied`, () => {
    const replies = play({ items: 2 }, [0, 0.5, 1].map((s, i) => alphaCreate(i + 1, atSeconds(s))));
    expect(outcomes(replies), `the outcomes: ${brief(replies, 2400)}`).toEqual(['applied', 'applied', 'refused']);
    overQuotaAt(replies[2]!, 'items', 'the third item');
  }, TEST_MS);

  it(`${AC.asBefore} with docs 1 the writer's patch to the one shared document is applied, and with docs 0 it is refused over_quota`, () => {
    expect(outcomes(play({ docs: 1 }, [alphaCreate(1, atSeconds(0))])), 'docs 1: the patch is applied').toEqual(['applied']);
    overQuotaAt(play({ docs: 0 }, [alphaCreate(1, atSeconds(0))])[0]!, 'doc', 'docs 0: the patch');
  }, TEST_MS);

  it(`${AC.asBefore} with msg_bytes 64 a patch larger than 64 bytes is refused too_large, and with msg_bytes 100000 it is applied`, () => {
    const small = play({ msg_bytes: 64 }, [alphaCreate(1, atSeconds(0))]);
    expect(small[0]!['outcome'], `msg_bytes 64: refused: ${brief(small[0])}`).toBe('refused');
    expect(codesOf(small[0]!), `msg_bytes 64: refused too_large alone: ${brief(small[0])}`).toEqual(['too_large']);
    expect(outcomes(play({ msg_bytes: 100_000 }, [alphaCreate(1, atSeconds(0))])), 'msg_bytes 100000: the patch is applied').toEqual(['applied']);
  }, TEST_MS);
});
