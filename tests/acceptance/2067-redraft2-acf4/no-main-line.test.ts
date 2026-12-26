import { afterEach, describe, it } from 'vitest';
import { AC2, HARMLESS, RELEASE_SPEC, cleanup, must } from './helpers.ts';
import { blockedOnPr, claimOnPr, closesCall } from './scenarios.ts';

afterEach(cleanup, 60_000);

describe(`${AC2} a repo where no main line resolves blocks its release checks`, () => {
  it(`${AC2} item 32: with no local main or master and no remote head, Closes is refused naming no main line found, and the claim is BLOCKED naming it`, async () => {
    const p = await claimOnPr(32, { spec: RELEASE_SPEC, mainLine: 'none', mainAhead: HARMLESS, legacy: false });
    must(!p.closes.allowed, `\`${closesCall(p, 32)}\` must be refused while no main line is found for the release checks; it was allowed`);
    must(/no main line found/i.test(p.closes.reason), `the refusal of Closes names that no main line was found: ${p.closes.reason.slice(0, 600)}`);
    await blockedOnPr(p, /no main line found/i);
  }, 420_000);
});
