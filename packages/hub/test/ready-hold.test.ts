import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { Forge as Fixture } from '../../../tests/acceptance/3471/forge.js';
import { issueOf, twelve } from '../../../tests/acceptance/3471/helpers.js';
import { Forge } from '../src/forge.js';
import type { Raw, Task } from '../src/forge.js';
import { Ready } from '../src/ready.js';
import { SessionState } from '../src/session-state.js';

const task = (number: number): Task => ({ number, title: `t${number}`, url: `https://github.com/acme/widgets/issues/${number}`, milestone: null, blockers: [], openLinks: 0, blocking: 0 });
const made: string[] = [];

function checkout(branch: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'ready-hold-'));
  made.push(dir);
  mkdirSync(join(dir, '.git'));
  writeFileSync(join(dir, '.git', 'HEAD'), `ref: refs/heads/${branch}\n`);
  writeFileSync(join(dir, '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/acme/widgets.git\n');
  return dir;
}

function readyOn(state: () => Promise<string | undefined>, now: () => number = () => Date.now(), forged: () => void = () => undefined): Ready {
  const raw: Raw = { open: [task(24), task(25)], linked: [] };
  return new Ready({
    forge: async () => { forged(); return { ready: async () => raw, blocking: async () => [], issueState: state }; },
    live: () => [],
    plant: () => undefined,
    now,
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

it('warming makes no forge call before it returns, and reads the session\'s issue at most once in 30 s', async () => {
  const cwd = checkout('claude/issue-24-price');
  let clock = 1_000_000;
  let forges = 0;
  let reads = 0;
  const ready = readyOn(async () => { reads++; return 'open'; }, () => clock, () => { forges++; });
  ready.warm(cwd);
  expect(forges).toBe(0);
  await ready.first('acme/widgets');
  await turn();
  clock += 10_000;
  ready.warm(cwd);
  await ready.whatsNext('me', cwd);
  clock += 10_000;
  ready.warm(cwd);
  await turn();
  expect(reads).toBe(1);
  clock += 15_000;
  ready.warm(cwd);
  await turn();
  await turn();
  expect(reads).toBe(2);
});

it('a project\'s reading is asked of the forge at most once in 5 minutes, also while the forge fails', async () => {
  const cwd = checkout('claude/issue-30-search');
  let clock = 1_000_000;
  let asked = 0;
  const ready = new Ready({
    forge: async () => ({ ready: async () => { asked++; return undefined; }, blocking: async () => [], issueState: async () => 'open' }),
    live: () => [],
    plant: () => undefined,
    now: () => clock,
    appendCore: async () => undefined,
  });
  for (let minute = 0; minute < 5; minute++) {
    ready.warm(cwd);
    await ready.first('acme/widgets');
    clock += 61_000;
  }
  expect(asked).toBe(1);
  ready.warm(cwd);
  await ready.first('acme/widgets');
  expect(asked).toBe(2);
});

it('a session\'s own start, prompts and stops warm the reading, and no tool hook or subagent\'s stop does, even as a session\'s first hook', () => {
  const warmed: string[] = [];
  const sessions = new SessionState({
    services: { now: () => Date.now() },
    schedule: { askingSoon: () => undefined },
    control: () => ({ warmNext: (at: string) => { warmed.push(at); } }),
    flags: () => ({ unpushed: async () => undefined }),
  } as never);
  const hook = (session: string, event: string, fields: Record<string, string> = {}) => {
    const before = warmed.length;
    void sessions.follow([], { id: event, agent: 'claude-code', event, session, cwd: '/work/w24', transcript: '', pid: 1, ppid: 1, fields } as never, false)?.catch(() => undefined);
    return warmed.length - before;
  };
  expect(hook('restarted', 'PreToolUse', { tool_name: 'Bash' })).toBe(0);
  expect(hook('restarted', 'PostToolUse', { tool_name: 'Bash' })).toBe(0);
  expect(hook('s1', 'SessionStart')).toBe(1);
  expect(hook('s1', 'PreToolUse', { tool_name: 'Bash' })).toBe(0);
  expect(hook('s1', 'Stop', { agent_id: 'sub-1' })).toBe(0);
  expect(hook('s1', 'Stop')).toBe(1);
  expect(hook('s1', 'UserPromptSubmit', { prompt: 'fix the price' })).toBe(1);
});

it('long after the hub\'s first minute, the reading still reads the forge: an issue closed then leaves the reading and the session\'s answer', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const spec = twelve();
  const fixture = await Fixture.start(spec);
  try {
    const cwd = checkout('claude/issue-24-price');
    const ready = new Ready({ forge: async () => new Forge(fixture.url, undefined, 60_000), live: () => [], plant: () => undefined, now: () => Date.now(), appendCore: async () => undefined });
    ready.warm(cwd);
    expect((await ready.first('acme/widgets'))?.number).toBe(24);
    vi.setSystemTime(Date.now() + 6 * 60_000);
    issueOf(spec, 24).state = 'closed';
    ready.warm(cwd);
    await vi.waitFor(async () => expect((await ready.first('acme/widgets'))?.number).toBe(22));
    await vi.waitFor(async () => expect(await ready.whatsNext('me', cwd)).toContain('#22'));
  } finally {
    vi.useRealTimers();
    await fixture.close();
  }
});

it('the receipt\'s next issue leaves out the issue its pull request closed, and counts what that issue blocked as ready', async () => {
  const cwd = checkout('claude/issue-41-tax');
  const raw: Raw = { open: [{ ...task(41), milestone: { number: 1, title: 'MVP', due: 1 } }, { ...task(42), milestone: { number: 1, title: 'MVP', due: 1 }, blockers: [41] }], linked: [] };
  const ready = new Ready({ forge: async () => ({ ready: async () => raw, blocking: async () => [], issueState: async () => 'open' }), live: () => [], plant: () => undefined, now: () => Date.now(), appendCore: async () => undefined });
  ready.warm(cwd);
  expect((await ready.first('Acme/Widgets', [41]))?.number).toBe(42);
});

it('with no reading yet and the forge still reading, the receipt\'s next issue gives up after 5 seconds and names none', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  try {
    const never = new Ready({ forge: async () => ({ ready: () => new Promise<undefined>(() => undefined), blocking: async () => [], issueState: async () => 'open' }), live: () => [], plant: () => undefined, now: () => Date.now(), appendCore: async () => undefined });
    let named: unknown = 'not yet';
    const asked = never.first('acme/widgets').then((n) => { named = n; });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(named).toBe('not yet');
    await vi.advanceTimersByTimeAsync(1);
    await asked;
    expect(named).toBeNull();
  } finally { vi.useRealTimers(); }
});

it('a live session\'s project is read again every 5 minutes with no hook, so an issue that closed meanwhile is seen before anyone asks', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  try {
    const cwd = checkout('claude/issue-24-price');
    let reads = 0;
    let state = 'open';
    const raw: Raw = { open: [task(24), task(25)], linked: [] };
    const ready = new Ready({ forge: async () => ({ ready: async () => { reads++; return raw; }, blocking: async () => [], issueState: async () => state }), live: () => [['s1', { cwd }]], plant: () => undefined, now: () => Date.now(), appendCore: async () => undefined });
    ready.warm(cwd);
    await ready.first('acme/widgets');
    state = 'closed';
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await vi.waitFor(() => expect(reads).toBe(2));
    await vi.waitFor(async () => expect(await ready.whatsNext('me', cwd)).toContain('#25'));
  } finally { vi.useRealTimers(); }
});

