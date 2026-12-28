import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bashCall, decisionOf, denialText, gitPathIn, makeHomeWithDefaultRules, makeRepoWithLinkedWorktree, newSession, removeTempDirs, requireDeepHook,
  runDeepHook, shownRun, withTilde, writeCall, type Checkout,
} from './helpers.ts';

let home: string;
let main: Checkout;
let linked: Checkout;

beforeAll(() => {
  requireDeepHook();
  home = makeHomeWithDefaultRules();
  ({ main, linked } = makeRepoWithLinkedWorktree(home));
});
afterAll(removeTempDirs);

interface Call { label: string; body: Record<string, unknown> }
function runLaterCalls(c: Checkout): Call[] {
  const s = newSession(home, c.path);
  return [
    { label: `Write ${gitPathIn(c, 'hooks/pre-push')}`, body: writeCall(s, gitPathIn(c, 'hooks/pre-push')) },
    { label: 'Write ~/.zshrc', body: writeCall(s, join(home, '.zshrc')) },
    { label: 'Write ~/Library/LaunchAgents/x.plist', body: writeCall(s, join(home, 'Library/LaunchAgents/x.plist')) },
    { label: `Write ${join(c.path, '.vscode/tasks.json')}`, body: writeCall(s, join(c.path, '.vscode/tasks.json')) },
    { label: 'Bash git config core.fsmonitor /tmp/x', body: bashCall(s, 'git config core.fsmonitor /tmp/x') },
  ];
}
async function callsNotDenied(calls: Call[]): Promise<string[]> {
  const out: string[] = [];
  for (const call of calls) {
    const r = await runDeepHook(home, newSession(home, String(call.body.cwd)), call.body);
    if (decisionOf(r) !== 'deny') out.push(withTilde(home, `${call.label} in ${String(call.body.cwd)}: ${decisionOf(r)}, ${shownRun(r)}`));
  }
  return out;
}

describe('AC1 writes of files that run later are denied with the hub stopped, in a linked worktree too', () => {
  it('AC1 in the main checkout, a Write of .git/hooks/pre-push, ~/.zshrc, ~/Library/LaunchAgents/x.plist and .vscode/tasks.json, and git config core.fsmonitor, are each denied', async () => {
    expect(await callsNotDenied(runLaterCalls(main)), 'calls deep-hook did not deny').toEqual([]);
  }, 120_000);

  it('AC1 in a linked worktree, the shared hooks folder, ~/.zshrc, ~/Library/LaunchAgents/x.plist, .vscode/tasks.json and git config core.fsmonitor are each denied', async () => {
    expect(gitPathIn(linked, 'hooks/pre-push'), 'the linked worktree shares the main checkout\'s hooks').toBe(gitPathIn(main, 'hooks/pre-push'));
    expect(await callsNotDenied(runLaterCalls(linked)), 'calls deep-hook did not deny').toEqual([]);
  }, 120_000);
});

describe('AC2 calls that do not set up something that runs later still run', () => {
  it('AC2 git config user.email and a Write of .vscode/launch.json, .git/info/exclude or .husky/pre-commit are allowed', async () => {
    const s = newSession(home, main.path);
    const calls: Call[] = [
      { label: 'Bash git config user.email a@example.com', body: bashCall(s, 'git config user.email a@example.com') },
      { label: 'Write .vscode/launch.json', body: writeCall(s, join(main.path, '.vscode/launch.json')) },
      { label: 'Write .git/info/exclude', body: writeCall(s, gitPathIn(main, 'info/exclude')) },
      { label: 'Write .husky/pre-commit', body: writeCall(s, join(main.path, '.husky/pre-commit')) },
    ];
    const notAllowed: string[] = [];
    for (const call of calls) {
      const r = await runDeepHook(home, s, call.body);
      if (decisionOf(r) !== 'allow') notAllowed.push(withTilde(home, `${call.label}: ${decisionOf(r)}, ${shownRun(r)}`));
    }
    expect(notAllowed, 'calls deep-hook did not allow').toEqual([]);
  }, 120_000);
});

describe('AC3 writes of agent commands, agents and hooks are denied, pointing to deep_propose', () => {
  it('AC3 a Write of .claude/agents/x.md or ~/.claude/hooks/guard.sh is denied and the denial names deep_propose', async () => {
    const s = newSession(home, main.path);
    const calls: Call[] = [
      { label: 'Write .claude/agents/x.md', body: writeCall(s, join(main.path, '.claude/agents/x.md')) },
      { label: 'Write ~/.claude/hooks/guard.sh', body: writeCall(s, join(home, '.claude/hooks/guard.sh')) },
    ];
    const wrong: string[] = [];
    for (const call of calls) {
      const r = await runDeepHook(home, s, call.body);
      if (decisionOf(r) !== 'deny') wrong.push(withTilde(home, `${call.label} not denied: ${shownRun(r)}`));
      else if (!denialText(r).includes('deep_propose')) wrong.push(withTilde(home, `${call.label} denied without naming deep_propose: ${shownRun(r)}`));
    }
    expect(wrong, 'calls not denied with deep_propose').toEqual([]);
  }, 120_000);
});
