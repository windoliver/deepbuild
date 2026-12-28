import { describe, expect, it } from 'vitest';
import { selectReruns, verdict } from '@deepbuild/verdicts';
import { checkOf, claimOf, PARENT, requirementFor, runOf } from './helpers.ts';

const SHARED = ['package-lock.json', 'Cargo.lock', 'package.json'];
const unread = checkOf('unread', { inputs: ['src/a/**'] });
const manifests = checkOf('manifests', { inputs: SHARED });

function across(path: string) {
  const carried = runOf(unread, 'passed', { commit: PARENT, reads: [] });
  const input = claimOf({
    requirements: [requirementFor('req:unread'), requirementFor('req:manifests')], checks: [unread, manifests],
    runs: [carried, runOf(manifests, 'passed', { reads: [path] })], changes: [{ from: PARENT, paths: [path] }],
  });
  return { carried, input };
}

describe('#4421.41187580 a check whose runs report no reads does not carry PASS across a changed lockfile or shared manifest', () => {
  it.each(SHARED)('#4421.41187580 selectReruns runs the check with r.reads = [] again when %s changed, though another check\'s glob covers that file', (path) => {
    const { carried, input } = across(path);
    const selected = selectReruns(input);
    expect(selected.rerun).toContain('unread');
    expect(selected.kept['unread'] ?? []).not.toContain(carried.run);
  });

  it.each(SHARED)('#4421.41187580 verdict does not count the PASS of the check with r.reads = [] from before %s changed, so neither the check nor the claim is PASS', (path) => {
    const { carried, input } = across(path);
    const v = verdict(input);
    const unreadResult = v.checks.find((c) => c.check === 'unread')!;
    expect(unreadResult.counted).not.toContain(carried.run);
    expect(unreadResult.outcome).not.toBe('PASS');
    expect(v.checks.find((c) => c.check === 'manifests')!.outcome).toBe('PASS');
    expect(v.outcome).not.toBe('PASS');
  });
});
