import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  connect, controlOf, copyRecord, coveredVersion, draftAskSettings, hook, idleAgent, lettersOf, openLedger, readsFrom, removeHome,
  repository, runCli, settle, sqlOf, standInAgent, startHub, startOf, stopHub, subscribed, tempHome, transcriptOf, unbuilt, within,
} from './hub.mjs';

const OTHERS = Array.from({ length: 60 }, (_, i) => `33890000-0000-4000-8000-c0c50375${String(i + 1).padStart(4, '0')}`);
const SESSION = '3389aaaa-0000-4000-8000-c0c503750061';
const EVERY = [...OTHERS, SESSION];
const PROMPT = 'make the value module give its new value';
const CHANGED = 'src/value.mjs';
const CHECK = '.deepbuild/checks/value.sh';
const FILES = {
  [CHANGED]: "export const value = 'none';\n",
  'test/value.test.mjs': "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { value } from '../src/value.mjs';\n\ntest('the value module gives a value', () => assert.equal(typeof value, 'string'));\n",
  [CHECK]: 'node --test test/value.test.mjs\n',
  'package.json': `${JSON.stringify({ name: 'value', version: '1.0.0', type: 'module' })}\n`,
};
const DRAFTS = { drafts: [{ ask: PROMPT, requirements: [{ id: 'R1', text: 'The value module gives a value', source_line: 'ask#L1', refuted_by: 'a run where it gives none', check: CHECK, on_base: 'passes', asserts: [], depth: 'unit', oracle: 'code', near_misses: [] }], deliverables: [CHANGED], budget: null }] };
const STEP_MS = 120_000;
const TURN_MS = 15_000;
const VERDICT_MS = 600_000;

const isSessionsRead = (entry) => entry.via === 'raw' && /\bFROM sessions s\b/.test(sqlOf(entry)) && /\bWHERE s\.last_seen IS NOT NULL\b/.test(sqlOf(entry));
function sessionsReadBy(entry) {
  if (!/json_each/.test(sqlOf(entry))) return [...EVERY];
  const text = String(entry.query);
  return EVERY.filter((id) => text.includes(id) || text.includes(lettersOf(id)));
}

function appendBefore(db, at) {
  return db.prepare("SELECT log_pos, kind, session_id, subject FROM events WHERE ts <= ? AND kind NOT IN ('session.state', 'row.set') ORDER BY log_pos DESC LIMIT 1").get(at);
}
function newestState(db, session) {
  const row = db.prepare("SELECT data FROM events WHERE kind = 'session.state' AND session_id = ? ORDER BY log_pos DESC LIMIT 1").get(session);
  if (!row) return null;
  const data = JSON.parse(row.data);
  return { state: data.state, cause: data.cause };
}
function rowsOf(db, session) {
  return db.prepare("SELECT id, row FROM rows WHERE id = ? OR json_extract(row, '$.session') = ? ORDER BY id").all(`session:${session}`, session).map((r) => ({ id: r.id, row: JSON.parse(r.row) }));
}
const named = (append) => (append ? `${append.kind} at log_pos ${append.log_pos} (session ${append.session_id ?? 'none'}, subject ${append.subject ?? 'none'})` : 'no append');

async function endedOthers(hub, agent, home, work) {
  for (const other of OTHERS) {
    const transcript = join(home, '.claude', 'projects', 'work', `${other}.jsonl`);
    writeFileSync(transcript, '');
    await hook(hub, agent.pid, other, transcript, work, 'SessionStart', { source: 'startup' });
    await hook(hub, agent.pid, other, transcript, work, 'SessionEnd', { reason: 'other' });
  }
  await settle(hub);
}

