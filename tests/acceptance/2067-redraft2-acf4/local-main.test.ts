import { afterEach, describe, it } from 'vitest';
import { AC4, HARMLESS, RELEASE_SPEC, checkRuns, cleanup, git, must, said, settle, taskVerdicts, lastPos } from './helpers.ts';
import { claimOnPr, parentsOf, preflightEnded } from './scenarios.ts';

afterEach(cleanup, 60_000);

describe(`${AC4} a repo with a local main runs its release checks as before`, () => {
  it(`${AC4} item 34: preflight runs once for the head, on the fixed merge of the head with local main`, async () => {
    const p = await claimOnPr(34, { spec: RELEASE_SPEC, mainLine: 'local-main', mainAhead: HARMLESS, legacy: false });
    const { runs, seen } = await preflightEnded(p, 'passed');
    const passed = runs.find((r) => r.finished?.data.outcome === 'passed');
    must(passed !== undefined, `the PR's claim runs preflight on its merge with main, where it passes: preflight's runs ${runs.map((r) => said(r.finished ?? r.started)).join('; ') || 'none'}; ${seen}`);
    const commit = String(passed.started.data.commit);
    must(JSON.stringify(parentsOf(p.w, commit)) === JSON.stringify([p.head, p.w.main]), `preflight runs on the PR's head ${p.head} merged with main ${p.w.main}, head first: its commit ${commit} has parents ${parentsOf(p.w, commit).join(' ')}`);
    const tree = git(p.w.tmp, p.w.repo, ['merge-tree', '--write-tree', '--no-messages', p.head, p.w.main]).split('\n')[0];
    must(git(p.w.tmp, p.w.repo, ['rev-parse', `${commit}^{tree}`]) === tree, `the merged commit holds the merge of the head with main, tree ${tree}`);
    must(git(p.w.tmp, p.w.repo, ['log', '-1', '--format=%at %ct', commit]) === '0 0', `the merged commit has the fixed date, so the same head and main give the same commit: ${git(p.w.tmp, p.w.repo, ['log', '-1', '--format=%ai %ci', commit])}`);
    const again = await lastPos(p.hub);
    await p.s.typed('Anything left before review?');
    await p.s.stop('Nothing else changed; the pull request is open.');
    const events = await settle(p.hub, (all) => taskVerdicts(all, p.ref, again).length > 0, 90_000);
    const all = checkRuns(events, 'preflight', p.since);
    must(all.length === 1, `preflight runs once for the head ${p.head}, its claims since the PR on it reusing that run: ${all.map((r) => said(r.started)).join('; ')}`);
  }, 420_000);
});