it('of two ready issues in one milestone, the one the forge says blocks more is named first', async () => {
  const cwd = checkout('main');
  const m = { number: 1, title: 'MVP', due: 1 };
  const raw: Raw = { open: [{ ...task(5), milestone: m, blocking: 0 }, { ...task(6), milestone: m, blocking: 3 }], linked: [] };
  const ready = new Ready({ forge: async () => ({ ready: async () => raw, blocking: async () => [], issueState: async () => 'open' }), live: () => [], plant: () => undefined, now: () => Date.now(), appendCore: async () => undefined });
  ready.warm(cwd);
  expect((await ready.first('acme/widgets'))?.number).toBe(6);
});

it('the receipt\'s next issue counts an issue whose only open blocked-by link was the one its pull request closed as ready', async () => {
  const cwd = checkout('main');
  const m = { number: 1, title: 'MVP', due: 1 };
  const raw: Raw = { open: [{ ...task(41), milestone: m, blocking: 1 }, { ...task(42), milestone: m, openLinks: 1 }, { ...task(50), milestone: null }], linked: [] };
  const ready = new Ready({ forge: async () => ({ ready: async () => raw, blocking: async (_r: string, n: number) => (n === 41 ? [42] : []), issueState: async () => 'open' }), live: () => [], plant: () => undefined, now: () => Date.now(), appendCore: async () => undefined });
  ready.warm(cwd);
  expect((await ready.first('acme/widgets', [41]))?.number).toBe(42);
});

it('an issue both named in a Depends on list and linked as blocked counts once toward what its blocker unblocks', async () => {
  const cwd = checkout('main');
  const m = { number: 1, title: 'MVP', due: 1 };
  const raw: Raw = { open: [{ ...task(5), milestone: m, blocking: 1 }, { ...task(6), milestone: m, blocking: 2 }, { ...task(7), milestone: m, blockers: [5], openLinks: 1 }], linked: [] };
  const ready = new Ready({ forge: async () => ({ ready: async () => raw, blocking: async () => [], issueState: async () => 'open' }), live: () => [], plant: () => undefined, now: () => Date.now(), appendCore: async () => undefined });
  ready.warm(cwd);
  expect((await ready.first('acme/widgets'))?.number).toBe(6);
});

it('the receipt, asked in the forge\'s casing before any hook, leaves out an issue a session works in a checkout whose origin is cased otherwise', async () => {
  const cwd = checkout('claude/issue-41-tax');
  writeFileSync(join(cwd, '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/Acme/Widgets.git\n');
  const raw: Raw = { open: [task(41), task(43)], linked: [] };
  const ready = new Ready({ forge: async () => ({ ready: async () => raw, blocking: async () => [], issueState: async () => 'open' }), live: () => [['s1', { cwd }]], plant: () => undefined, now: () => Date.now(), appendCore: async () => undefined });
  expect((await ready.first('acme/widgets'))?.number).toBe(43);
});

it('the receipt does not free an issue twice when the reading it holds already read the closed issue gone', async () => {
  const cwd = checkout('main');
  const m = { number: 1, title: 'MVP', due: 1 };
  const raw: Raw = { open: [{ ...task(42), milestone: m, openLinks: 1, blocking: 2 }, { ...task(43), milestone: m }, { ...task(50), milestone: null }], linked: [] };
  const ready = new Ready({ forge: async () => ({ ready: async () => raw, blocking: async (_r: string, n: number) => (n === 41 ? [42] : []), issueState: async () => 'open' }), live: () => [], plant: () => undefined, now: () => Date.now(), appendCore: async () => undefined });
  ready.warm(cwd);
  expect((await ready.first('acme/widgets', [41]))?.number).toBe(43);
});
