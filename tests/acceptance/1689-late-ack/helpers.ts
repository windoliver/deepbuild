import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { ulid } from '../../../packages/hub/src/wire.ts';
import { hookLine, mcp, send, withHub } from '../../../packages/hub/test/hub.ts';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));

export const ID = '#1689.a9974a50';

const CLAUDE_CODE_CAPS = { holdStop: true, wakeIdle: true, steer: false, followUp: false, answerPermission: true, nativeTools: true, mcp: true, rewrite: true, editInput: true, errorTurnHook: true, startTurn: false, versionFromProcess: false, replyUnseen: false, promptUnheld: false, stopNotifies: false };

export const CLAUDE_CODE = { agent: 'claude-code', name: 'Claude Code' };
export const HERON = { agent: 'heron', name: "heron, a fake declaring Claude Code's facts and caps" };

function factsFolder(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const file of readdirSync(join(REPO, 'adapters')).filter((f) => f.endsWith('.facts.json'))) writeFileSync(join(dir, file), readFileSync(join(REPO, 'adapters', file)));
  const claude = JSON.parse(readFileSync(join(REPO, 'adapters', 'claude-code.facts.json'), 'utf8')) as Record<string, unknown>;
  writeFileSync(join(dir, 'heron.facts.json'), `${JSON.stringify({ ...claude, agent: 'heron' }, null, 2)}\n`);
  writeFileSync(join(dir, 'heron.parts.mjs'), `export default {\n  caps: ${JSON.stringify(CLAUDE_CODE_CAPS)},\n  unsupported: { terminal: ['startTurn', 'steer', 'followUp', 'interrupt', 'respond', 'history'] },\n  doctor: () => [],\n};\n`);
}

export interface Outcome {
  liveCall: { isError: boolean; value: unknown };
  lateCall: { isError: boolean; value: unknown };
  lateRecorded: boolean;
  claims: string[];
  a: string;
  b: string;
}

const claimArgs = (task: string) => ({ task_ref: `task:${task}`, attempt: 1, commit: '0'.repeat(40), scope: 'session', predictions: null });

async function untilRead<T>(read: () => T | undefined, ms: number): Promise<T | undefined> {
  for (const end = Date.now() + ms; ;) {
    const got = read();
    if (got !== undefined || Date.now() >= end) return got;
    await new Promise((r) => setTimeout(r, 50)); // deadline: a hub that never writes what is read here ends the wait at ms, failing the assertion on it
  }
}

async function untilRecorded(root: string, id: string): Promise<boolean> {
  const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
  try {
    const row = await untilRead(() => db.prepare("SELECT json_extract(data, '$.late') AS late FROM events WHERE id = ? AND kind = 'tool.before'").get(id) as { late: number | null } | undefined, 15_000);
    return Number(row?.late) === 1;
  } finally {
    db.close();
  }
}

function claimsMade(root: string): string[] {
  const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
  try {
    return (db.prepare("SELECT session_id FROM events WHERE kind = 'claim.made' ORDER BY log_pos").all() as { session_id: string }[]).map((r) => r.session_id);
  } finally {
    db.close();
  }
}

async function claimsSettled(root: string, accepted: number): Promise<string[]> {
  return (await untilRead(() => { const claims = claimsMade(root); return claims.length >= accepted ? claims : undefined; }, 10_000)) ?? claimsMade(root);
}

export async function twoSessionsOneProcess(agent: { agent: string }, factsDir: string): Promise<Outcome> {
  factsFolder(factsDir);
  let outcome: Outcome | undefined;
  await withHub(async (root, home) => {
    const work = join(home, 'work');
    const projects = join(home, '.claude', 'projects', work.replace(/[^a-zA-Z0-9]/g, '-'));
    mkdirSync(work, { recursive: true });
    mkdirSync(projects, { recursive: true });
    const payload = (session: string, event: string, extra: Record<string, unknown> = {}) => {
      const transcript = join(projects, `${session}.jsonl`);
      writeFileSync(transcript, '', { flag: 'a' });
      return { session_id: session, transcript_path: transcript, cwd: work, hook_event_name: event, ...extra };
    };
    const line = (id: string, session: string, event: string, extra: Record<string, unknown> = {}) => hookLine(id, event, payload(session, event, extra), { agent: agent.agent, ppid: process.pid });
    const hook = (session: string, event: string, extra: Record<string, unknown> = {}) => send(join(root, 'hub.sock'), line(ulid(Date.now()), session, event, extra));
    const a = '16890000-0000-4000-8000-00000000000a';
    const b = '16890000-0000-4000-8000-00000000000b';
    await hook(a, 'SessionStart', { source: 'startup' });
    await hook(b, 'SessionStart', { source: 'startup' });
    const client = mcp(home, work, false);
    try {
      await client.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
      const live = claimArgs('01K74G0A1B2C3D4E5F6G7H8J9K');
      await hook(a, 'PreToolUse', { tool_name: 'mcp__deepbuild__deep_claim', tool_input: live, tool_use_id: 'toolu_live' });
      const liveCall = await client.call('deep_claim', live);
      const late = claimArgs('01K74G0A1B2C3D4E5F6G7H8J9M');
      const lateId = ulid(Date.now());
      const lateLine = line(lateId, b, 'PreToolUse', { tool_name: 'mcp__deepbuild__deep_claim', tool_input: late, tool_use_id: 'toolu_late' });
      mkdirSync(join(root, 'spool'), { recursive: true });
      appendFileSync(join(root, 'spool', 'spool.jsonl'), `${lateLine.slice(0, -2)},"late":true}\n`);
      const lateRecorded = await untilRecorded(root, lateId);
      const lateCall = await client.call('deep_claim', late);
      outcome = { liveCall, lateCall, lateRecorded, claims: await claimsSettled(root, [liveCall, lateCall].filter((c) => !c.isError).length), a, b };
    } finally {
      client.close();
    }
  }, { DEEP_HUB_TEST_FACTS: factsDir });
  return outcome!;
}
