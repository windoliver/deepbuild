import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { agentWorld, callTool, cleanup, Conn, designTools, listTools, propertyNames, sleep, type Line } from '../26/helpers.ts';
import { argsWithTextAt, markerFolder, markersIn, SHELL_FIELD_NAMES, shellLineTouching, textFields } from './helpers.ts';

afterEach(cleanup);

const ISSUE_TOOLS = ['deep_ask', 'deep_wait', 'deep_open_item', 'deep_status', 'deep_search'];
const UNLISTED = ['deep_shell', 'deep_exec', 'deep_answer', 'shell'];

describe('#26.e335d28b (redraft b) Every tool is allowlisted, and none takes free-form shell input', () => {
  test('#26.e335d28b (redraft b) deep mcp lists only tools the design names, each once, and deep mcp and the hub refuse any other name without running its shell line', async () => {
    const w = await agentWorld();
    const marks = markerFolder(w.tmp);
    const names = (await listTools(w.agent)).map((t) => t.name);
    const allowed = designTools();
    expect(names, `the issue's tools must be listed: ${names.join(', ')}`).toEqual(expect.arrayContaining(ISSUE_TOOLS));
    expect(names.filter((name) => !allowed.has(name)), "listed tools the design's MCP tools row doesn't name").toEqual([]);
    expect(names.filter((name, i) => names.indexOf(name) !== i), 'tools listed twice').toEqual([]);
    for (const name of UNLISTED) {
      const o = await callTool(w.agent, name, { command: shellLineTouching(join(marks, `mcp.${name}`)) });
      expect(o.isError, `deep mcp must refuse ${name}: ${JSON.stringify(o.reply)}`).toBe(true);
    }
    const { conn, answer } = await Conn.open(w.hub.socket, { hello: 'mcp', parent: { pid: w.agent.pid, start: w.agent.start() }, cwd: w.wt.path });
    try {
      expect(String(answer?.role), `the hub's answer to the mcp hello: ${JSON.stringify(answer)}`).toMatch(/^mcp/);
      const status = await conn.call('mcp.call', { tool: 'deep_status', arguments: {} });
      expect(status.result, `the hub must serve deep_status on this connection: ${JSON.stringify(status)}`).toBeDefined();
      for (const name of UNLISTED) {
        const reply = await conn.call('mcp.call', { tool: name, arguments: { command: shellLineTouching(join(marks, `hub.${name}`)) } });
        expect(reply.error, `the hub must refuse mcp.call of ${name}: ${JSON.stringify(reply)}`).toBeDefined();
      }
    } finally {
      conn.close();
    }
    await sleep(1000);
    expect(markersIn(marks), 'shell lines a refused call ran').toEqual([]);
  }, 120_000);

  test('#26.e335d28b (redraft b) no tool takes a field named for a shell line, and a shell line in any text field of any tool runs nothing', async () => {
    const w = await agentWorld();
    const marks = markerFolder(w.tmp);
    const tools = await listTools(w.agent);
    const sweep = tools.flatMap((t) => textFields(t.inputSchema).map((at) => ({ field: `${t.name}.${at.join('.')}`, tool: t.name, at, schema: t.inputSchema })));
    expect([...new Set(sweep.map((s) => s.tool))], 'tools whose text fields are filled').toEqual(expect.arrayContaining(['deep_ask', 'deep_open_item', 'deep_search', 'deep_run']));
    const unanswered = (await Promise.all(sweep.map((s) => callTool(w.agent, s.tool, argsWithTextAt(s.schema, s.at, shellLineTouching(join(marks, s.field))) as Line, 150_000)
      .then(() => [], (error: unknown) => [`${s.field}: no reply: ${String(error)}`])))).flat();
    await sleep(2000);
    const named = tools.flatMap((t) => [...propertyNames(t.inputSchema)].filter((p) => SHELL_FIELD_NAMES.includes(p.toLowerCase())).map((p) => `${t.name} takes ${p}`));
    const ran = markersIn(marks).map((marker) => `${marker}: the shell line in this field ran`);
    expect([...named, ...ran, ...unanswered]).toEqual([]);
  }, 300_000);
});
