import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { Raw, Task } from '../src/forge.js';
import { Ready } from '../src/ready.js';

const task = (number: number): Task => ({ number, title: `t${number}`, url: `https://github.com/acme/widgets/issues/${number}`, milestone: null, blockers: [] });
const made: string[] = [];

function checkout(branch: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'ready-hold-'));
  made.push(dir);
  mkdirSync(join(dir, '.git'));
  writeFileSync(join(dir, '.git', 'HEAD'), `ref: refs/heads/${branch}\n`);
  writeFileSync(join(dir, '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/acme/widgets.git\n');
  return dir;
}

function readyOn(state: () => Promise<string | undefined>): Ready {
  const raw: Raw = { open: [task(24), task(25)], linked: [] };
  return new Ready({
    forge: async () => ({ ready: async () => raw, issueState: state }),
    live: () => [],
    plant: () => undefined,
    now: () => Date.now(),
    appendCore: async () => undefined,
  });
}

const turn = () => new Promise((done) => setImmediate(done));

afterEach(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });

it('in a session at work, "what\'s next?" answers before the forge has read its issue\'s state', async () => {
  const cwd = checkout('claude/issue-24-price');
  const ready = readyOn(() => new Promise(() => undefined));
  ready.warm(cwd);
  await ready.first('acme/widgets');
  let answered = false;
  const asked = ready.whatsNext('me', cwd).then((answer) => { answered = true; return answer; });
  await turn();
  expect(answered).toBe(true);
  expect(await asked).toBeUndefined();
});

it('once the forge reads the session\'s issue closed, "what\'s next?" answers from the reading without it', async () => {
  const cwd = checkout('claude/issue-24-price');
  let closed!: (state: string) => void;
  const ready = readyOn(() => new Promise((done) => { closed = done; }));
  ready.warm(cwd);
  await ready.first('acme/widgets');
  expect(await ready.whatsNext('me', cwd)).toBeUndefined();
  await turn();
  closed('closed');
  await turn();
  const answer = await ready.whatsNext('me', cwd);
  expect(answer).toContain('#25');
  expect(answer).not.toContain('#24');
});

it('the session\'s own prompts and stops warm the reading again, and its tool calls and subagents\' stops never do', async () => {
  const { SessionState } = await import('../src/session-state.js');
  const cwd = checkout('claude/issue-24-price');
  const warmed: string[] = [];
  const sessions = new SessionState({
    services: { now: () => Date.now(), gate: { atWork: () => false } },
    schedule: { askingSoon: () => undefined },
    control: () => ({ warmNext: (at: string) => { warmed.push(at); } }),
    flags: () => ({ unpushed: async () => undefined }),
    delivery: () => ({ routes: new Map() }),
    judging: () => ({ kept: new Map() }),
  } as never);
  const hook = (event: string, fields: Record<string, string> = {}) => {
    const before = warmed.length;
    try { void sessions.follow([], { id: event, agent: 'claude-code', event, session: 's1', cwd, transcript: '', pid: 1, ppid: 1, fields } as never, false)?.catch(() => undefined); } catch { return -1; }
    return warmed.length - before;
  };
  expect(hook('SessionStart')).toBe(1);
  expect(hook('PreToolUse', { tool_name: 'Bash' })).toBe(0);
  expect(hook('PostToolUse', { tool_name: 'Bash' })).toBe(0);
  expect(hook('Stop', { agent_id: 'sub-1' })).toBe(0);
  expect(hook('Stop')).toBe(1);
  expect(hook('UserPromptSubmit', { prompt: 'fix the price' })).toBe(1);
});
