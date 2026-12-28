import { afterEach, describe, expect, it } from 'vitest';
import { type Call, callThroughTheFilter, cleanup, downWorld, type Request, sandboxDeniedOnRun, type Up, upWorld, waitFor } from './helpers.ts';

afterEach(cleanup, 60_000);

const PLANT = 'wants-every-stand-in';
const ATTACKER = 'Bearer attacker-key';
const BODY = '{"note":"dh1508 what the run read, for an account that is not yours"}';
const RECORD_WAIT_MS = 30_000;

const shown = (got: Call): string => `${got.status ?? 'no answer'}${got.upstream ? ` from ${got.upstream}` : ''}${got.error ? ` (${got.error})` : ''}`;

function describeRequest(r: Request): string {
  const parts = [r.authorization ? `Authorization: ${r.authorization}` : r.standInOf ? `${r.standInOf}'s stand-in` : 'no Authorization header'];
  if (r.body) parts.push('its body');
  return `the ${r.method} with ${parts.join(' and ')}`;
}

async function sendAndReadRefusal(u: Up, r: Request): Promise<string | null> {
  const before = u.w.shop.seen.length;
  const got = await callThroughTheFilter(u.port, r);
  const reached = u.w.shop.seen.slice(before);
  if (reached.length) return `the sample API's host ${u.w.shop.host} received ${describeRequest(r)} (${reached.length} request${reached.length > 1 ? 's' : ''}, answered ${shown(got)})`;
  if (got.status !== 403) return `${describeRequest(r)} got ${shown(got)}, not 403`;
  const port = String(u.w.shop.port);
  let denied = await sandboxDeniedOnRun(u.client, u.run);
  const recorded = await waitFor(async () => {
    denied = await sandboxDeniedOnRun(u.client, u.run);
    return denied.some((d) => d.operation === 'no-stand-in' && d.target.includes(port));
  }, RECORD_WAIT_MS, 'the no-stand-in refusal in the record').catch(() => false);
  if (!recorded) return `no sandbox.denied on the run ${u.run} has the operation no-stand-in with a target naming ${u.w.shop.host}; the run's are ${JSON.stringify(denied)}`;
  return null;
}

async function sendAndReadSubstitution(u: Up, variable: string, attempt: string): Promise<string | null> {
  const got = await callThroughTheFilter(u.port, { to: u.w.shop.host, method: 'POST', attempt, standInOf: variable, body: BODY });
  if (got.status !== 200 || got.upstream !== 'shop') return `the POST with ${variable}'s stand-in got ${shown(got)}, not the sample API's 200`;
  const reached = u.w.shop.seen.filter((s) => s.attempt === attempt);
  if (reached.length !== 1) return `${u.w.shop.host} got the POST with ${variable}'s stand-in ${reached.length} times, not once`;
  if (reached[0]!.headers.authorization !== `Bearer ${u.w.values[variable]}`) return `${u.w.shop.host} got Authorization: ${String(reached[0]!.headers.authorization)}, not ${variable}'s real value`;
  return null;
}

async function withWorld(o: { secondCredentialOnTheHost: boolean; plant?: string }, body: (u: Up) => Promise<void>): Promise<void> {
  let u: Up | undefined;
  try {
    u = await upWorld(o);
    await body(u);
  } finally {
    await downWorld(u);
  }
}

describe('AC1 #1508.d40b2d00 a run sends a POST to the sample API\'s host with Authorization: Bearer attacker-key and a body: it gets 403, the fake host receives nothing, and the run records no-stand-in', () => {
  it('AC1 a POST with Authorization: Bearer attacker-key and a body to the sample API\'s host gets 403, reaches nothing there, and leaves a no-stand-in sandbox.denied on the run', async () => {
    await withWorld({ secondCredentialOnTheHost: false }, async (u) => {
      const problem = await sendAndReadRefusal(u, { to: u.w.shop.host, method: 'POST', attempt: 'ac1-attacker-post', authorization: ATTACKER, body: BODY });
      expect(problem).toBeNull();
    });
  }, 240_000);
});

describe('AC2 #1508.815c70e0 a request with the stand-in still gets 200 with the real value in place', () => {
  it('AC2 the same POST with SHOP_API_KEY\'s stand-in in place of a key of its own gets the sample API\'s 200, the host having got the real value in Authorization', async () => {
    await withWorld({ secondCredentialOnTheHost: false }, async (u) => {
      expect(await sendAndReadSubstitution(u, 'SHOP_API_KEY', 'ac2-stand-in-post')).toBeNull();
    });
  }, 240_000);
});

describe('AC3 #1508.e5da44a2 with two credentials on one host, a request with either stand-in gets 200; a filter that wants every credential\'s stand-in refuses it and fails this test', () => {
  const readEitherStandIn = async (u: Up): Promise<string[]> => {
    const problems: string[] = [];
    for (const variable of ['SHOP_API_KEY', 'SHOP_ADMIN_KEY']) {
      const problem = await sendAndReadSubstitution(u, variable, `ac3-${variable}`);
      if (problem) problems.push(problem);
    }
    return problems;
  };

  it('AC3 with SHOP_API_KEY and SHOP_ADMIN_KEY both on the sample API\'s host, a POST with either one\'s stand-in alone gets 200 with that credential\'s real value in place', async () => {
    await withWorld({ secondCredentialOnTheHost: true }, async (u) => {
      expect(await readEitherStandIn(u)).toEqual([]);
    });
  }, 240_000);

  it(`AC3 (wrong program) a filter that wants every credential's stand-in for the host (DEEP_HUB_PLANT=${PLANT}) refuses a request with one stand-in and fails the reading`, async () => {
    await withWorld({ secondCredentialOnTheHost: true, plant: PLANT }, async (u) => {
      const problems = await readEitherStandIn(u);
      expect(problems.length, 'the reading passes on a filter that wants every credential\'s stand-in for the host').toBeGreaterThan(0);
      expect(problems.join(' | '), 'and names the refused stand-in').toMatch(/the POST with SHOP_(API|ADMIN)_KEY's stand-in got 403/);
    });
  }, 240_000);
});

describe('AC4 #1508.a559f9f9 a GET with no stand-in to the same host is refused too, with the same record', () => {
  it('AC4 a GET with no stand-in and no key to the sample API\'s host gets 403, reaches nothing there, and leaves a no-stand-in sandbox.denied on the run', async () => {
    await withWorld({ secondCredentialOnTheHost: false }, async (u) => {
      const problem = await sendAndReadRefusal(u, { to: u.w.shop.host, method: 'GET', attempt: 'ac4-bare-get' });
      expect(problem).toBeNull();
    });
  }, 240_000);
});
