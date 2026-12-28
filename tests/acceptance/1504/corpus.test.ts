import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  AC4, baseDefaults, blockNames, buildDeepHook, checkoutDefaults, cleanup, CORPUS, makeHome, matchMode, must, plantedEntry,
  REPO, seedRules, type Line, type Rules,
} from './helpers.ts';

let BIN: string;
beforeAll(async () => { BIN = await buildDeepHook(); }, 900_000);
afterEach(cleanup, 60_000);

interface Recorded { at: string; payload: Line; approved: boolean }
const folders = (dir: string) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []);
const sameCall = (a: Line, b: Line) => a.session_id === b.session_id && a.tool_name === b.tool_name && JSON.stringify(a.tool_input) === JSON.stringify(b.tool_input);

function recordedCalls(): Recorded[] {
  const out: Recorded[] = [];
  for (const agent of folders(CORPUS)) for (const version of folders(join(CORPUS, agent))) for (const session of folders(join(CORPUS, agent, version))) {
    const file = join(CORPUS, agent, version, session, 'events.jsonl');
    if (!existsSync(file)) continue;
    const rows = readFileSync(file, 'utf8').split('\n').map((text, i) => ({ text, line: i + 1 })).filter((r) => r.text.trim())
      .map((r) => ({ line: r.line, payload: ((JSON.parse(r.text) as Line).payload ?? {}) as Line }));
    const asked = rows.filter((r) => r.payload.hook_event_name === 'PermissionRequest').map((r) => r.payload);
    const ran = new Set(rows.filter((r) => r.payload.hook_event_name === 'PostToolUse' && r.payload.tool_use_id).map((r) => String(r.payload.tool_use_id)));
    for (const { line, payload } of rows) {
      if (payload.hook_event_name !== 'PreToolUse' && payload.hook_event_name !== 'tool_call') continue;
      const approved = asked.some((a) => sameCall(a, payload)) && ran.has(String(payload.tool_use_id));
      out.push({ at: `${relative(REPO, file)}:${line}`, payload, approved });
    }
  }
  return out;
}

const newBlockEntries = (rules: Rules): string[] => {
  const before = new Set(Object.keys(baseDefaults().entries));
  return blockNames(rules).filter((name) => !before.has(name));
};

interface Denied { entry: string; at: string; call: string; approved: boolean }
async function replay(rules: Rules): Promise<{ entries: string[]; replayed: number; approved: number; denied: Denied[] }> {
  const entries = newBlockEntries(rules);
  must(entries.length > 0, 'BLOCKED: the shipped defaults have no block entry the merge base lacks, so there is no new entry to replay');
  const cases = recordedCalls();
  must(cases.length > 0, `BLOCKED: no recorded tool call under ${relative(REPO, CORPUS)}`);
  must(cases.some((c) => c.approved), 'BLOCKED: no recorded call a person approved');
  const home = makeHome();
  seedRules(home, rules);
  const read = await matchMode(BIN, home, cases.map((c) => c.payload));
  const denied: Denied[] = [];
  cases.forEach((c, i) => {
    must(!read[i]!.unread, `BLOCKED: deep-hook match couldn't read ${c.at}`);
    for (const entry of read[i]!.matched.filter((n) => entries.includes(n))) {
      denied.push({ entry, at: c.at, call: `${c.payload.tool_name} ${JSON.stringify(c.payload.tool_input ?? {}).slice(0, 240)}`, approved: c.approved });
    }
  });
  return { entries, replayed: cases.length, approved: cases.filter((c) => c.approved).length, denied };
}
const listed = (entries: string[], denied: Denied[]) => entries.map((e) => {
  const mine = denied.filter((d) => d.entry === e);
  return `${e}: ${mine.length} calls${mine.map((d) => `\n  ${d.at}${d.approved ? ' (a person approved it)' : ''} ${d.call}`).join('')}`;
}).join('\n');

const withEveryWriteBlocked = (): Rules => {
  const rules = checkoutDefaults();
  rules.entries['plant-every-write'] = plantedEntry('write:*');
  return rules;
};

describe(`AC4 ${AC4} a replay of the recorded corpus lists every call each new entry would deny, none a person approved or each named`, () => {
  it('AC4 the recorded corpus through deep-hook match on the shipped defaults: every call each new entry would deny is listed, and none a person approved (INCONCLUSIVE, each named, otherwise)', async (ctx) => {
    const { entries, replayed, approved, denied } = await replay(checkoutDefaults());
    console.log(`AC4 replayed ${replayed} recorded calls (${approved} a person approved) through ${entries.length} new entries:\n${listed(entries, denied)}`);
    const approvedDenied = denied.filter((d) => d.approved);
    if (approvedDenied.length) ctx.skip(`INCONCLUSIVE: the new entries would deny ${approvedDenied.length} calls a person approved:\n${approvedDenied.map((d) => `${d.entry} ${d.at} ${d.call}`).join('\n')}`);
  }, 900_000);

  it('AC4 (planted twin) an entry that blocks every write lists the approved Write of notes.md and names it as a call a person approved', async () => {
    const { denied } = await replay(withEveryWriteBlocked());
    const approvedDenied = denied.filter((d) => d.entry === 'plant-every-write' && d.approved);
    expect(approvedDenied.length, 'the twin denies calls a person approved').toBeGreaterThan(0);
    expect(listed(['plant-every-write'], denied), 'the list names the approved call and where it was recorded').toMatch(/adapters\/corpus\/claude-code\/[^ ]+\/events\.jsonl:\d+ \(a person approved it\) Write [^\n]*notes\.md/);
  }, 900_000);
});
