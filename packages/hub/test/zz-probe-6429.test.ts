import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { hookLine, recorded, reply, rows, withHub } from './hub.js';
import { ulid } from '../src/wire.js';

const COPIES = Number(process.env.PROBE_COPIES ?? 6);
const OUT = process.env.PROBE_OUT!;

describe.concurrent('probe 6429: every reading of the three sessions', () => {
  for (let copy = 0; copy < COPIES; copy++) {
    it(`copy ${copy}`, async () => {
      await withHub(async (root, home) => {
        const sock = join(root, 'hub.sock');
        const send = (agent: string, session: string, transcript: string, event: string, extra: Record<string, unknown> = {}) => {
          mkdirSync(join(transcript, '..'), { recursive: true });
          appendFileSync(transcript, '');
          return reply(sock, hookLine(ulid(Date.now()), event, { session_id: session, cwd: home, transcript_path: transcript, hook_event_name: event, ...extra }, { agent, ppid: process.pid }));
        };
        const grok = join(home, '.grok', 'sessions', 'g1.jsonl');
        await send('claude-code', 'g1', grok, 'SessionStart', { source: 'startup' });
        await send('claude-code', 'g1', grok, 'UserPromptSubmit', { prompt: 'go', prompt_id: 'p1' });
        const claude = join(home, '.claude', 'projects', 'w', 'c1.jsonl');
        await send('grok', 'c1', claude, 'SessionStart', { source: 'startup' });
        await send('grok', 'c1', claude, 'UserPromptSubmit', { prompt: 'go', prompt_id: 'p1' });
        const own = join(home, '.claude', 'projects', 'w', 'o1.jsonl');
        await send('claude-code', 'o1', own, 'SessionStart', { source: 'startup' });
        await recorded(root, 'o1', 'session.start', 1);
        await recorded(root, 'g1', 'session.reading', 1);
        await recorded(root, 'c1', 'session.reading', 1);
        const all = rows<{ s: string; ts: number; id: string; log_pos: number; data: string }>(root, "SELECT session_id AS s, ts, id, log_pos, data FROM events WHERE kind = 'session.reading' ORDER BY log_pos");
        const kinds = rows<{ s: string; kind: string; n: number }>(root, 'SELECT session_id AS s, kind, count(*) AS n FROM events GROUP BY session_id, kind ORDER BY session_id, kind');
        writeFileSync(join(OUT, `probe-${process.pid}-${copy}-${Date.now()}.json`), JSON.stringify({ copy, readings: all, kinds }, null, 1).split(home).join('~HOME'));
      });
    }, 120_000);
  }
});
