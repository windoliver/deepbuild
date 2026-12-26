import { appendFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { ulid } from '../src/wire.js';
import { hookLine, reply, session, withHub } from './hub.js';

const PATIENTLY = { timeout: 20_000, interval: 50 };
const TYPED = { origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' };
const SCHEDULED = { isMeta: true, promptSource: 'system', turnOrigin: 'scheduled' };

function agent(root: string, home: string, id: string) {
  const s = session(home, id);
  const line = (event: string, extra: Record<string, unknown>) => hookLine(ulid(Date.now()), event, s.payload(event, extra));
  return {
    starts: (source = 'startup') => reply(join(root, 'hub.sock'), line('SessionStart', { source })),
    subagentReads: () => reply(join(root, 'hub.sock'), line('PreToolUse', { tool_name: 'Read', tool_input: { file_path: join(home, 'notes.md') }, agent_id: 'child-1', agent_type: 'general-purpose' })),
    prompt: (text: string, origin: object = TYPED) => {
      const promptId = ulid(Date.now());
      const hook = line('UserPromptSubmit', { prompt: text, prompt_id: promptId });
      return {
        answered: () => reply(join(root, 'hub.sock'), hook),
        spooledLate: () => {
          mkdirSync(join(root, 'spool'), { recursive: true, mode: 0o700 });
          appendFileSync(join(root, 'spool', 'spool.jsonl'), `${JSON.stringify({ ...JSON.parse(hook) as object, late: true })}\n`, { mode: 0o600 });
          return vi.waitUntil(() => !existsSync(join(root, 'spool', 'spool.jsonl')), PATIENTLY);
        },
        entered: () => appendFileSync(s.transcript, `${JSON.stringify({ type: 'user', promptId, sessionId: id, timestamp: new Date().toISOString(), ...origin, message: { role: 'user', content: text } })}\n`),
      };
    },
  };
}

function recorded(root: string, field: string, where: string): unknown[] {
  const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
  try { return db.prepare(`SELECT json_extract(data, '$.${field}') AS value FROM events WHERE ${where} ORDER BY value`).all().map((row) => row.value); } finally { db.close(); }
}
const rulesSaved = (root: string) => recorded(root, 'diff', "kind = 'learn.applied'");
const rulesRefused = (root: string) => recorded(root, 'reading', "kind = 'session.reading' AND data LIKE '%A rule line%'");
const heard = (stdout: string, rules: string[]) => rules.filter((rule) => stdout.includes(rule.slice(2)));
const spoolEmptied = (root: string) => vi.waitUntil(() => !readdirSync(join(root, 'spool')).some((file) => file.endsWith('.jsonl')), PATIENTLY);

it('a rule and a rejection you type are saved once, and the rule goes with the next session\'s start, when the hub answers its prompt, learns of it from the spool or both, all before Claude Code writes the prompt\'s transcript entry', async () => {
  await withHub(async (root, home) => {
    const live = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000101');
    const spooled = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000102');
    const liveFirst = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000103');
    const spoolFirst = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000104');
    for (const each of [live, spooled, liveFirst, spoolFirst]) await each.starts();
    const friday = live.prompt('rule: Never deploy on a Friday.');
    await friday.answered();
    friday.entered();
    const monday = spooled.prompt('rule: Never deploy on a Monday.\nNo. rejected: `kafka`.');
    await monday.spooledLate();
    monday.entered();
    const saturday = liveFirst.prompt('rule: Never deploy on a Saturday.');
    await saturday.answered();
    await saturday.spooledLate();
    saturday.entered();
    const sunday = spoolFirst.prompt('rule: Never deploy on a Sunday.');
    await sunday.spooledLate();
    await sunday.answered();
    sunday.entered();
    const all = ['+ Never deploy on a Friday', '+ Never deploy on a Monday', '+ Never deploy on a Saturday', '+ Never deploy on a Sunday'];
    await vi.waitFor(() => expect(rulesSaved(root)).toEqual(all), PATIENTLY);
    expect(heard((await agent(root, home, '0d8f1f0e-0344-4000-8000-000000000105').starts()).stdout, all), 'rules at the next session\'s start').toEqual(all);
    await vi.waitFor(() => expect(recorded(root, 'answer', "kind = 'decision.created' AND json_extract(data, '$.answer') != 'trusted'")).toEqual(['rejected: `kafka`']), PATIENTLY);
    await spoolEmptied(root);
    expect(rulesSaved(root), 'each rule saved, after the late copies were read').toEqual(all);
    expect(recorded(root, 'from', "kind = 'user.ask'"), 'whose prompts they are').toEqual(['person', 'person', 'person', 'person']);
    expect(rulesRefused(root)).toEqual([]);
    expect(heard((await live.prompt('Fix the header.').answered()).stdout, all), 'rules at the next prompt of the session that typed the first one').toEqual(all.slice(1));
    await spooled.starts('compact');
    expect(heard((await spooled.prompt('Fix the footer.').answered()).stdout, all), 'rules at the first prompt after a compaction').toEqual(all);
  });
}, 90_000);

it('a rule you type is saved when a subagent\'s call, or a prompt before it that the hub read from the spool, comes ahead of its transcript entry', async () => {
  await withHub(async (root, home) => {
    const busy = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000108');
    const hurried = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000109');
    const outOfOrder = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000110');
    for (const each of [busy, hurried, outOfOrder]) await each.starts();
    const thursday = busy.prompt('rule: Never deploy on a Thursday.');
    await thursday.answered();
    await busy.subagentReads();
    thursday.entered();
    await hurried.prompt('Fix the header.').spooledLate();
    const sunday = hurried.prompt('rule: Never deploy on a Sunday.');
    await sunday.answered();
    sunday.entered();
    const earlier = outOfOrder.prompt('Fix the footer.');
    const earlierAt = Date.now();
    await vi.waitUntil(() => Date.now() > earlierAt);
    const tuesday = outOfOrder.prompt('rule: Never deploy on a Tuesday.');
    await tuesday.answered();
    await earlier.spooledLate();
    tuesday.entered();
    await vi.waitFor(() => expect(rulesSaved(root)).toEqual(['+ Never deploy on a Sunday', '+ Never deploy on a Thursday', '+ Never deploy on a Tuesday']), PATIENTLY);
  });
}, 90_000);

it('a rule you type is saved when the hub is stopped between reading its prompt from the spool and its transcript entry', async () => {
  await withHub(async (root, home, hub) => {
    const you = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000106');
    await you.starts();
    const prompt = you.prompt('rule: Never deploy on a Friday.');
    await prompt.spooledLate();
    await hub.restart({}, () => prompt.entered());
    await vi.waitFor(() => expect(rulesSaved(root)).toEqual(['+ Never deploy on a Friday']), PATIENTLY);
    await spoolEmptied(root);
  });
}, 90_000);

it('a rule line in a prompt nobody typed is not saved from the spool, and the session\'s record says so once', async () => {
  await withHub(async (root, home) => {
    const clock = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000107');
    await clock.starts();
    const prompt = clock.prompt('rule: Restart the hub every night.', SCHEDULED);
    await prompt.spooledLate();
    prompt.entered();
    await vi.waitFor(() => expect(rulesRefused(root)).toEqual(['A rule line in a prompt nobody typed was not saved (origin: scheduled).']), PATIENTLY);
    await spoolEmptied(root);
    expect(rulesSaved(root)).toEqual([]);
  });
}, 90_000);
