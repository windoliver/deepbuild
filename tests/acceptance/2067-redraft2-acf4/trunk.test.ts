import { afterEach, describe, it } from 'vitest';
import { AC1, RELEASE_SPEC, STRICT, cleanup, must, said, taskVerdicts } from './helpers.ts';
import { claimOnPr, closesCall, parentsOf, preflightEnded, verdictOf } from './scenarios.ts';

afterEach(cleanup, 60_000);

describe(`${AC1} a repo whose default branch is trunk runs its release checks on the remote's last-fetched head`, () => {
  it(`${AC1} item 31: Closes is refused naming preflight, preflight fails on the PR's head merged with origin's trunk, and the claim is FAIL on preflight`, async () => {
    const p = await claimOnPr(31, { spec: RELEASE_SPEC, mainLine: 'origin-trunk', mainAhead: STRICT, legacy: true });
    must(!p.closes.allowed, `\`${closesCall(p, 31)}\` must be refused while the release check preflight hasn't passed on the merge with trunk; it was allowed`);
    must(/preflight/.test(p.closes.reason), `the refusal of Closes names preflight: ${p.closes.reason.slice(0, 600)}`);
    const { runs, seen } = await preflightEnded(p, 'failed');
    const failed = runs.find((r) => r.finished?.data.outcome === 'failed');
    must(failed !== undefined, `the PR's claim runs preflight on its merge with trunk, where it fails: preflight's runs ${runs.map((r) => said(r.finished ?? r.started)).join('; ') || 'none'}; ${seen}`);
    const commit = String(failed.started.data.commit);
    must(JSON.stringify(parentsOf(p.w, commit)) === JSON.stringify([p.head, p.w.main]), `preflight's failing run is on the PR's head ${p.head} merged with origin's trunk ${p.w.main}: its commit ${commit} has parents ${parentsOf(p.w, commit).join(' ')}`);
    const { verdict, events } = await verdictOf(p, 'FAIL');
    must(verdict !== undefined && JSON.stringify(verdict.data).includes('preflight'), `the PR's claim is FAIL on preflight: ${taskVerdicts(events, p.ref, p.since).map(said).join('; ') || 'no verdict'}`);
  }, 420_000);
});