async function oneSession(hub, agent, home, work, confirm) {
  const transcript = join(home, '.claude', 'projects', 'work', `${SESSION}.jsonl`);
  const said = transcriptOf(transcript, SESSION, work, coveredVersion());
  const watch = await subscribed(await controlOf(hub));
  let prompt;
  const fire = (event, extra = {}, ms = STEP_MS) => hook(hub, agent.pid, SESSION, transcript, work, event, { ...(prompt ? { prompt_id: prompt } : {}), ...extra }, ms);
  const of = (kind) => (event) => event.kind === kind && (event.session_id ?? event.session) === SESSION;
  try {
    await fire('SessionStart', { source: 'startup' });

    prompt = randomUUID();
    said.entry({ promptId: prompt, type: 'user', message: { role: 'user', content: PROMPT }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    await fire('UserPromptSubmit', { prompt: PROMPT });
    await watch.frame('definition.locked', (event) => event.kind === 'definition.locked' && String(event.data?.task_ref).startsWith(`session:${lettersOf(SESSION)}#`), STEP_MS);

    const path = join(work, CHANGED);
    const [from, to] = [readFileSync(path, 'utf8'), "export const value = 'new';\n"];
    const call = { tool_name: 'Edit', tool_input: { file_path: path, old_string: from, new_string: to, replace_all: false }, tool_use_id: 'toolu_3389_edit' };
    const response = { filePath: path, oldString: from, newString: to, replaceAll: false, structuredPatch: [], userModified: false };
    said.assistant([{ type: 'tool_use', id: call.tool_use_id, name: call.tool_name, input: call.tool_input }], 'tool_use');
    await fire('PreToolUse', call);
    writeFileSync(path, to);
    said.entry({ promptId: prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: call.tool_use_id, type: 'tool_result', content: 'done' }] }, toolUseResult: response });
    await fire('PostToolUse', { ...call, tool_response: response, duration_ms: 40 });

    said.assistant([{ type: 'text', text: 'Done.' }], 'end_turn');
    let stopped = await fire('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' }, VERDICT_MS);
    const claimed = await watch.frame('claim.made', of('claim.made'), STEP_MS);
    const judged = watch.frame('verdict.made', (event) => event.kind === 'verdict.made' && event.subject === `claim:${claimed.id}` && event.data?.outcome !== 'PENDING', VERDICT_MS);
    judged.catch(() => undefined);
    let verdict;
    for (;;) {
      verdict = await Promise.race([judged, new Promise((done) => {
        // deadline: a stop the hub let end before its verdict is followed by the agent's next stop, as Claude Code's is
        setTimeout(done, TURN_MS, null);
      })]);
      if (verdict) break;
      said.entry({ promptId: prompt, type: 'user', message: { role: 'user', content: `Stop hook feedback:\n${JSON.parse(stopped.stdout || '{}').reason ?? ''}` } });
      said.assistant([{ type: 'text', text: 'Done.' }], 'end_turn');
      stopped = await fire('Stop', { stop_hook_active: true, last_assistant_message: 'Done.' }, VERDICT_MS);
    }

    agent.go();
    const mcp = await within(connect(agent, { hello: 'mcp', parent: { pid: agent.pid, start: startOf(agent.pid) }, cwd: work }), 'the MCP hello', STEP_MS);
    if (mcp.role !== `mcp:${SESSION}`) assert.fail(`BLOCKED: the MCP connection bound to ${mcp.role}, not to mcp:${SESSION}`);
    const asked = mcp.call('mcp.call', { tool: 'deep_ask', arguments: { kind: 'choice', question: 'Which header for the value screen?', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], recommended: 'a', steps: null, where: null, why: null, check: null, subject: null } }, VERDICT_MS);
    asked.catch(() => undefined);
    const created = await watch.frame('ask.created', (event) => of('ask.created')(event) && event.data?.kind === 'choice', STEP_MS);
    const answered = await runCli(home, ['inbox', 'answer', `ask:${created.id}`, 'a'], { DEEP_HUB_TEST_CONFIRM: confirm });
    if (answered.code !== 0) assert.fail(`BLOCKED: deep inbox answer ask:${created.id} a exited ${answered.code ?? answered.signal}: ${answered.stderr.slice(-1500)}`);
    const reply = await asked;
    if (reply.error || reply.result?.isError) assert.fail(`BLOCKED: deep_ask didn't return its answer: ${JSON.stringify(reply.error ?? reply.result).slice(0, 1500)}`);

    await fire('SessionEnd', { reason: 'other' });
    await watch.frame('session.end', of('session.end'), STEP_MS);
    await settle(hub);
  } finally {
    watch.close();
  }
}

