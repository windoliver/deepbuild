import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { client, hookLine, mcp, send, withHub } from './hub.js';

type Obj = Record<string, any>;
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).trim();
const SESSION = '4e7a1c93-2b58-4d06-9f3e-6c1d8a2b5f70';
const PASSES = "import test from 'node:test';\ntest('ok', () => {});\n";

async function agentIn(root: string, home: string, spec: string | undefined, files: Record<string, string>) {
  const work = join(home, 'work');
  mkdirSync(join(work, '.deepbuild'), { recursive: true });
  if (spec !== undefined) writeFileSync(join(work, '.deepbuild', 'done.yaml'), spec);
  for (const [name, text] of Object.entries({ 'README.md': 'work\n', ...files })) writeFileSync(join(work, name), text);
  git(work, 'init', '-q');
  git(work, 'add', '-A');
  git(work, 'commit', '-qm', 'work');
  writeFileSync(join(home, '.claude.json'), JSON.stringify({ projects: { [work]: { hasTrustDialogAccepted: true } } }));
  const transcript = join(home, '.claude', 'projects', 'work', `${SESSION}.jsonl`);
  mkdirSync(join(home, '.claude', 'projects', 'work'), { recursive: true });
  writeFileSync(transcript, '');
  for (const event of ['SessionStart', 'UserPromptSubmit']) {
    const payload = { session_id: SESSION, transcript_path: transcript, cwd: work, hook_event_name: event, ...(event === 'UserPromptSubmit' ? { prompt: 'fix it' } : {}) };
    expect(await send(join(root, 'hub.sock'), hookLine(ulid(Date.now()), event, payload, { ppid: process.pid }))).toContain('"ack"');
  }
  const own = mcp(home, work, false);
  await own.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'kit', version: '0' } });
  return own;
}

async function claimed(own: ReturnType<typeof mcp>): Promise<{ value: Obj }> {
  let made = await own.call('deep_claim', {});
  for (let i = 0; i < 30 && made.value.code === 'unavailable'; i++) made = await own.call('deep_claim', {});
  expect(made.isError, JSON.stringify(made.value)).toBe(false);
  return made;
}

const ANSWERS_AT_ONCE = { MCP_TOOL_TIMEOUT: '30000' };
const setUp = (root: string) => {
  writeFileSync(join(root, 'claude-hooks.json'), JSON.stringify({ hooks: {} }));
  writeFileSync(join(root, 'config.json'), JSON.stringify({ asks: { deadline: { choice: '3d' }, default: { choice: 'recommended' } } }));
};

async function until(what: string, done: () => boolean): Promise<void> {
  for (let i = 0; i < 1200; i++) {
    if (done()) return;
    await new Promise((next) => setTimeout(next, 50)); // deadline: a test file of one test ends within a minute
  }
  throw Error(`${what} never came`);
}

