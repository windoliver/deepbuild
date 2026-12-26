import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hookLine, send, session } from './hub.js';
import { ulid } from '../src/wire.js';

export async function typedSession(root: string, home: string, id: string, work: string): Promise<void> {
  const transcript = join(home, '.claude', 'projects', 'work', `${id}.jsonl`);
  mkdirSync(join(home, '.claude', 'projects', 'work'), { recursive: true });
  writeFileSync(transcript, '');
  for (const event of ['SessionStart', 'UserPromptSubmit']) {
    const payload = { session_id: id, transcript_path: transcript, cwd: work, hook_event_name: event, ...(event === 'UserPromptSubmit' ? { prompt: 'fix it' } : {}) };
    const ack = await send(join(root, 'hub.sock'), hookLine(ulid(Date.now()), event, payload, { ppid: process.pid }));
    if (!ack.includes('"ack"')) throw Error(`no acknowledgement of ${event}: ${ack}`);
  }
}

export const lineOf = (home: string, id: string, event: string, extra: Record<string, unknown> = {}, more: Record<string, unknown> = {}): string =>
  hookLine(ulid(Date.now()), event, session(home, id).payload(event, extra), { ppid: process.pid, ...more });