describe('#3389 one more session beside 60 at rest', { timeout: 3_600_000 }, () => {
  it('#3389.c0c50375 with 60 sessions in the record and none at work, every state pass from one more session\'s first hook to its end reads that session alone, and it ends in the state and row the merge base gives it', async () => {
    const blocked = unbuilt();
    if (blocked) assert.fail(blocked);
    const home = tempHome();
    const again = tempHome();
    const work = join(home, 'work');
    const root = join(home, '.deepbuild');
    const reads = join(home, 'reads.jsonl');
    const confirm = join(home, 'confirm');
    const drafts = join(home, 'drafts.json');
    let hub;
    let fresh;
    let restingAgent;
    let sessionAgent;
    try {
      repository(work, FILES);
      mkdirSync(join(home, '.claude', 'projects', 'work'), { recursive: true });
      mkdirSync(root, { recursive: true, mode: 0o700 });
      writeFileSync(confirm, 'confirmed');
      writeFileSync(drafts, JSON.stringify(DRAFTS));
      await draftAskSettings(root);
      const env = { DEEP_HUB_TEST_READS: reads, DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_DRAFTS: drafts };
      hub = await startHub(home, work, env);
      restingAgent = idleAgent();
      await endedOthers(hub, restingAgent, home, work);
      sessionAgent = standInAgent(home, hub.socket);
      const firstHook = statSync(reads).size;
      await oneSession(hub, sessionAgent, home, work, confirm);
      const log = readsFrom(reads, firstHook);
      await stopHub(hub);
      hub = undefined;

      const ledger = openLedger(root);
      let passes, ended, endedRows;
      try {
        passes = log.filter(isSessionsRead).map((entry) => ({ at: entry.at, sessions: sessionsReadBy(entry) }));
        const wide = passes.filter((pass) => pass.sessions.some((id) => id !== SESSION));
        if (wide.length) {
          const first = wide[0];
          const others = first.sessions.filter((id) => id !== SESSION);
          assert.fail(`${wide.length} of ${passes.length} state passes from the session's first hook to its end read other sessions. The first, at ${new Date(first.at).toISOString()}, read ${others.length} of the 60 others (${others.slice(0, 3).join(', ')}${others.length > 3 ? ', ...' : ''})${first.sessions.includes(SESSION) ? ' besides the session' : ''}; the append before it: ${named(appendBefore(ledger, first.at))}`);
        }
        if (!passes.some((pass) => pass.sessions.includes(SESSION))) assert.fail(`INCONCLUSIVE: no state pass read ${SESSION} from its first hook to its end (${log.length} reads logged), so the log shows no pass to judge`);
        ended = newestState(ledger, SESSION);
        endedRows = rowsOf(ledger, SESSION);
      } finally {
        ledger.close();
      }
      if (!ended) assert.fail(`BLOCKED: the record holds no session.state of ${SESSION} after its end`);

      copyRecord(root, join(again, '.deepbuild'));
      fresh = await startHub(again, join(again, 'work'), { DEEP_HUB_TEST_CONFIRM: confirm });
      await settle(fresh);
      await stopHub(fresh);
      fresh = undefined;
      const whole = openLedger(join(again, '.deepbuild'));
      try {
        assert.deepEqual(ended, newestState(whole, SESSION), `the session ended in ${JSON.stringify(ended)}, where a whole pass of a hub started afresh on a copy of its record gives ${JSON.stringify(newestState(whole, SESSION))}`);
        assert.deepEqual(endedRows, rowsOf(whole, SESSION), `the session's rows ended as ${JSON.stringify(endedRows)}, where a whole pass of a hub started afresh on a copy of its record gives ${JSON.stringify(rowsOf(whole, SESSION))}`);
      } finally {
        whole.close();
      }
    } finally {
      if (hub) await stopHub(hub);
      if (fresh) await stopHub(fresh);
      await restingAgent?.stop();
      await sessionAgent?.stop();
      removeHome(home);
      removeHome(again);
    }
  });
});
