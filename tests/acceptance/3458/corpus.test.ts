import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { replaySession } from '../../../adapters/index.mjs';
import { cleanFill, kits } from '../../../packages/conformance/src/index.ts';
import type { HookRequestLine } from '../../../packages/adapters/src/index.ts';
import { C1, C2, C7, NEWEST, REPO, caseRef, everySet, must, readFacts, recordedCalls, type Found, type Line } from './helpers.ts';

const pluginCalls = (): Found[] => recordedCalls('plugin').filter((f) => String(f.c.payload.tool_name).startsWith('mcp__plugin_'));
const connectorCalls = (): Found[] => recordedCalls('claudeai');
const WHERE = `adapters/corpus/claude-code/${NEWEST}/`;

function wellFormed(f: Found, who: string): void {
  const ref = caseRef(f.set, f.c);
  must(f.set.meta.schema === 'corpus.session@1' && f.set.meta.agent === 'claude-code' && f.set.meta.version === NEWEST, `${who} ${f.set.ref}/session.json must say corpus.session@1, claude-code, ${NEWEST}: ${JSON.stringify(f.set.meta)}`);
  must(f.set.transcript.length > 0, `${who} ${f.set.ref} must keep the session's redacted transcript.jsonl beside its payloads`);
  must(Array.isArray(f.c.expect) && f.c.expect.some((e: Line) => e.kind === 'tool.before'), `${who} ${ref} must store the tool.before its call maps to, written and reviewed as test code: ${JSON.stringify(f.c.expect ?? null)}`);
  must(typeof (f.c as Line).reviewed === 'string' && (f.c as Line).reviewed.length > 0, `${who} ${ref} must say who reviewed its expected events`);
}

describe(`${C1} the corpus holds the plugin's and the connector's recordings for the newest covered version`, () => {
  it(`${C1} ${WHERE} holds a recorded PreToolUse to a fixture plugin's stdio server (source plugin) and one to a claude.ai connector (source claudeai)`, () => {
    const plugin = pluginCalls();
    const connector = connectorCalls();
    must(plugin.length > 0, `BLOCKED: ${C1} ${WHERE} holds no recorded PreToolUse to a plugin's server: none whose tool is mcp__plugin_<plugin>_<server>__<tool> and whose mcp_server says source "plugin", so every criterion that replays it reads BLOCKED`);
    must(connector.length > 0, `BLOCKED: ${C1} ${WHERE} holds no recorded PreToolUse to a claude.ai connector: none whose mcp_server says source "claudeai", so every criterion that replays it reads BLOCKED`);
    for (const f of [...plugin, ...connector]) wellFormed(f, C1);
  });
});

describe(`${C2} replayed, the recorded calls record the payload's server name and its source`, () => {
  it(`${C2} the plugin's recorded call maps to a tool.before whose server is the payload's mcp_server.name and whose source is plugin, and the connector's whose source is claudeai`, () => {
    const facts = readFacts();
    for (const [source, found] of [['plugin', pluginCalls()], ['claudeai', connectorCalls()]] as const) {
      must(found.length > 0, `BLOCKED: ${C2} ${WHERE} holds no recorded PreToolUse whose mcp_server says source "${source}" (${C1}), so this criterion can't be replayed`);
      for (const f of found) {
        const replayed = replaySession({ facts, version: NEWEST, payloads: f.set.cases.map((c) => c.payload), transcript: f.set.transcript });
        const before = replayed.payloads[f.index]?.events.find((e) => e.kind === 'tool.before');
        const p = f.c.payload;
        const named = `${caseRef(f.set, f.c)} (call ${String(p.tool_use_id)}, ${String(p.tool_name)})`;
        must(before !== undefined, `${C2} ${named} must map to a tool.before; it maps to ${JSON.stringify(replayed.payloads[f.index]?.events ?? null)}`);
        must(before.data.server === p.mcp_server.name && before.data.source === source,
          `${C2} ${named} must record its server as the payload names it, ${JSON.stringify(p.mcp_server.name)}, with source ${JSON.stringify(source)}; it records server ${JSON.stringify(before.data.server)} and source ${JSON.stringify(before.data.source ?? null)}`);
      }
    }
  });
});

