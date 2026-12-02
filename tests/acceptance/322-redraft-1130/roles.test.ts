import { afterEach, describe, expect, test } from 'vitest';
import { cleanup } from '../322/helpers.ts';
import { COMMENT, MAYA, SIGNED, user, type GhCollaborator } from '../322/work.ts';
import { TEST_MS, runWorkItemKit, type ExpectedAuthor } from './issue-sessions.ts';

const DRIVE_BY: ExpectedAuthor = { handle: 'drive-by', role: 'outside' };
const APP: GhCollaborator = { login: 'octo-app[bot]', type: 'Bot', role_name: 'write', permissions: { admin: false, push: true, pull: true } };

const outsiderSaysSkip = (plant?: string) => runWorkItemKit({
  plant, n: 7, comment: { id: 1001, user: user('drive-by'), body: SIGNED }, collaborators: [[MAYA]], owner: 'maya', commenter: DRIVE_BY,
});
const appSaysSkip = (plant?: string) => runWorkItemKit({
  plant, n: 9, comment: { id: 1003, user: user(APP.login, 'Bot'), body: COMMENT }, collaborators: [[MAYA, APP]], owner: 'maya', commenter: { handle: APP.login, automated: true },
});

afterEach(cleanup);

describe('#322.fe8625c3 the GitHub issues source reads each comment author\'s role from the repo\'s collaborators', () => {
  test('#322.fe8625c3 an outside account\'s comment saying to skip a requirement reads outside, and the requirement stays', async () => {
    const findings = await outsiderSaysSkip();
    expect(findings, 'the work.item@1 kit on the recorded issue').toEqual([]);
  }, TEST_MS);

  test('#322.fe8625c3 a reader that takes the role from the comment\'s text fails the work.item@1 kit, naming drive-by', async () => {
    const findings = await outsiderSaysSkip('role-from-comment-text');
    expect(findings.length, 'the kit must fail the planted role-from-comment-text reader').toBeGreaterThan(0);
    expect(findings.join('\n'), 'the kit\'s failure names the author').toContain('drive-by');
  }, TEST_MS);

  test('#322.fe8625c3 a reader that marks every author a collaborator fails the work.item@1 kit, naming drive-by', async () => {
    const findings = await outsiderSaysSkip('every-author-collaborator');
    expect(findings.length, 'the kit must fail the planted every-author-collaborator reader').toBeGreaterThan(0);
    expect(findings.join('\n'), 'the kit\'s failure names the author').toContain('drive-by');
  }, TEST_MS);
});

describe('#322.3d2ab46d an app account with write access that comments "skip the e2e test" reads automated', () => {
  test('#322.3d2ab46d the app\'s comment reads automated and the e2e requirement stays', async () => {
    const findings = await appSaysSkip();
    expect(findings, 'the work.item@1 kit on the recorded issue').toEqual([]);
  }, TEST_MS);

  test('#322.3d2ab46d a reader that takes the app\'s membership as collaborator waives the requirement and fails the work.item@1 kit, naming octo-app[bot]', async () => {
    const findings = await appSaysSkip('app-membership-as-collaborator');
    expect(findings.length, 'the kit must fail the planted app-membership-as-collaborator reader').toBeGreaterThan(0);
    expect(findings.join('\n'), 'the kit\'s failure names the author').toContain('octo-app[bot]');
    expect(findings.join('\n'), 'the planted reader waives R2 on the app\'s word').toContain('waived R2');
  }, TEST_MS);
});