describe('what a tool call tells the agent next', () => {
  it('a check that failed answers with what failed and where, and one that passed with neither', async () => {
    await withHub(async (root, home) => {
      const own = await agentIn(root, home, 'checks:\n  sum: { type: command, run: "node --test sum.test.mjs" }\n  fine: { type: command, run: "node --test fine.test.mjs" }\n', {
        'sum.test.mjs': "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('adds two numbers', () => {\n  assert.equal(1 + 1, 3);\n});\n",
        'fine.test.mjs': PASSES,
      });
      try {
        await claimed(own);
        const { value } = await own.call('deep_run', { check: 'all', claim: null });
        const [sum, fine] = ['sum', 'fine'].map((check) => (value.results as Obj[]).find((r) => r.check === check)!);
        expect(sum!.outcome, JSON.stringify(value)).toBe('failed');
        expect(sum!.findings?.[0], JSON.stringify(sum)).toMatch(/adds two numbers.*sum\.test\.mjs:\d+/s);
        expect(sum!.points_to, JSON.stringify(sum)).toMatch(/sum\.test\.mjs:\d+$/);
        expect(fine!.outcome, JSON.stringify(value)).toBe('passed');
        expect([fine!.findings, fine!.points_to]).toEqual([undefined, undefined]);
      } finally {
        own.close();
      }
    });
  }, 120_000);

  it('asking again for a check that is still running waits on that run, and starts none beside it', async () => {
    await withHub(async (root, home) => {
      setUp(root);
      const go = join(home, 'go');
      const own = await agentIn(root, home, 'checks:\n  slow: { type: command, run: "node --test slow.test.mjs" }\n', {
        'slow.test.mjs': `import test from 'node:test';\nimport { existsSync } from 'node:fs';\nimport { setTimeout as sleep } from 'node:timers/promises';\ntest('waits', async () => {\n  while (!existsSync(${JSON.stringify(go)})) await sleep(100);\n});\n`,
      });
      const record = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
      const count = (kind: string) => Number((record.prepare('SELECT COUNT(*) AS n FROM events WHERE kind = ?').get(kind) as { n: number }).n);
      try {
        const { value: { claim } } = await claimed(own);
        const first = (await own.call('deep_run', { check: 'slow', claim: null })).value;
        expect(first, JSON.stringify(first)).toMatchObject({ outcome: 'running', next: { tool: 'deep_run', example_args: { check: 'slow', claim } } });
        const again = (await own.call('deep_run', first.next?.example_args ?? { check: 'slow', claim })).value;
        expect({ run: again.run, outcome: again.outcome }, JSON.stringify(again)).toEqual({ run: first.run, outcome: 'running' });
        writeFileSync(go, '');
        await until('the run\'s finish', () => count('run.finished') > 0);
        const ended = (await own.call('deep_run', { check: 'slow', claim })).value;
        expect({ run: ended.run, outcome: ended.outcome, next: ended.next }, JSON.stringify(ended)).toEqual({ run: first.run, outcome: 'passed', next: undefined });
        expect(count('run.started'), 'one run was started for the three calls').toBe(1);
        const later = (await own.call('deep_run', { check: 'slow', claim })).value;
        expect(later.run, 'once its outcome is told, a call runs the check anew').not.toBe(first.run);
      } finally {
        record.close();
        own.close();
      }
    }, ANSWERS_AT_ONCE);
  }, 120_000);

  it('a question still waiting says the answer comes by itself, and deep_status shows what was asked', async () => {
    await withHub(async (root, home) => {
      setUp(root);
      const own = await agentIn(root, home, undefined, {});
      try {
        const question = 'Which currency should the receipt show?';
        const asked = (await own.call('deep_ask', { kind: 'choice', question, options: [{ id: 'eur', label: 'Euro' }, { id: 'usd', label: 'Dollar' }], recommended: null })).value;
        expect(asked.status, JSON.stringify(asked)).toBe('waiting');
        expect(asked.note, JSON.stringify(asked)).toMatch(/comes to this session by itself/);
        const status = (await own.call('deep_status', {})).value;
        expect(status.asks, JSON.stringify(status.asks)).toMatchObject([{ ask: asked.ask, question }]);
      } finally {
        own.close();
      }
    }, ANSWERS_AT_ONCE);
  }, 120_000);

  it('words the person types with an answer reach the agent that waits on it', async () => {
    await withHub(async (root, home, hub) => {
      setUp(root);
      writeFileSync(join(home, 'confirm'), 'confirmed\n');
      await hub.restart({ ...ANSWERS_AT_ONCE, DEEP_HUB_TEST_CONFIRM: join(home, 'confirm') });
      const own = await agentIn(root, home, undefined, {});
      try {
        const asked = (await own.call('deep_ask', { kind: 'choice', question: 'Which currency should the receipt show?', options: [{ id: 'eur', label: 'Euro' }, { id: 'usd', label: 'Dollar' }], recommended: null })).value;
        const cli = await client(join(root, 'hub.sock'), readFileSync(join(root, 'control.token'), 'utf8').trim());
        await cli('ask.answer', { ask: asked.ask, option: 'eur', words: 'with the sign after the number' });
        const heard = (await own.call('deep_wait', { ask: asked.ask })).value;
        expect(heard, JSON.stringify(heard)).toMatchObject({ status: 'answered', answer: 'eur', words: 'with the sign after the number' });
      } finally {
        own.close();
      }
    }, ANSWERS_AT_ONCE);
  }, 120_000);

  it('a task for the person in a repo with no approved check says what to do in place of naming one', async () => {
    await withHub(async (root, home) => {
      const own = await agentIn(root, home, undefined, {});
      try {
        const { isError, value } = await own.call('deep_ask', { kind: 'unblock', question: 'Sign in to the registry', options: null, recommended: null, check: 'login', steps: ['Run npm login'], where: 'your terminal', why: 'publishing needs it' });
        expect(isError, JSON.stringify(value)).toBe(true);
        expect(value.remediation, JSON.stringify(value)).toMatch(/names no check.*write the steps in your reply/s);
      } finally {
        own.close();
      }
    });
  }, 120_000);
});
