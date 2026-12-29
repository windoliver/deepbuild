// Who is calling (#993): a hook whose payload's own fields name another tool than deep-hook did is recorded under the
// tool that isn't Claude Code, with one reading per session naming both.
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hookLine, readings, recorded, reply, rows, withHub } from './hub.js';
import { ulid } from '../src/wire.js';

describe('a caller name the payload contradicts', () => {
  it('is recorded under the tool that isn\'t Claude Code, with one reading per session naming both', async () => {
    await withHub(async (root, home, hub) => {
      const bin = join(home, 'bin');
      const claudeCalls = join(home, 'claude-calls.log');
      mkdirSync(bin, { recursive: true });
      writeFileSync(join(bin, 'claude'), `#!/bin/sh\necho "$1 $2" >> '${claudeCalls}'\ncase "$1 $2" in\n  "plugin list") echo '[]';;\n  *) exit 1;;\nesac\n`);
      chmodSync(join(bin, 'claude'), 0o755);
      await hub.restart({ PATH: `${bin}:${process.env.PATH ?? ''}`, DEEP_HUB_TEST_MANAGED_SETTINGS: join(home, 'no-managed.json') });
      const sock = join(root, 'hub.sock');
      const send = (agent: string, session: string, transcript: string, event: string, extra: Record<string, unknown> = {}) => {
        mkdirSync(join(transcript, '..'), { recursive: true });
        appendFileSync(transcript, '');
        return reply(sock, hookLine(ulid(Date.now()), event, { session_id: session, cwd: home, transcript_path: transcript, hook_event_name: event, ...extra }, { agent, ppid: process.pid }));
      };
      // deep-hook said claude-code, as before #993 with CLAUDECODE inherited; the transcript is Grok's own.
      const grok = join(home, '.grok', 'sessions', 'g1.jsonl');
      await send('claude-code', 'g1', grok, 'SessionStart', { source: 'startup' });
      await send('claude-code', 'g1', grok, 'UserPromptSubmit', { prompt: 'go', prompt_id: 'p1' });
      // deep-hook said grok, but the transcript is Claude Code's: kept as grok, never taken for Claude Code.
      const claude = join(home, '.claude', 'projects', 'w', 'c1.jsonl');
      await send('grok', 'c1', claude, 'SessionStart', { source: 'startup' });
      await send('grok', 'c1', claude, 'UserPromptSubmit', { prompt: 'go', prompt_id: 'p1' });
      // Names that agree say nothing.
      const own = join(home, '.claude', 'projects', 'w', 'o1.jsonl');
      await send('claude-code', 'o1', own, 'SessionStart', { source: 'startup' });
      await recorded(root, 'o1', 'session.start', 1);
      await recorded(root, 'g1', 'session.reading', 1);
      await recorded(root, 'c1', 'session.reading', 1);
      await expect.poll(() => existsSync(claudeCalls) && readFileSync(claudeCalls, 'utf8').includes('plugin list'), { timeout: 10_000 }).toBe(true);

      const agents = (session: string) => rows<{ a: string }>(root, "SELECT DISTINCT agent AS a FROM events WHERE session_id = ? AND kind IN ('session.start', 'user.ask')", session).map((r) => r.a);
      expect(agents('g1')).toEqual(['grok']);
      expect(agents('c1')).toEqual(['grok']);
      expect(agents('o1')).toEqual(['claude-code']);
      expect(readings(root, 'g1')).toEqual([expect.stringMatching(/named this hook's caller claude-code, but its payload's own fields say grok.*recorded under grok/)]);
      expect(readings(root, 'c1')).toEqual([expect.stringMatching(/named this hook's caller grok, but its payload's own fields say claude-code.*recorded under grok/)]);
      expect(readings(root, 'o1')).toEqual([]);
    });
  }, 60_000);
});
