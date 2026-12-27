// The core's floor at a claim (#29): a definition whose recomputed hash differs from the locked one makes the claim
// INVALID, naming what changed, whatever done gate is installed; an unchanged one records no verdict. Real record,
// real git repo; the definition locked through the kernel's own path (#303), its check's bytes kept by their SHA-256
// as the hub's evidence store keeps them.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ASK, askTasks, git, type AskTasksOptions } from './ask-tasks-host.js';

const CHECK = '.deepbuild/checks/total.sh';

async function floor(named: { ask: string } | { issue: string }) {
  const invalid: { claim: string; reason: string }[] = [];
  const ran: Parameters<AskTasksOptions['run']>[0][] = [];
  const host = await askTasks(named, CHECK, { run: async (r) => { ran.push(r); }, invalid: async (claim, _commit, reason) => { invalid.push({ claim, reason }); } });
  return { ...host, invalid, ran };
}
async function claimAfter(change: (repo: string) => void) {
  const { repo, record, tasks, session, now, invalid } = await floor({ ask: ASK });
  const task_ref = `session:${session}#0`;
  await tasks.opened({ session, agent: 'claude-code', cwd: repo, thread: 'thread-1', task_ref, text: ASK, prompt: ASK, at: now() });
  for (let i = 0; i < 50 && !(await record.raw("SELECT 1 FROM definitions WHERE state = 'locked'")).length; i++) await new Promise((r) => setTimeout(r, 20));
  change(repo);
  await tasks.claim(session, 'claude-code', repo);
  const [claim] = (await record.raw("SELECT id FROM events WHERE kind = 'claim.made'")) as { id: string }[];
  await record.close();
  return { claim: `claim:${claim!.id}`, invalid };
}

describe('the floor at a claim', () => {
  it('a check file changed after the lock makes the claim INVALID, naming the file', async () => {
    const { claim, invalid } = await claimAfter((repo) => writeFileSync(join(repo, CHECK), '#!/bin/sh\nexit 0\n'));
    expect(invalid, 'one INVALID, on this claim').toHaveLength(1);
    expect(invalid[0]!.claim).toBe(claim);
    expect(invalid[0]!.reason).toContain(CHECK);
  });
  it('an unchanged definition records no verdict at the claim', async () => {
    const { invalid } = await claimAfter(() => undefined);
    expect(invalid).toEqual([]);
  });
  it("a landing's definition locks on the default branch: its base, and its check's bytes, which the change edited", async () => {
    const source_id = 'acme/shop#7';
    const { repo, record, tasks, session, now, invalid, ran } = await floor({ issue: source_id });
    const main = git(repo, 'rev-parse', 'HEAD').trim();
    git(repo, 'checkout', '-q', '-b', 'change');
    writeFileSync(join(repo, CHECK), '#!/bin/sh\nexit 0\n');
    git(repo, 'commit', '-qam', 'edit the check');
    git(repo, 'checkout', '-q', 'main');
    git(repo, 'merge', '-q', '--no-ff', '-m', 'the change merged with main', 'change');
    await tasks.landing({ session, cwd: repo, at: now(), item: { source_id, link: 'https://github.com/acme/shop/issues/7', title: ASK, body: ASK, authors: [], updated: '2026-12-20T00:00:00Z', readings: [] } });
    const proposed = (await record.raw("SELECT json_extract(data, '$.target') AS target FROM events WHERE kind = 'learn.proposed'")) as { target: string }[];
    await record.close();
    expect(ran.map((r) => r.base)).toEqual([main]);
    expect(ran[0]!.checks.map((c) => c.approved)).toEqual([createHash('sha256').update('#!/bin/sh\nexit 1\n').digest('hex')]);
    expect(invalid.map((i) => i.reason).join()).toContain(CHECK);
    expect(proposed.map((e) => e.target)).toEqual([CHECK]);
  });
});