const namesServer = (facts: Line | undefined, version: string): boolean => JSON.stringify(facts?.events?.versions?.[version] ?? {}).includes('"mcp_server"');

describe(`${C7} where the facts say the payload names no server, a call reads as it does on the merge base`, () => {
  it(`${C7} every recorded MCP call from a version whose facts list mcp_server in none of its payloads, and the conformance kit's fake agent, map to the same tool.before as on the merge base, with no source`, () => {
    const factsOf = new Map<string, Line | undefined>();
    const facts = (agent: string): Line | undefined => {
      if (!factsOf.has(agent)) {
        let read: Line | undefined;
        try { read = JSON.parse(readFileSync(join(REPO, 'adapters', `${agent}.facts.json`), 'utf8')) as Line; } catch { read = undefined; }
        factsOf.set(agent, read);
      }
      return factsOf.get(agent);
    };
    let read = 0;
    for (const set of everySet()) {
      const f = facts(set.agent);
      const mcp = set.cases.map((c, index) => ({ c, index })).filter(({ c }) => {
        const stored = (c.expect ?? []).find((e: Line) => e.kind === 'tool.before');
        return stored?.data?.kind === 'mcp' && !namesServer(f, set.version);
      });
      if (!mcp.length || !f) continue;
      const replayed = replaySession({ facts: f, version: set.version, payloads: set.cases.map((c) => c.payload), transcript: set.transcript });
      for (const { c, index } of mcp) {
        read++;
        const stored = (c.expect ?? []).find((e: Line) => e.kind === 'tool.before')!;
        const got = replayed.payloads[index]?.events.find((e) => e.kind === 'tool.before');
        const named = `${caseRef(set, c)} (${String(c.payload?.tool_name ?? c.payload?.toolName)})`;
        must(got !== undefined && !('source' in got.data), `${C7} ${named}: ${set.agent} ${set.version}'s facts say its payload names no server, so its call must carry no source; it maps to ${JSON.stringify(got ?? null)}`);
        expect(got.data, `${C7} ${named} must map as on the merge base, server the text after mcp__`).toStrictEqual(stored.data);
      }
    }
    must(read > 0, `${C7} the corpus must hold a recorded MCP call from a version whose facts list mcp_server in none of its payloads; it holds none`);

    const fill = cleanFill(kits()[0]!);
    const line = (payload: Line, n: number): HookRequestLine => ({ v: 1, agent: 'fake', event: 'PreToolUse', seq: String(1760013451123456789n + BigInt(n)), id: `01K74FKZVK8Q2X5R7M3N9P4T${String(n).padStart(2, '0')}`, pid: 81234, ppid: 81200, matched: [], payload });
    const bare = { hook_event_name: 'PreToolUse', session_id: 'sess_3458', tool_name: 'mcp__forge__delete_repo', tool_input: { owner: 'acme', repo: 'shop' }, tool_use_id: 'call_3458' };
    const merged = { session: 'sess_3458', call: 'call_3458', tool: 'mcp__forge__delete_repo', kind: 'unknown' };
    for (const [n, payload] of [bare, { ...bare, mcp_server: { name: 'plugin:forgekit:forge', source: 'plugin' } }].entries()) {
      const got = fill.adapter.mapHook(line(payload, n + 1), fill.version).events.find((e) => e.kind === 'tool.before');
      expect(got?.data, `${C7} the fake agent, whose facts name no server, must map ${payload.tool_name}${'mcp_server' in payload ? ' (its payload carrying an mcp_server field its facts don\'t list)' : ''} as on the merge base`).toStrictEqual(merged);
    }
  });
});
