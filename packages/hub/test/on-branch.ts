import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openRecord } from '@deepbuild/record';
import { expect } from 'vitest';
import { cleanRuns } from '../../../tests/acceptance/907/helpers.ts';
import { ulid } from '../src/wire.js';
import { approveChecks } from './approve-checks.js';
import { hookLine, mcp, reply, send, sendAndHangUp, waiter, withHub } from './hub.js';

type Obj = Record<string, any>;
const SESSION = '5b8f2d04-3c69-4e17-8a4f-7d2e9b3c6a81';
export const RIGHT = 'export const total = (count, price) => count * price;\n';
export const WRONG = 'export const total = (count, price) => count + price;\n';
const CHECK = "import { total } from './price.mjs';\nif (total(2, 9) !== 18) {\n  console.error(`2 at 9 make ${total(2, 9)}, not 18`);\n  process.exit(2);\n}\n";

export interface Agent {
  edits: (text: string) => Promise<void>;
  commits: () => void;
  claims: () => Promise<string>;
  stops: () => Promise<string>;
  hangsUp: () => Promise<void>;
  woken: () => Promise<string>;
  prompted: (text: string) => Promise<string>;
  about: (claim: string) => Obj[];
  newest: () => string;
  taskOf: (claim: string) => string;
  asked: () => string[];
}

export async function onBranch(price: string, body: (agent: Agent) => Promise<void>, priceMinutes = 0, started = true): Promise<void> {
  await withHub(async (root, home, hub) => {
    const work = join(home, 'work');
    const projects = join(home, '.claude', 'projects', work.replace(/[^a-zA-Z0-9]/g, '-'));
    for (const folder of [work, projects]) mkdirSync(folder, { recursive: true });
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: work });
    writeFileSync(join(work, 'price.mjs'), price);
    writeFileSync(join(work, 'check.mjs'), CHECK);
    writeFileSync(join(home, '.claude.json'), JSON.stringify({ projects: { [work]: { hasTrustDialogAccepted: true } } }));
    writeFileSync(join(home, 'confirm'), 'confirmed\n');
    await hub.restart({ DEEP_HUB_TEST_CONFIRM: join(home, 'confirm') }, async () => {
      if (!priceMinutes) return;
      const past = await openRecord({ path: join(root, 'ledger.db'), now: Date.now });
      await cleanRuns(past, 'price', priceMinutes * 60_000).finally(() => past.close());
    });
    await approveChecks(root, home, work, { price: 'node check.mjs', ...(priceMinutes && { parses: 'node --check price.mjs' }) });
    git('checkout', '-q', '-b', 'fix');
    const transcript = join(projects, `${SESSION}.jsonl`);
    writeFileSync(transcript, '');
    const line = (event: string, extra: Obj = {}) => hookLine(ulid(Date.now()), event, { session_id: SESSION, transcript_path: transcript, cwd: work, hook_event_name: event, ...extra }, { ppid: process.pid });
    const hook = (event: string, extra: Obj = {}) => send(join(root, 'hub.sock'), line(event, extra));
    const stop = () => line('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' });
    if (started) await hook('SessionStart', { source: 'startup' });
    const opensTurn = (prompt_id: string, prompt: string) => {
      const from = prompt.startsWith('<task-notification>')
        ? { isMeta: true, promptSource: 'system', origin: { kind: 'task-notification', producer: 'session-task' }, turnOrigin: 'task_notification' }
        : { promptSource: 'typed', origin: { kind: 'human' }, turnOrigin: 'human' };
      writeFileSync(transcript, `${JSON.stringify({ type: 'user', promptId: prompt_id, sessionId: SESSION, message: { role: 'user', content: prompt }, ...from })}\n`, { flag: 'a' });
      return line('UserPromptSubmit', { prompt, prompt_id });
    };
    await send(join(root, 'hub.sock'), opensTurn('p1', 'Tidy the price code.'));
    const own = mcp(home, work, false);
    await own.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    const record = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
    let calls = 0;
    try {
      await body({
        async edits(text) {
          const edit = { tool_name: 'Edit', tool_input: { file_path: join(work, 'price.mjs'), old_string: 'a', new_string: 'b' }, tool_use_id: `toolu_${++calls}` };
          await hook('PreToolUse', edit);
          writeFileSync(join(work, 'price.mjs'), text);
          await hook('PostToolUse', { ...edit, tool_response: { filePath: join(work, 'price.mjs') } });
        },
        commits: () => { git('commit', '-q', '-am', 'the price code'); },
        async claims() {
          const { isError, value } = await own.call('deep_claim', {});
          expect(isError, JSON.stringify(value)).toBe(false);
          return String(value.claim);
        },
        hangsUp: () => sendAndHangUp(join(root, 'hub.sock'), stop()),
        async stops() {
          const stopped = await reply(join(root, 'hub.sock'), stop());
          return `${stopped.stdout}${stopped.stderr}`;
        },
        woken: async () => String((await waiter(root, SESSION, work)).text),
        prompted: async (text) => (await reply(join(root, 'hub.sock'), opensTurn(`p${++calls}`, text))).stdout,
        about: (claim) => (record.prepare("SELECT kind, data FROM events WHERE kind IN ('run.finished', 'verdict.made') AND json_extract(data, '$.claim') = ? ORDER BY log_pos").all(claim) as { kind: string; data: string }[]).map((e) => ({ kind: e.kind, ...(JSON.parse(e.data) as Obj) })),
        newest: () => `claim:${(record.prepare("SELECT id FROM events WHERE kind = 'claim.made' ORDER BY log_pos DESC LIMIT 1").get() as { id: string }).id}`,
        taskOf: (claim) => (record.prepare('SELECT subject_ref AS task FROM claims WHERE id = ?').get(claim.slice('claim:'.length)) as { task: string }).task,
        asked: () => (record.prepare("SELECT json_extract(data, '$.question') AS question FROM events WHERE kind = 'ask.created' ORDER BY log_pos").all() as { question: string }[]).map((a) => a.question),
      });
    } finally {
      record.close();
      own.close();
    }
  });
}
