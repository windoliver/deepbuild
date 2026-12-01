import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Numbers, numbersLines } from '../src/numbers.js';

const repo = (path: string): string => readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), 'utf8');
const CRASH = '6d1f0c2e-8a47-4b8e-9d55-2f3a7c1e0b64';
const LOCAL = '4b7e2d90-1c3a-4f6e-8a21-0d9c5e7f3b18';
const API = 'c0ffee00-1111-4222-8333-444455556666';
const OWN_ROUTE = { ANTHROPIC_AUTH_TOKEN: false, CLAUDE_CODE_USE_BEDROCK: false, CLAUDE_CODE_USE_VERTEX: false, ANTHROPIC_BASE_URL: false };
const sessions = [
  { session: CRASH, text: repo('tests/acceptance/2006/fixtures/claude-code/2.1.308/crash-mid-turn/transcript.jsonl'), route: OWN_ROUTE, billing: { ANTHROPIC_API_KEY: false } },
  { session: LOCAL, text: repo('tests/acceptance/2006/fixtures/claude-code/2.1.308/local-listener/transcript.jsonl'), route: { ...OWN_ROUTE, ANTHROPIC_BASE_URL: true }, billing: { ANTHROPIC_API_KEY: false } },
  { session: API, text: repo('adapters/corpus/claude-code/2.1.299/subagent/transcript.jsonl'), route: OWN_ROUTE, billing: { ANTHROPIC_API_KEY: true } },
].map((s) => ({ ...s, sha: createHash('sha256').update(s.text).digest('hex') }));

function readout(): Promise<string[]> {
  let pos = 0;
  const event = (kind: string, session: string, data: Record<string, unknown>) => ({ id: `e${++pos}`, kind, v: 1, ts: pos, session_id: session, subject: null, data: JSON.stringify(data), log_pos: pos });
  const events = sessions.flatMap((s) => [
    event('session.start', s.session, { agent: 'claude-code', worktree: '~/work', branch: null, thread: s.session, loads: [], route: s.route, billing: s.billing }),
    event('user.ask', s.session, { text: 'go', from: 'person', tasks: ['task:2006'] }),
  ]);
  const projected = sessions.map((s) => ({ id: s.session.replace(/-/g, ''), agent: 'claude-code', transcript: s.sha }));
  const numbers = new Numbers({
    raw: async (query: string) => (query.includes('FROM sessions') ? projected : query.includes('log_pos > 0 ') ? events : []),
    now: () => pos,
    root: '/nonexistent',
    held: () => undefined,
    evidence: async (sha: string) => { const s = sessions.find((x) => x.sha === sha); return s ? Buffer.from(s.text) : null; },
  } as never);
  return numbers.read().then(({ rows }) => numbersLines(rows.filter((r) => r.subject === 'task:2006')));
}

describe('deep numbers shows each task\'s tokens from its transcripts (#2006)', () => {
  it('the task\'s total is exact and says one turn wasn\'t captured, and the crashed session\'s row reads not captured, never 0', async () => {
    const lines = await readout();
    const total = lines.find((l) => l.startsWith('tokens.task task:2006:'));
    expect(total, lines.join('\n')).toBeDefined();
    expect(total).toContain('exact; 1 turn not captured');
    expect(total).toContain('incomplete');
    expect(total).toContain(`${CRASH} · plan · 4 in · 94 out · 8,293 cache write · 61,323 cache read, exact · 1 turn not captured`);
  });

  it('the session on ANTHROPIC_BASE_URL shows its tokens on the task marked not on a plan', async () => {
    const total = (await readout()).find((l) => l.startsWith('tokens.task task:2006:'))!;
    expect(total).toContain(`${LOCAL} · not recorded · 1,200 in · 310 out · 0 cache write · 0 cache read, exact · not on a plan`);
  });

  it('the window share reads not read yet, never 0, until the account\'s windows are read', async () => {
    const share = (await readout()).find((l) => l.startsWith('share.task task:2006:'));
    expect(share).toMatch(/^share\.task task:2006: not read yet /);
  });

  it('the plan\'s estimate and the API key\'s charge are separate lines, each naming its channel', async () => {
    const money = (await readout()).filter((l) => l.startsWith('money.task task:2006:'));
    expect(money).toHaveLength(3);
    expect(money.find((l) => l.includes('"channel":"plan"'))).toMatch(/plan: at least \$[0-9.]+ at API prices, an estimate, not a charge/);
    expect(money.find((l) => l.includes('"channel":"API key"'))).toMatch(/API key: \$0\.0032 charged, at list prices/);
    expect(money.find((l) => l.includes('"channel":"not recorded"'))).toBeDefined();
  });
});
